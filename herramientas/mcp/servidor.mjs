#!/usr/bin/env node
/**
 * Servidor MCP por stdio para que un LLM opere la placa pieza por pieza: buscar y ver piezas, seleccionar,
 * aislar, mostrar un bloque, ocultar, 2D/3D, explotar, cortar, escenario de estrés simulado, resaltar el relleno
 * y editar en copia (borrar, mover, rotar, cambiar valor, plan de varias operaciones).
 *
 * Reglas que cumple:
 * - Solo habla HTTP con la app (PCBQA_URL, por defecto http://localhost:3003, solo esta máquina) por las rutas de
 *   PIEZAS_ROUTES. No lee ni escribe disco y no lanza procesos: la app valida, guarda revisiones y corre el motor.
 * - Entradas y respuestas se validan con el contrato `piezas.v1` (src/contracts/piezas.ts), importado tal cual:
 *   Node 24 quita los tipos de TypeScript al importar, sin compilar ni instalar nada.
 * - Cambios de vista con `origen: 'llm'`. Ediciones con `autor: 'llm'`, siempre en una revisión nueva: el original y
 *   la base no cambian (RU-4, RU-6) y qué entra al diseño lo decide una persona (RU-22).
 * - Nunca entrega el inventario entero al modelo (RU-31): solo resúmenes acotados por filtro o por pieza.
 * - Los errores salen literales: el mensaje de la app (`{ error }`), el de zod o el de la red, con método y ruta.
 *
 * Registro y ejemplos: herramientas/mcp/README.md. Prueba: node herramientas/mcp/prueba.mjs
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  BloqueId,
  CambioVista,
  Cara,
  CrearRevision,
  ErrorRespuesta,
  EscenarioEstres,
  EstadoVista,
  Inventario,
  OpEdicion,
  Origen,
  ORIGEN_DESCRIPCION,
  PIEZAS_CONTRACT_VERSION,
  PIEZAS_LIMITES,
  PIEZAS_ROTULOS,
  PIEZAS_ROUTES,
  PlacaId,
  PlacaResumen,
  Ref,
  ResultadoEdicion,
  RevisionId,
  TipoPieza,
  esRelleno,
  urlInventario,
  urlVista,
} from '../../src/contracts/piezas.ts';

const NOMBRE = 'pcbqa-placa';
const VERSION = '0.1.0';

const LIMITES = {
  /** Tiempo y bytes por tipo de pedido. La revisión puede correr pcbnew y el DRC en la app. */
  corto: { ms: 15_000, bytes: 2 * 1024 * 1024 },
  inventario: { ms: 120_000, bytes: 64 * 1024 * 1024 },
  revision: { ms: 300_000, bytes: 4 * 1024 * 1024 },
  /** Lo que llega al modelo por respuesta. */
  textoRespuesta: 120_000,
  filasBusqueda: 500,
  filasPorDefecto: 50,
  padsPorPieza: 200,
  conexionesPorRed: 40,
  piezasConectadas: 60,
  conexionesRotas: 100,
  /** Inventarios en memoria: una revisión no cambia nunca; se refrescan a los 5 min por si la base se regenera. */
  cacheInventarios: 4,
  cacheMs: 5 * 60_000,
};

const SIN_CONTROL = /^[^\u0000-\u001f\u007f]*$/;
const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '[::1]']);
const PLACA_POR_DEFECTO = 'pi4-completa';

const RECORDATORIO_EDICION =
  'Revisión en copia con autor llm. El archivo original y la revisión base no cambian. Qué entra al diseño lo decide una persona (RU-22).';
const RU26 = 'Un DRC sin hallazgos no valida la placa (RU-26). Éxito de una edición = ningún hallazgo nuevo ni desconexión nueva frente a la base.';

// ───────────────────────────── Configuración ─────────────────────────────

/** Lee PCBQA_URL y PCBQA_PLACA. Un valor inválido no tumba el servidor: cada herramienta devuelve el motivo. */
function leerConfig(env) {
  const placaCruda = (env.PCBQA_PLACA ?? '').trim() || PLACA_POR_DEFECTO;
  const placaOk = PlacaId.safeParse(placaCruda).success;
  const placa = placaOk ? placaCruda : PLACA_POR_DEFECTO;
  const crudo = (env.PCBQA_URL ?? '').trim() || 'http://localhost:3003';
  let url;
  try {
    url = new URL(crudo);
  } catch {
    return { base: null, placa, error: `PCBQA_URL no es una URL válida: «${crudo}»` };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { base: null, placa, error: `PCBQA_URL debe ser http o https; llegó «${url.protocol}»` };
  }
  if (!HOSTS_LOCALES.has(url.hostname)) {
    return { base: null, placa, error: `PCBQA_URL debe apuntar a esta máquina (localhost, 127.0.0.1 o [::1]); llegó «${url.hostname}»` };
  }
  if (url.username || url.password) return { base: null, placa, error: 'PCBQA_URL no puede llevar usuario ni clave' };
  if (!placaOk) return { base: url.origin, placa, error: `PCBQA_PLACA no es un id de placa válido: «${placaCruda}»` };
  return { base: url.origin, placa, error: null };
}

const CONFIG = leerConfig(process.env);

// ───────────────────────────── HTTP con límites ─────────────────────────────

/** Error que se devuelve tal cual al modelo (`isError: true`). */
class FalloHerramienta extends Error {}

function resumirIssues(error, max = 5) {
  const lista = error.issues.slice(0, max).map((i) => `${i.path.length ? i.path.join('.') : '(raíz)'}: ${i.message}`);
  const resto = error.issues.length - max;
  return lista.join('; ') + (resto > 0 ? `; y ${resto} más` : '');
}

function describirFalloRed(e, que, ms) {
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return `${que}: sin respuesta en ${ms / 1000} s (límite de tiempo)`;
  const causa = e?.cause?.code ?? e?.cause?.message ?? e?.message ?? String(e);
  return `${que}: no se pudo conectar con ${CONFIG.base} (${causa}). ¿Está corriendo la app? npm run dev -- -p 3003`;
}

async function leerCuerpo(res, maxBytes, que) {
  const largo = Number(res.headers.get('content-length'));
  if (Number.isFinite(largo) && largo > maxBytes) {
    await res.body?.cancel();
    throw new FalloHerramienta(`${que}: la respuesta pesa ${largo} bytes y el límite es ${maxBytes}`);
  }
  if (!res.body) return '';
  const lector = res.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await lector.cancel();
      throw new FalloHerramienta(`${que}: la respuesta supera el límite de ${maxBytes} bytes`);
    }
    partes.push(value);
  }
  return Buffer.concat(partes).toString('utf8');
}

/** Un pedido a la app. Devuelve `{ status, datos }`; 204 trae `datos: null`. Cualquier fallo es un FalloHerramienta literal. */
async function pedir(metodo, ruta, { cuerpo, limite = LIMITES.corto } = {}) {
  if (CONFIG.error) throw new FalloHerramienta(CONFIG.error);
  const que = `${metodo} ${ruta}`;
  let res;
  try {
    res = await fetch(CONFIG.base + ruta, {
      method: metodo,
      headers: cuerpo === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      redirect: 'error',
      signal: AbortSignal.timeout(limite.ms),
    });
  } catch (e) {
    throw new FalloHerramienta(describirFalloRed(e, que, limite.ms));
  }
  if (res.status === 204) {
    await res.body?.cancel();
    return { status: 204, datos: null };
  }
  let texto;
  try {
    texto = await leerCuerpo(res, limite.bytes, que);
  } catch (e) {
    if (e instanceof FalloHerramienta) throw e;
    throw new FalloHerramienta(describirFalloRed(e, que, limite.ms));
  }
  let datos;
  try {
    datos = texto === '' ? null : JSON.parse(texto);
  } catch {
    datos = undefined;
  }
  if (!res.ok) {
    const err = ErrorRespuesta.safeParse(datos);
    const motivo = err.success ? err.data.error : texto.trim().slice(0, 300) || res.statusText || 'sin cuerpo';
    throw new FalloHerramienta(`HTTP ${res.status} en ${que}: ${motivo}`);
  }
  if (datos === undefined) throw new FalloHerramienta(`${que}: la respuesta no es JSON (HTTP ${res.status})`);
  return { status: res.status, datos };
}

function enContrato(esquema, datos, nombre, que) {
  const r = esquema.safeParse(datos);
  if (r.success) return r.data;
  throw new FalloHerramienta(`${que}: respuesta fuera del contrato ${PIEZAS_CONTRACT_VERSION} (${nombre}): ${resumirIssues(r.error)}`);
}

// ───────────────────────────── Lecturas ─────────────────────────────

const cacheInventarios = new Map();

/** Inventario de una revisión, validado con el contrato. En memoria unos minutos: una revisión no cambia. */
function inventario(placa, rev) {
  const clave = `${placa}@${rev}`;
  const hit = cacheInventarios.get(clave);
  if (hit && Date.now() - hit.t < LIMITES.cacheMs) return hit.p;
  const ruta = urlInventario(placa, rev);
  const p = pedir('GET', ruta, { limite: LIMITES.inventario }).then(({ datos }) => enContrato(Inventario, datos, 'Inventario', `GET ${ruta}`));
  p.catch(() => {
    if (cacheInventarios.get(clave)?.p === p) cacheInventarios.delete(clave);
  });
  cacheInventarios.set(clave, { t: Date.now(), p });
  while (cacheInventarios.size > LIMITES.cacheInventarios) cacheInventarios.delete(cacheInventarios.keys().next().value);
  return p;
}

async function leerVista(placa) {
  const ruta = urlVista(placa);
  const { datos } = await pedir('GET', ruta);
  return enContrato(EstadoVista, datos, 'EstadoVista', `GET ${ruta}`);
}

async function leerPlacas() {
  const { datos } = await pedir('GET', PIEZAS_ROUTES.placas);
  return enContrato(z.array(PlacaResumen), datos, 'PlacaResumen[]', `GET ${PIEZAS_ROUTES.placas}`);
}

// ───────────────────────────── Ayudas de formato ─────────────────────────────

const redondear = (n) => Math.round(n * 1000) / 1000;
const describirOrigen = (o) => ({ origen: o, relleno: esRelleno(o), descripcion: ORIGEN_DESCRIPCION[o] });
const datosEjemplo = (inv) => (inv.isSampleData ? { isSampleData: true, notaEjemplo: inv.nota } : {});

/** `*` es comodín. Sin comodín: `exacto` compara entero y `contiene` busca dentro. Nunca distingue mayúsculas. */
function comparador(patron, sinComodin) {
  const p = patron.toLowerCase();
  if (p.includes('*')) {
    const re = new RegExp(`^${p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    return (s) => re.test(s.toLowerCase());
  }
  return sinComodin === 'exacto' ? (s) => s.toLowerCase() === p : (s) => s.toLowerCase().includes(p);
}

function resumenOp(op) {
  switch (op.op) {
    case 'borrar':
      return `borrar ${op.ref}`;
    case 'mover':
      return `mover ${op.ref} a (${op.x}, ${op.y})${op.rot === undefined ? '' : ` rot ${op.rot}°`}`;
    case 'rotar':
      return `rotar ${op.ref} a ${op.rot}°`;
    case 'cambiar_valor':
      return `valor de ${op.ref} → ${op.valor}`;
    default:
      return JSON.stringify(op);
  }
}

/** Resuelve referencias contra el inventario sin distinguir mayúsculas. Lanza con las que no existen. */
function resolverRefs(inv, refs) {
  const porMinuscula = new Map(inv.piezas.map((p) => [p.ref.toLowerCase(), p.ref]));
  const faltan = [];
  const resueltas = refs.map((r) => {
    const real = porMinuscula.get(r.toLowerCase());
    if (!real) faltan.push(r);
    return real ?? r;
  });
  if (faltan.length) {
    throw new FalloHerramienta(
      `no existen en ${inv.placaId} (revisión ${inv.revisionId}): ${faltan.join(', ')}. No se cambió nada. Usa buscar_piezas para ver las referencias.`,
    );
  }
  return [...new Set(resueltas)];
}

function buscarPieza(inv, ref) {
  const exacta = inv.piezas.find((p) => p.ref === ref) ?? inv.piezas.find((p) => p.ref.toLowerCase() === ref.toLowerCase());
  if (exacta) return exacta;
  const prefijo = ref.toLowerCase().replace(/\d+$/, '');
  const parecidas = inv.piezas
    .filter((p) => prefijo && p.ref.toLowerCase().startsWith(prefijo))
    .map((p) => p.ref)
    .slice(0, 12);
  throw new FalloHerramienta(
    `no existe la pieza ${ref} en ${inv.placaId} (revisión ${inv.revisionId})${parecidas.length ? `. Parecidas: ${parecidas.join(', ')}` : ''}`,
  );
}

/**
 * Comprueba contra el inventario de la revisión que muestra la vista. Si no se puede leer (app sin esa ruta), no
 * bloquea: devuelve `{ aviso }` y el cambio sigue; la app valida igual. Si lee y algo no existe, lanza.
 */
async function conInventarioDeLaVista(placa, fn) {
  let inv;
  try {
    const vista = await leerVista(placa);
    inv = await inventario(placa, vista.revisionId ?? 'base');
  } catch (e) {
    if (e instanceof FalloHerramienta) return { aviso: `sin comprobar contra el inventario: ${e.message}` };
    throw e;
  }
  return { inv, valor: fn(inv) };
}

// ───────────────────────────── Escrituras ─────────────────────────────

async function cambiarVista(placa, cambios) {
  const v = CambioVista.safeParse({ placa, origen: 'llm', ...cambios });
  if (!v.success) throw new FalloHerramienta(`cambio de vista inválido, no se envió: ${resumirIssues(v.error)}`);
  const { datos } = await pedir('POST', PIEZAS_ROUTES.vista, { cuerpo: v.data });
  return enContrato(EstadoVista, datos, 'EstadoVista', `POST ${PIEZAS_ROUTES.vista}`);
}

function salidaVista(estado, extra = {}) {
  const out = { ok: true, version: estado.version, origen: estado.origen, ...extra, vista: estado };
  if (estado.estres.escenario !== 'apagado') out.rotuloSimulacion = PIEZAS_ROTULOS.simulacion;
  return out;
}

function rotuloDrc(placa) {
  return `${placa.startsWith('pi4-') ? PIEZAS_ROTULOS.drcReconstruccion : 'DRC de una copia del diseño.'} ${RU26}`;
}

async function editar({ placa, base, motivo, mostrar }, ops) {
  const p = placa ?? CONFIG.placa;
  const b = base ?? 'base';
  const v = CrearRevision.safeParse({ placa: p, base: b, plan: { ops, autor: 'llm', ...(motivo ? { motivo } : {}) } });
  if (!v.success) throw new FalloHerramienta(`plan inválido, no se envió: ${resumirIssues(v.error)}`);
  const { datos } = await pedir('POST', PIEZAS_ROUTES.revisiones, { cuerpo: v.data, limite: LIMITES.revision });
  const res = enContrato(ResultadoEdicion, datos, 'ResultadoEdicion', `POST ${PIEZAS_ROUTES.revisiones}`);
  const id = res.revision.id;

  let vista;
  if (mostrar === false) vista = 'la vista no se cambió (mostrar: false)';
  else {
    try {
      const e = await cambiarVista(p, { revisionId: id });
      vista = `la vista muestra ahora la revisión ${id} (versión ${e.version})`;
    } catch (e) {
      if (!(e instanceof FalloHerramienta)) throw e;
      vista = `la revisión se creó pero la vista no cambió: ${e.message}`;
    }
  }

  const rotas = res.conexionesRotas;
  return {
    placa: p,
    revision: {
      id,
      padre: res.revision.padre,
      sha256: res.revision.sha256,
      creada: res.revision.creada,
      autor: res.revision.plan?.autor ?? null,
      ops: (res.revision.plan?.ops ?? []).map(resumenOp),
    },
    cambios: res.cambios,
    conexionesRotas: {
      total: rotas.length,
      lista: rotas.slice(0, LIMITES.conexionesRotas).map((c) => `${c.ref}.${c.pad} (${c.red})`),
      ...(rotas.length > LIMITES.conexionesRotas ? { yMas: rotas.length - LIMITES.conexionesRotas } : {}),
      nota: 'Pads con red que quedaron separados de sus pistas. No se rutea de nuevo.',
    },
    drc: res.drc ? { total: res.drc.total, porTipo: res.drc.porTipo, nota: res.drc.nota, rotulo: rotuloDrc(p) } : 'no se corrió (drc: null)',
    vista,
    recordatorio: RECORDATORIO_EDICION,
    encadenar: `Para seguir editando sobre esta revisión, pasa base: "${id}".`,
  };
}

// ───────────────────────────── Registro de herramientas ─────────────────────────────

function responder(salida) {
  let texto = typeof salida === 'string' ? salida : JSON.stringify(salida, null, 1);
  if (texto.length > LIMITES.textoRespuesta) {
    texto = `${texto.slice(0, LIMITES.textoRespuesta)}\n… [recortado: ${texto.length} caracteres; afina el filtro]`;
  }
  return { content: [{ type: 'text', text: texto }] };
}

function registrar(servidor, nombre, { titulo, descripcion, entrada, lectura = false, idempotente = false }, fn) {
  servidor.registerTool(
    nombre,
    {
      title: titulo,
      description: descripcion,
      inputSchema: entrada,
      annotations: { readOnlyHint: lectura, destructiveHint: false, idempotentHint: lectura || idempotente, openWorldHint: false },
    },
    async (args) => {
      try {
        return responder(await fn(args ?? {}));
      } catch (e) {
        const texto = e instanceof FalloHerramienta ? e.message : `error interno del servidor MCP: ${e?.message ?? String(e)}`;
        return { content: [{ type: 'text', text: texto }], isError: true };
      }
    },
  );
}

const Filtro = z.string().min(1).max(64).regex(SIN_CONTROL, 'sin caracteres de control');
const Motivo = z.string().max(PIEZAS_LIMITES.motivo).regex(SIN_CONTROL, 'sin caracteres de control');
const Coord = z.number().min(-PIEZAS_LIMITES.coordenadaOp).max(PIEZAS_LIMITES.coordenadaOp);
const Grados = z.number().min(-360).max(360);
const ListaRefs = z.array(Ref).max(PIEZAS_LIMITES.refsEnVista);

const campoPlaca = PlacaId.optional().describe(`Id de la placa (ver listar_placas). Sin él: ${CONFIG.placa}.`);
const campoRev = RevisionId.optional().describe("Revisión a leer: 'base' o el id que devolvió una edición. Sin él: 'base'.");
const campoBase = RevisionId.optional().describe(
  "Revisión de partida. Sin él: 'base'. Para encadenar ediciones pasa el id de la revisión que devolvió la edición anterior.",
);
const campoMotivo = Motivo.optional().describe('Por qué se hace el cambio. Queda guardado en la revisión.');
const campoMostrar = z.boolean().optional().describe('true (por defecto): la vista pasa a mostrar la revisión nueva. false: la vista no cambia.');
const camposEdicion = { placa: campoPlaca, base: campoBase, motivo: campoMotivo, mostrar: campoMostrar };

const NOTA_EDICION =
  ' Crea una revisión NUEVA en copia (autor llm); el original y la base no cambian. Devuelve la revisión, los cambios, las conexiones rotas y el DRC del motor.';

function registrarHerramientas(servidor) {
  registrar(servidor, 'mover_pieza_demo_pi4', {
    titulo: 'Mover una pieza en una copia de la Pi 4',
    descripcion: 'Crea una revisión visual de la Pi 4 rev. 1.4 y devuelve el enlace 3D. Solicita autorización humana antes de usar confirmado=true. Usa coordenadas KiCad en mm. No ejecuta DRC.',
    entrada: z.object({
      ref: z.string().regex(/^[A-Z][A-Z0-9_-]{0,31}$/),
      x: z.number().min(101).max(186),
      y: z.number().min(76).max(132),
      confirmado: z.literal(true),
    }),
  }, async (cuerpo) => {
    const { datos } = await pedir('POST', '/pcbqa/demo-pi4', { cuerpo });
    return { ...datos, vistaPrevia: new URL(datos.vistaPrevia, CONFIG.base).href };
  });

  // ── Lectura ──
  registrar(
    servidor,
    'listar_placas',
    { titulo: 'Listar placas', descripcion: 'Placas disponibles con su fuente, licencia y cuántas revisiones tienen.', entrada: {}, lectura: true },
    async () => {
      const placas = await leerPlacas();
      return {
        placaPorDefecto: CONFIG.placa,
        placas: placas.map((p) => ({
          id: p.id,
          nombre: p.nombre,
          fuente: p.fuente,
          licencia: p.licencia,
          nota: p.nota,
          revisiones: p.revisiones.length,
          ultimaRevision: p.revisiones.at(-1)?.id ?? null,
        })),
      };
    },
  );

  registrar(
    servidor,
    'listar_bloques',
    {
      titulo: 'Listar bloques funcionales',
      descripcion: 'Bloques funcionales de la placa (id, nombre, cuántas piezas, de dónde sale la asignación). Usa el id en mostrar_bloque y buscar_piezas.',
      entrada: { placa: campoPlaca, rev: campoRev },
      lectura: true,
    },
    async ({ placa, rev }) => {
      const p = placa ?? CONFIG.placa;
      const inv = await inventario(p, rev ?? 'base');
      return {
        placa: p,
        revision: inv.revisionId,
        bloques: inv.bloques.map((b) => ({ id: b.id, nombre: b.nombre, piezas: b.piezas.length, ...describirOrigen(b.origen) })),
        sinBloque: inv.piezas.filter((x) => x.bloque === null).length,
        ...datosEjemplo(inv),
      };
    },
  );

  registrar(
    servidor,
    'buscar_piezas',
    {
      titulo: 'Buscar piezas',
      descripcion:
        'Busca piezas por filtros combinables y devuelve una tabla compacta (ref, valor, tipo, cara, bloque, origen, relleno, x, y, pads). ' +
        'En ref y red, sin * se compara el nombre entero; con * es comodín (C1*, *SD*). En valor, sin * busca dentro del texto. Nunca distingue mayúsculas. ' +
        'relleno=true: piezas que no salen de una medición ni de un archivo oficial.',
      entrada: {
        placa: campoPlaca,
        rev: campoRev,
        ref: Filtro.optional().describe('Referencia (U9001) o patrón con * (TP*).'),
        valor: Filtro.optional().describe('Texto dentro del valor (100nF) o patrón con *.'),
        bloque: BloqueId.nullable().optional().describe('Id de bloque (listar_bloques); null = piezas sin bloque.'),
        origen: Origen.optional().describe('Origen exacto del dato de la pieza.'),
        tipo: TipoPieza.optional(),
        red: Filtro.optional().describe('Red a la que conecta algún pad (GND, +5V) o patrón con *.'),
        cara: Cara.optional().describe('F = arriba, B = abajo.'),
        relleno: z.boolean().optional().describe('true: solo rellenadas; false: solo medidas u oficiales.'),
        limite: z.number().int().min(1).max(LIMITES.filasBusqueda).optional().describe(`Filas como máximo. Sin él: ${LIMITES.filasPorDefecto}.`),
      },
      lectura: true,
    },
    async ({ placa, rev, ref, valor, bloque, origen, tipo, red, cara, relleno, limite }) => {
      const p = placa ?? CONFIG.placa;
      const inv = await inventario(p, rev ?? 'base');
      const porRef = ref ? comparador(ref, 'exacto') : null;
      const porValor = valor ? comparador(valor, 'contiene') : null;
      const porRed = red ? comparador(red, 'exacto') : null;
      const todas = inv.piezas.filter(
        (x) =>
          (!porRef || porRef(x.ref)) &&
          (!porValor || porValor(x.valor)) &&
          (bloque === undefined || x.bloque === bloque) &&
          (!origen || x.origen === origen) &&
          (!tipo || x.tipo === tipo) &&
          (!cara || x.cara === cara) &&
          (relleno === undefined || esRelleno(x.origen) === relleno) &&
          (!porRed || x.pads.some((pad) => pad.red !== null && porRed(pad.red))),
      );
      const n = limite ?? LIMITES.filasPorDefecto;
      const filas = todas
        .slice(0, n)
        .map((x) => [x.ref, x.valor, x.tipo, x.cara, x.bloque, x.origen, esRelleno(x.origen), redondear(x.x), redondear(x.y), x.pads.length]);
      const filtro = Object.fromEntries(Object.entries({ ref, valor, bloque, origen, tipo, red, cara, relleno }).filter(([, v]) => v !== undefined));
      return {
        placa: p,
        revision: inv.revisionId,
        filtro,
        total: todas.length,
        mostradas: filas.length,
        ...(todas.length > n ? { aviso: `hay ${todas.length - n} más: sube «limite» (máx. ${LIMITES.filasBusqueda}) o afina el filtro` } : {}),
        columnas: ['ref', 'valor', 'tipo', 'cara', 'bloque', 'origen', 'relleno', 'x_mm', 'y_mm', 'pads'],
        filas,
        ...(filas.some((f) => f[6]) ? { rotuloRelleno: `${PIEZAS_ROTULOS.relleno} Las filas con relleno=true dicen su origen; ver ver_pieza.` } : {}),
        ...datosEjemplo(inv),
      };
    },
  );

  registrar(
    servidor,
    'ver_pieza',
    {
      titulo: 'Ver una pieza',
      descripcion:
        'Detalle de una pieza: valor, huella, cara, posición, bloque, origen de cada dato (pieza, redes, bloque) con su descripción, modelo 3D, campos, pads con su red y, por cada red, qué pads y piezas conecta.',
      entrada: { placa: campoPlaca, rev: campoRev, ref: Ref.describe('Referencia exacta (C1, U9001, TP3).') },
      lectura: true,
    },
    async ({ placa, rev, ref }) => {
      const p = placa ?? CONFIG.placa;
      const inv = await inventario(p, rev ?? 'base');
      const pieza = buscarPieza(inv, ref);
      const redesInv = new Map(inv.redes.map((r) => [r.nombre, r]));
      const nombres = [...new Set(pieza.pads.map((x) => x.red).filter((r) => r !== null))];
      const redes = nombres.map((nombre) => {
        const red = redesInv.get(nombre);
        const otros = (red?.pads ?? []).filter((pr) => !pr.startsWith(`${pieza.ref}.`));
        const piezas = [...new Set(otros.map((pr) => pr.slice(0, pr.indexOf('.'))))];
        return {
          nombre,
          ...(red ? describirOrigen(red.origen) : { origen: null }),
          padsEnLaRed: red?.pads.length ?? 0,
          conectaPads: otros.slice(0, LIMITES.conexionesPorRed),
          ...(otros.length > LIMITES.conexionesPorRed ? { padsNoListados: otros.length - LIMITES.conexionesPorRed } : {}),
          conectaPiezas: piezas.slice(0, LIMITES.piezasConectadas),
          ...(piezas.length > LIMITES.piezasConectadas ? { piezasNoListadas: piezas.length - LIMITES.piezasConectadas } : {}),
        };
      });
      const algunRelleno = [pieza.origen, pieza.origenRedes, pieza.origenBloque].some((o) => o !== null && esRelleno(o));
      return {
        placa: p,
        revision: inv.revisionId,
        ref: pieza.ref,
        valor: pieza.valor,
        huella: pieza.huella,
        tipo: pieza.tipo,
        cara: pieza.cara,
        posicion: { x_mm: redondear(pieza.x), y_mm: redondear(pieza.y), rot_grados: pieza.rot },
        bbox_mm: pieza.bbox.map(redondear),
        bloque: pieza.bloque,
        origen: {
          pieza: describirOrigen(pieza.origen),
          redes: pieza.origenRedes === null ? null : describirOrigen(pieza.origenRedes),
          bloque: pieza.origenBloque === null ? null : describirOrigen(pieza.origenBloque),
        },
        ...(algunRelleno ? { rotuloRelleno: PIEZAS_ROTULOS.relleno } : {}),
        modelo3d: pieza.modelo3d?.existe ? { archivo: pieza.modelo3d.archivo, existe: true } : { archivo: pieza.modelo3d?.archivo ?? null, existe: false, rotulo: PIEZAS_ROTULOS.sinModelo3d },
        campos: pieza.campos,
        pads: {
          total: pieza.pads.length,
          lista: pieza.pads.slice(0, LIMITES.padsPorPieza).map((x) => ({ numero: x.numero, red: x.red, capas: x.capas })),
          ...(pieza.pads.length > LIMITES.padsPorPieza ? { noListados: pieza.pads.length - LIMITES.padsPorPieza } : {}),
        },
        redes,
        graficos: pieza.graficos.length,
        ...datosEjemplo(inv),
      };
    },
  );

  registrar(
    servidor,
    'estado_vista',
    {
      titulo: 'Estado de la vista',
      descripcion:
        'Lo que se ve en pantalla (selección, aislar, bloque, ocultos, 2D/3D, explosión, corte, escenario de estrés, resaltar relleno), con su versión y quién hizo el último cambio. Con «desde», responde «sin cambios» si la versión no subió.',
      entrada: { placa: campoPlaca, desde: z.number().int().nonnegative().optional().describe('Última versión que ya conoces.') },
      lectura: true,
    },
    async ({ placa, desde }) => {
      const p = placa ?? CONFIG.placa;
      const ruta = urlVista(p, desde);
      const { status, datos } = await pedir('GET', ruta);
      if (status === 204) return `sin cambios: la vista de ${p} sigue en la versión ${desde} o anterior`;
      const estado = enContrato(EstadoVista, datos, 'EstadoVista', `GET ${ruta}`);
      return estado.estres.escenario === 'apagado' ? estado : { ...estado, rotuloSimulacion: PIEZAS_ROTULOS.simulacion };
    },
  );

  // ── Vista (POST /api/pcbqa/vista, origen llm) ──
  registrar(
    servidor,
    'seleccionar',
    {
      titulo: 'Seleccionar piezas',
      descripcion:
        'Reemplaza la selección de la vista por estas referencias (la interfaz ilumina sus pads, serigrafía y redes). [] limpia la selección. Comprueba antes que existan en la revisión que muestra la vista.',
      entrada: { placa: campoPlaca, refs: ListaRefs.describe('Referencias a seleccionar.') },
      idempotente: true,
    },
    async ({ placa, refs }) => {
      const p = placa ?? CONFIG.placa;
      const r = refs.length ? await conInventarioDeLaVista(p, (inv) => resolverRefs(inv, refs)) : { valor: [] };
      const estado = await cambiarVista(p, { seleccion: r.valor ?? refs });
      return salidaVista(estado, { seleccion: estado.seleccion, ...(r.aviso ? { aviso: r.aviso } : {}) });
    },
  );

  registrar(
    servidor,
    'aislar',
    {
      titulo: 'Aislar',
      descripcion: 'Activa o desactiva el aislamiento: la interfaz deja a la vista solo la selección y el bloque activo.',
      entrada: { placa: campoPlaca, activo: z.boolean().describe('true aísla, false vuelve a mostrar todo.') },
      idempotente: true,
    },
    async ({ placa, activo }) => salidaVista(await cambiarVista(placa ?? CONFIG.placa, { aislar: activo })),
  );

  registrar(
    servidor,
    'mostrar_bloque',
    {
      titulo: 'Mostrar bloque funcional',
      descripcion: 'Marca un bloque funcional como activo (null lo quita). Con aislar=true lo aísla en el mismo cambio. Comprueba antes que el bloque exista.',
      entrada: {
        placa: campoPlaca,
        bloque: BloqueId.nullable().describe('Id del bloque (listar_bloques) o null.'),
        aislar: z.boolean().optional().describe('Si viene, fija también el aislamiento en el mismo cambio.'),
      },
      idempotente: true,
    },
    async ({ placa, bloque, aislar }) => {
      const p = placa ?? CONFIG.placa;
      let info = null;
      let aviso = null;
      if (bloque !== null) {
        const r = await conInventarioDeLaVista(p, (inv) => {
          const b = inv.bloques.find((x) => x.id === bloque);
          if (!b) {
            throw new FalloHerramienta(
              `no existe el bloque «${bloque}» en ${inv.placaId} (revisión ${inv.revisionId}). Bloques: ${inv.bloques.map((x) => x.id).join(', ') || 'ninguno'}. No se cambió nada.`,
            );
          }
          return { id: b.id, nombre: b.nombre, piezas: b.piezas.length, ...describirOrigen(b.origen) };
        });
        info = r.valor ?? null;
        aviso = r.aviso ?? null;
      }
      const estado = await cambiarVista(p, { bloque, ...(aislar === undefined ? {} : { aislar }) });
      return salidaVista(estado, { bloque: info ?? estado.bloque, ...(aviso ? { aviso } : {}) });
    },
  );

  registrar(
    servidor,
    'ocultar',
    {
      titulo: 'Ocultar piezas',
      descripcion: 'Reemplaza la lista de piezas ocultas por estas referencias. [] vuelve a mostrar todas. Comprueba antes que existan.',
      entrada: { placa: campoPlaca, refs: ListaRefs.describe('Lista completa de piezas ocultas.') },
      idempotente: true,
    },
    async ({ placa, refs }) => {
      const p = placa ?? CONFIG.placa;
      const r = refs.length ? await conInventarioDeLaVista(p, (inv) => resolverRefs(inv, refs)) : { valor: [] };
      const estado = await cambiarVista(p, { ocultos: r.valor ?? refs });
      return salidaVista(estado, { ocultos: estado.ocultos, ...(r.aviso ? { aviso: r.aviso } : {}) });
    },
  );

  registrar(
    servidor,
    'modo',
    {
      titulo: 'Vista 2D o 3D',
      descripcion: 'Cambia la vista entre 2D (capas) y 3D.',
      entrada: { placa: campoPlaca, modo: z.enum(['2d', '3d']) },
      idempotente: true,
    },
    async ({ placa, modo }) => salidaVista(await cambiarVista(placa ?? CONFIG.placa, { modo })),
  );

  registrar(
    servidor,
    'explotar',
    {
      titulo: 'Vista explotada',
      descripcion: 'Separa las piezas de la placa en 3D. 0 = armada, 1 = separación máxima.',
      entrada: { placa: campoPlaca, factor: z.number().min(0).max(1) },
      idempotente: true,
    },
    async ({ placa, factor }) => salidaVista(await cambiarVista(placa ?? CONFIG.placa, { explosion: factor })),
  );

  registrar(
    servidor,
    'cortar',
    {
      titulo: 'Corte',
      descripcion: `Corta la vista con un plano perpendicular al eje x o y, en la posición dada (mm, marco KiCad). eje null quita el corte. El apilado que se ve es «${PIEZAS_ROTULOS.corte}»`,
      entrada: {
        placa: campoPlaca,
        eje: z.enum(['x', 'y']).nullable().describe('x, y o null para quitar el corte.'),
        pos: z.number().min(-PIEZAS_LIMITES.coordenadaOp).max(PIEZAS_LIMITES.coordenadaOp).optional().describe('Posición del plano en mm. Sin ella: 0.'),
      },
      idempotente: true,
    },
    async ({ placa, eje, pos }) => {
      const estado = await cambiarVista(placa ?? CONFIG.placa, { corte: { eje, pos: pos ?? 0 } });
      return salidaVista(estado, eje === null ? {} : { rotuloCorte: PIEZAS_ROTULOS.corte });
    },
  );

  registrar(
    servidor,
    'estres',
    {
      titulo: 'Test de estrés simulado',
      descripcion:
        'Pone el escenario del test de estrés SIMULADO (apagado, reposo, video, cpu, usb, maximo). La interfaz ilumina las piezas y muestra mA, tensión por riel y temperatura inventados. Nada de eso es una medición.',
      entrada: { placa: campoPlaca, escenario: EscenarioEstres },
      idempotente: true,
    },
    async ({ placa, escenario }) => {
      const estado = await cambiarVista(placa ?? CONFIG.placa, { estres: { escenario } });
      return salidaVista(
        estado,
        escenario === 'apagado'
          ? {}
          : {
              nota: 'Las cifras del estrés las calcula la interfaz con una función determinista; este servidor no las recibe. Si las citas, di que son simuladas.',
            },
      );
    },
  );

  registrar(
    servidor,
    'resaltar_relleno',
    {
      titulo: 'Resaltar datos rellenados',
      descripcion: 'Activa o desactiva el resaltado de las piezas rellenadas (no medidas). Devuelve cuántas piezas son relleno si el inventario está disponible.',
      entrada: { placa: campoPlaca, activo: z.boolean() },
      idempotente: true,
    },
    async ({ placa, activo }) => {
      const p = placa ?? CONFIG.placa;
      const estado = await cambiarVista(p, { resaltarRelleno: activo });
      let contador = null;
      try {
        const inv = await inventario(p, estado.revisionId ?? 'base');
        const rellenas = inv.piezas.filter((x) => esRelleno(x.origen)).length;
        contador = `${rellenas} de ${inv.piezas.length} piezas rellenadas`;
      } catch (e) {
        if (!(e instanceof FalloHerramienta)) throw e;
      }
      return salidaVista(estado, { ...(contador ? { contador } : {}), rotuloRelleno: PIEZAS_ROTULOS.relleno });
    },
  );

  registrar(
    servidor,
    'mostrar_revision',
    {
      titulo: 'Mostrar una revisión',
      descripcion:
        "Cambia la revisión que muestra la vista ('base' o el id de una edición). Sirve para volver atrás: las revisiones no se borran ni se reescriben. Comprueba antes que exista.",
      entrada: { placa: campoPlaca, rev: RevisionId.describe("'base' o el id de una revisión (ver revisiones).") },
      idempotente: true,
    },
    async ({ placa, rev }) => {
      const p = placa ?? CONFIG.placa;
      let placas = null;
      let aviso = null;
      try {
        placas = await leerPlacas();
      } catch (e) {
        if (!(e instanceof FalloHerramienta)) throw e;
        aviso = `sin comprobar que la revisión exista: ${e.message}`;
      }
      if (placas) {
        const pl = placas.find((x) => x.id === p);
        if (!pl) throw new FalloHerramienta(`no existe la placa «${p}». Placas: ${placas.map((x) => x.id).join(', ') || 'ninguna'}. No se cambió nada.`);
        if (!pl.revisiones.some((x) => x.id === rev)) {
          throw new FalloHerramienta(`la placa ${p} no tiene la revisión ${rev}. Revisiones: ${pl.revisiones.map((x) => x.id).join(', ')}. No se cambió nada.`);
        }
      }
      const estado = await cambiarVista(p, { revisionId: rev });
      return salidaVista(estado, { revision: estado.revisionId, ...(aviso ? { aviso } : {}) });
    },
  );

  // ── Edición en copia (POST /api/pcbqa/placas/revisiones, autor llm) ──
  registrar(
    servidor,
    'borrar_pieza',
    { titulo: 'Borrar pieza (en copia)', descripcion: `Borra una pieza.${NOTA_EDICION}`, entrada: { ...camposEdicion, ref: Ref } },
    async ({ ref, ...resto }) => editar(resto, [{ op: 'borrar', ref }]),
  );

  registrar(
    servidor,
    'mover_pieza',
    {
      titulo: 'Mover pieza (en copia)',
      descripcion: `Mueve una pieza a (x, y) en mm del marco KiCad (Y hacia abajo); rot opcional en grados.${NOTA_EDICION}`,
      entrada: { ...camposEdicion, ref: Ref, x: Coord, y: Coord, rot: Grados.optional() },
    },
    async ({ ref, x, y, rot, ...resto }) => editar(resto, [{ op: 'mover', ref, x, y, ...(rot === undefined ? {} : { rot }) }]),
  );

  registrar(
    servidor,
    'rotar_pieza',
    {
      titulo: 'Rotar pieza (en copia)',
      descripcion: `Fija la rotación de una pieza en grados (sentido de KiCad).${NOTA_EDICION}`,
      entrada: { ...camposEdicion, ref: Ref, rot: Grados },
    },
    async ({ ref, rot, ...resto }) => editar(resto, [{ op: 'rotar', ref, rot }]),
  );

  registrar(
    servidor,
    'cambiar_valor',
    {
      titulo: 'Cambiar valor (en copia)',
      descripcion: `Cambia el valor de una pieza (100nF, 10k).${NOTA_EDICION}`,
      entrada: { ...camposEdicion, ref: Ref, valor: z.string().min(1).max(PIEZAS_LIMITES.valor).regex(SIN_CONTROL, 'sin caracteres de control') },
    },
    async ({ ref, valor, ...resto }) => editar(resto, [{ op: 'cambiar_valor', ref, valor }]),
  );

  registrar(
    servidor,
    'aplicar_plan',
    {
      titulo: 'Aplicar plan (en copia)',
      descripcion: `Aplica varias operaciones (borrar, mover, rotar, cambiar_valor) en una sola revisión: todas o ninguna. Ninguna puede tocar una pieza que el mismo plan ya borró. Máximo ${PIEZAS_LIMITES.opsPorPlan}.${NOTA_EDICION}`,
      entrada: { ...camposEdicion, ops: z.array(OpEdicion).min(1).max(PIEZAS_LIMITES.opsPorPlan) },
    },
    async ({ ops, ...resto }) => editar(resto, ops),
  );

  registrar(
    servidor,
    'revisiones',
    {
      titulo: 'Revisiones de una placa',
      descripcion: 'Historial de revisiones de una placa: id, padre, fecha, sha256, autor, motivo y operaciones.',
      entrada: { placa: campoPlaca },
      lectura: true,
    },
    async ({ placa }) => {
      const p = placa ?? CONFIG.placa;
      const placas = await leerPlacas();
      const pl = placas.find((x) => x.id === p);
      if (!pl) throw new FalloHerramienta(`no existe la placa «${p}». Placas: ${placas.map((x) => x.id).join(', ') || 'ninguna'}`);
      return {
        placa: p,
        total: pl.revisiones.length,
        revisiones: pl.revisiones.map((rv) => ({
          id: rv.id,
          padre: rv.padre,
          creada: rv.creada,
          sha256: rv.sha256,
          autor: rv.plan?.autor ?? null,
          motivo: rv.plan?.motivo ?? null,
          ops: (rv.plan?.ops ?? []).map(resumenOp),
        })),
      };
    },
  );
}

// ───────────────────────────── Arranque ─────────────────────────────

const INSTRUCCIONES = [
  'Herramientas para operar una placa KiCad pieza por pieza en la app PCB QA.',
  'Flujo: buscar_piezas / ver_pieza → seleccionar, mostrar_bloque, aislar para mostrar → editar en copia → leer conexiones rotas y DRC → explicar.',
  'Las ediciones crean revisiones nuevas en copia (autor llm); el original no se toca y una persona decide qué entra al diseño.',
  `Lo rellenado se dice rellenado (${PIEZAS_ROTULOS.relleno}). El estrés es simulado (${PIEZAS_ROTULOS.simulacion}).`,
  'Nunca afirmes que la placa real pasa o funciona: el DRC de una revisión no valida la placa.',
].join(' ');

const servidor = new McpServer({ name: NOMBRE, version: VERSION }, { instructions: INSTRUCCIONES });
registrarHerramientas(servidor);
await servidor.connect(new StdioServerTransport());
process.stderr.write(
  `${NOMBRE} ${VERSION}: listo por stdio · app ${CONFIG.base ?? '—'} · placa por defecto ${CONFIG.placa}${CONFIG.error ? ` · ERROR DE CONFIGURACIÓN: ${CONFIG.error}` : ''}\n`,
);
