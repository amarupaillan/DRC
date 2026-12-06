/**
 * Hueco 10, Conocimiento: lee la biblioteca técnica de `knowledge/` y elige las fichas que aplican a un hallazgo.
 *
 * Solo servidor: lee disco con `node:fs`. La biblioteca no se edita desde aquí; se toma tal como está.
 * Una ficha sin fuente con URL cuenta en la biblioteca, pero nunca se devuelve como ficha que aplica.
 *
 * Qué se carga (y de dónde sale cada ficha):
 * - `knowledge/tests/catalog.json` y los `knowledge/<disciplina>/catalog.json`: una ficha por prueba (tipo `prueba`).
 * - `knowledge/datos/fabricacion.json`: una ficha por capacidad publicada (ancho, separación, taladro…), con el
 *   valor de cada servicio y su propia fuente (tipo `capacidad`).
 * - `knowledge/<tema>/*.md` con metadatos `id` y `titulo`: una ficha por sección `##` (tipo `articulo`).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

// ---------------------------------------------------------------------------------------------
// Tipos públicos

export interface FuenteFicha {
  /** Título, obra o emisor tal como lo nombra la biblioteca. Si solo hay un enlace, el sitio y la ruta. */
  nombre: string;
  url: string | null;
  /** Archivo local citado: ruta desde la raíz del repo, o el `archivo_local` del manual de KiCad. */
  archivo: string | null;
  /** Sección, tabla o página usada. */
  ubicacion: string | null;
  /** Edición o revisión del documento. */
  edicion: string | null;
  /** Fecha de consulta, si la biblioteca la registra. */
  consultado: string | null;
}

export interface ValorCitado {
  servicio: string;
  servicioId: string;
  magnitud: number;
  minimo: number | null;
  maximo: number | null;
  unidad: string;
  condicion: string;
  nivel: string;
  fuente: FuenteFicha;
}

export type TipoFicha = 'prueba' | 'capacidad' | 'articulo';

export interface Ficha {
  id: string;
  tipo: TipoFicha;
  titulo: string;
  disciplina: string;
  resumen: string;
  /** Resultado esperado de la prueba, aplanado a texto. `null` si no es una prueba. */
  esperado: string | null;
  limitaciones: string | null;
  /** Nivel de la prueba (comprobación CAD, simulación…) o de confianza del dato (fabricante…). */
  nivel: string | null;
  /** `ejecutado`, `implementado` o `documentado` en las pruebas. */
  estado: string | null;
  /** Solo en capacidades: un valor por servicio, cada uno con su fuente. */
  valores: ValorCitado[];
  /** Fuente principal: la primera con URL. */
  fuente: FuenteFicha;
  fuentes: FuenteFicha[];
  /** Archivo de la biblioteca de donde sale la ficha, desde la raíz del repo. */
  ruta: string;
}

export interface EstadoBiblioteca {
  directorio: string;
  fichas: number;
  conFuente: number;
  porTipo: Record<TipoFicha, number>;
  /** Archivos o registros que no se pudieron leer, uno por línea. */
  errores: string[];
}

// ---------------------------------------------------------------------------------------------
// Tabla explícita: código de regla de KiCad → fichas, en orden de relevancia.
// Un código con lista vacía es conocido, pero la biblioteca aún no tiene ficha para él: se dice, no se rellena.

export interface TemaRegla {
  tema: string;
  fichas: readonly string[];
}

export const MAPA_REGLAS: Readonly<Record<string, TemaRegla>> = {
  // DRC, cobre
  clearance: { tema: 'separación mínima entre cobres', fichas: ['PCB-GAP-001', 'fab-separacion_min_mm', 'KICAD-DRC-002', 'KICAD-DRC-001', 'KICAD-DRC-003'] },
  track_width: { tema: 'ancho mínimo de pista', fichas: ['PCB-DFX-001', 'fab-ancho_pista_min_mm', 'PROV-PCB-01', 'fab-cobre_externo_oz'] },
  connection_width: { tema: 'ancho mínimo de conexión de cobre', fichas: ['fab-ancho_pista_min_mm', 'PCB-DFX-001'] },
  track_dangling: { tema: 'pista con extremo sin conectar', fichas: ['PCB-PROFILE-001'] },
  copper_edge_clearance: { tema: 'distancia del cobre al borde de la placa', fichas: ['fab-distancia_cobre_borde_min_mm'] },
  // DRC, taladros y vías
  annular_width: { tema: 'anillo anular mínimo', fichas: ['fab-anillo_anular_min_mm'] },
  via_diameter: { tema: 'diámetro mínimo de vía', fichas: ['fab-diametro_via_min_mm', 'fab-anillo_anular_min_mm', 'fab-taladro_min_mm'] },
  drill_out_of_range: { tema: 'taladro mínimo y relación de aspecto', fichas: ['fab-taladro_min_mm', 'fab-relacion_aspecto_max'] },
  microvia_drill_out_of_range: { tema: 'taladro de microvía', fichas: ['fab-taladro_min_mm', 'fab-relacion_aspecto_max'] },
  hole_clearance: { tema: 'distancia del taladro al cobre', fichas: ['fab-distancia_taladro_cobre_min_mm'] },
  hole_to_hole: { tema: 'distancia entre taladros', fichas: ['fab-distancia_taladros_min_mm'] },
  // DRC, señales
  diff_pair_gap_out_of_range: { tema: 'separación de par diferencial', fichas: ['SI-PAR'] },
  diff_pair_uncoupled_length_too_long: { tema: 'tramo desacoplado de par diferencial', fichas: ['SI-PAR'] },
  skew_out_of_range: { tema: 'desfase entre redes', fichas: ['SI-PAR'] },
  length_out_of_range: { tema: 'longitud de red', fichas: ['SI-PAR'] },
  creepage: { tema: 'distancia de fuga y aislamiento', fichas: ['SEG-BAR'] },
  // ERC
  pin_to_pin: { tema: 'conflicto entre tipos de pin', fichas: ['KICAD-ERC-001'] },
  pin_not_connected: { tema: 'pin sin conectar en el esquema', fichas: ['KICAD-ERC-002'] },
  pin_not_driven: { tema: 'entrada sin excitar en el esquema', fichas: ['KICAD-ERC-002'] },
  // Conocidos, sin ficha en la biblioteca todavía.
  unconnected_items: { tema: 'conexiones pendientes del ratsnest', fichas: [] },
  via_dangling: { tema: 'vía sin conectar', fichas: [] },
  shorting_items: { tema: 'cortocircuito entre redes', fichas: [] },
  silk_over_copper: { tema: 'serigrafía sobre cobre', fichas: [] },
  silk_overlap: { tema: 'serigrafía superpuesta', fichas: [] },
  silk_edge_clearance: { tema: 'serigrafía cerca del borde', fichas: [] },
  courtyards_overlap: { tema: 'zonas de montaje superpuestas', fichas: [] },
  missing_courtyard: { tema: 'huella sin zona de montaje', fichas: [] },
  solder_mask_bridge: { tema: 'puente de máscara de soldadura', fichas: [] },
  isolated_copper: { tema: 'cobre aislado', fichas: [] },
  starved_thermal: { tema: 'alivio térmico insuficiente', fichas: [] },
  copper_sliver: { tema: 'astilla de cobre', fichas: [] },
  invalid_outline: { tema: 'contorno de placa inválido', fichas: [] },
};

/**
 * Palabras del mensaje del motor (inglés y español, sin tildes) → fichas. Complementa la tabla de códigos:
 * suma poco, así que no desplaza el orden de la tabla, pero encuentra fichas cuando el código no está.
 */
const PALABRAS: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/\bnetclass\b|\bclase de red\b|\bclase\b/, ['KICAD-DRC-002']],
  [/\brule\b|\bregla\b|\bcustom\b|\bpersonalizada\b/, ['KICAD-DRC-001']],
  [/\bexclu/, ['KICAD-DRC-003']],
  [/\bclearance\b|\bmargen\b|\bseparacion\b|\bspacing\b/, ['fab-separacion_min_mm']],
  [/\bwidth\b|\bancho\b/, ['fab-ancho_pista_min_mm']],
  [/\bannular\b|\banular\b|\banillo\b/, ['fab-anillo_anular_min_mm']],
  [/\bdrill\b|\btaladro\b|\bagujero\b/, ['fab-taladro_min_mm']],
  [/\bedge\b|\bborde\b|\boutline\b|\bcontorno\b/, ['fab-distancia_cobre_borde_min_mm']],
  [/\bvia\b|\bvias\b/, ['fab-diametro_via_min_mm']],
  [/\bunconnected end\b|\bdangling\b|\bextremo sin conectar\b/, ['PCB-PROFILE-001']],
  [/\bdifferential\b|\bdiff pair\b|\bpar diferencial\b|\bskew\b|\bdesfase\b/, ['SI-PAR']],
  [/\bcreepage\b|\baislamiento\b|\bfuga\b/, ['SEG-BAR']],
];

const VACIAS = new Set(
  ('para por con sin una uno unos unas los las del que este esta from with that this the and has have are was not '
    + 'real actual entre sobre mm').split(' '),
);

export const LIMITE_FICHAS = 5;

// ---------------------------------------------------------------------------------------------
// Búsqueda

export interface Hallazgo {
  ruleCode: string;
  message?: string;
}

/** Fichas con fuente que aplican a un hallazgo, por relevancia. Vacío si la biblioteca no tiene ninguna. */
export function fichasParaHallazgo(h: Hallazgo, limite = LIMITE_FICHAS): Ficha[] {
  return buscarFichas(h, limite).fichas;
}

/**
 * Como `fichasParaHallazgo`, pero dice también cuántas fichas con fuente coinciden en total.
 * Así quien muestra el resultado puede avisar que hay más de las que entrega.
 */
export function buscarFichas({ ruleCode, message = '' }: Hallazgo, limite = LIMITE_FICHAS): { fichas: Ficha[]; total: number } {
  const bib = biblioteca();
  const porId = bib.porId;
  const puntos = new Map<string, number>();
  const sumar = (id: string, p: number) => {
    if (porId.has(id)) puntos.set(id, (puntos.get(id) ?? 0) + p);
  };

  const codigo = ruleCode.trim().toLowerCase();
  const tabla = Object.prototype.hasOwnProperty.call(MAPA_REGLAS, codigo) ? MAPA_REGLAS[codigo] : undefined;
  tabla?.fichas.forEach((id, i) => sumar(id, 100 - 10 * i));

  const texto = normalizar(message);
  if (texto) {
    for (const [re, ids] of PALABRAS) if (re.test(texto)) ids.forEach((id) => sumar(id, 5));
    // Texto libre: solo cuenta si coinciden dos palabras distintas o más del mensaje.
    const palabras = [...new Set(texto.split(' ').filter((p) => p.length >= 5 && !VACIAS.has(p) && !/^\d/.test(p)))];
    if (palabras.length) {
      for (const f of bib.fichas) {
        const indice = bib.indice.get(f.id) ?? '';
        const n = palabras.filter((p) => indice.includes(p)).length;
        if (n >= 2) sumar(f.id, n);
      }
    }
  }

  const tope = Math.max(1, Math.min(10, Math.floor(limite)));
  const conFuente = [...puntos.entries()]
    .map(([id, p]) => ({ f: porId.get(id) as Ficha, p }))
    .filter(({ f }) => tieneFuente(f))
    .sort((a, b) => b.p - a.p || a.f.id.localeCompare(b.f.id));
  return { fichas: conFuente.slice(0, tope).map(({ f }) => f), total: conFuente.length };
}

/** El tema de la tabla para un código, o `null` si el código no está en la tabla. */
export function temaDeRegla(ruleCode: string): TemaRegla | null {
  const c = ruleCode.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(MAPA_REGLAS, c) ? MAPA_REGLAS[c] : null;
}

export function estadoBiblioteca(): EstadoBiblioteca {
  const b = biblioteca();
  const porTipo: Record<TipoFicha, number> = { prueba: 0, capacidad: 0, articulo: 0 };
  for (const f of b.fichas) porTipo[f.tipo]++;
  return {
    directorio: b.directorio,
    fichas: b.fichas.length,
    conFuente: b.fichas.filter(tieneFuente).length,
    porTipo,
    errores: [...b.errores],
  };
}

/** Una ficha tiene fuente si al menos una de sus fuentes trae URL (y, en capacidades, cada valor la trae). */
export function tieneFuente(f: Ficha): boolean {
  if (!f.fuentes.some((x) => !!x.url) || !f.fuente.url) return false;
  return f.valores.every((v) => !!v.fuente.url);
}

/** Vacía la caché; la próxima consulta vuelve a leer `knowledge/`. */
export function recargarBiblioteca(): void {
  cache = null;
}

// ---------------------------------------------------------------------------------------------
// Carga y caché

interface Biblioteca {
  directorio: string;
  fichas: Ficha[];
  porId: Map<string, Ficha>;
  indice: Map<string, string>;
  errores: string[];
}

const VIGENCIA_MS = 60_000;
let cache: { clave: string; en: number; bib: Biblioteca } | null = null;

function directorioBiblioteca(): string {
  return process.env.PCBQA_KNOWLEDGE_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), 'knowledge');
}

function biblioteca(): Biblioteca {
  const dir = directorioBiblioteca();
  const ahora = Date.now();
  if (cache && cache.clave === dir && ahora - cache.en < VIGENCIA_MS) return cache.bib;
  const bib = cargar(dir);
  cache = { clave: dir, en: ahora, bib };
  return bib;
}

/** Ruta desde la raíz del repo, con `/`, para un archivo dentro de `knowledge/`. */
const enRepo = (rel: string) => path.posix.normalize(`knowledge/${rel.replace(/\\/g, '/')}`);

function cargar(dir: string): Biblioteca {
  const errores: string[] = [];
  const fichas: Ficha[] = [];
  const ids = new Set<string>();
  const agregar = (f: Ficha | null) => {
    if (!f || ids.has(f.id)) return;
    ids.add(f.id);
    fichas.push(f);
  };

  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    errores.push(`knowledge/: no existe la carpeta (${dir}).`);
    return { directorio: 'knowledge', fichas, porId: new Map(), indice: new Map(), errores };
  }

  const leerJson = (rel: string): unknown => {
    try {
      return JSON.parse(readFileSync(path.join(dir, rel), 'utf8'));
    } catch (e) {
      errores.push(`${enRepo(rel)}: ${(e as Error).message}`);
      return undefined;
    }
  };

  const enlaces = textosDeEnlaces(dir);

  // 1) Catálogo de pruebas unificado, luego los de cada disciplina (sin repetir IDs).
  if (existsSync(path.join(dir, 'tests', 'catalog.json'))) {
    const crudo = leerJson('tests/catalog.json');
    if (crudo !== undefined) {
      const lista = z.object({ tests: z.array(z.unknown()) }).safeParse(crudo);
      if (!lista.success) errores.push('knowledge/tests/catalog.json: falta la lista `tests`.');
      else lista.data.tests.forEach((t, i) => agregar(prueba(t, null, `tests/catalog.json`, i, enlaces, errores)));
    }
  }
  for (const disc of carpetas(dir)) {
    const rel = `${disc}/catalog.json`;
    if (disc === 'tests' || !existsSync(path.join(dir, rel))) continue;
    const crudo = leerJson(rel);
    if (crudo === undefined) continue;
    if (!Array.isArray(crudo)) {
      errores.push(`${enRepo(rel)}: no es una lista de pruebas.`);
      continue;
    }
    crudo.forEach((t, i) => agregar(prueba(t, disc, rel, i, enlaces, errores)));
  }

  // 2) Capacidades de fabricación publicadas.
  if (existsSync(path.join(dir, 'datos', 'fabricacion.json'))) {
    const crudo = leerJson('datos/fabricacion.json');
    if (crudo !== undefined) capacidades(crudo, errores).forEach(agregar);
  }

  // 3) Artículos con metadatos.
  for (const disc of carpetas(dir)) {
    if (disc === 'skills') continue;
    let archivos: string[] = [];
    try {
      archivos = readdirSync(path.join(dir, disc)).filter((a) => a.endsWith('.md'));
    } catch {
      continue;
    }
    for (const a of archivos) {
      const rel = `${disc}/${a}`;
      let texto: string;
      try {
        texto = readFileSync(path.join(dir, rel), 'utf8');
      } catch (e) {
        errores.push(`${enRepo(rel)}: ${(e as Error).message}`);
        continue;
      }
      articulo(texto, disc, rel).forEach(agregar);
    }
  }

  const porId = new Map(fichas.map((f) => [f.id, f]));
  const indice = new Map(fichas.map((f) => [f.id, normalizar([f.id, f.titulo, f.resumen, f.esperado ?? '', f.limitaciones ?? ''].join(' '))]));
  return { directorio: 'knowledge', fichas, porId, indice, errores };
}

function carpetas(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort();
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------
// Pruebas (catálogos)

const FuenteObjeto = z.object({
  obra: z.string(),
  edicion: z.string().optional(),
  actualizacion: z.string().optional(),
  consulta_local: z.string().optional(),
  seccion: z.string().optional(),
  url: z.string().optional(),
  archivo_local: z.string().optional(),
});

const PruebaCruda = z.object({
  id: z.string().min(1),
  disciplina: z.string().optional(),
  objetivo: z.string(),
  esperado: z.unknown().optional(),
  limitaciones: z.unknown().optional(),
  nivel: z.string().optional(),
  estado: z.string().optional(),
  fuentes: z.array(z.union([z.string(), FuenteObjeto])).default([]),
  fichero_origen: z.string().optional(),
});

function prueba(crudo: unknown, disciplina: string | null, rel: string, i: number, enlaces: Map<string, string>, errores: string[]): Ficha | null {
  const p = PruebaCruda.safeParse(crudo);
  if (!p.success) {
    errores.push(`${enRepo(rel)}[${i}]: ${p.error.issues[0]?.path.join('.') || 'registro'} no tiene el formato de una prueba.`);
    return null;
  }
  const t = p.data;
  const fuentes = t.fuentes.map((f) => (typeof f === 'string' ? fuenteDeTexto(f, enlaces) : fuenteDeObjeto(f)));
  return {
    id: t.id,
    tipo: 'prueba',
    titulo: t.objetivo,
    disciplina: t.disciplina ?? disciplina ?? 'sin disciplina',
    resumen: t.objetivo,
    esperado: aplanar(t.esperado),
    limitaciones: aplanar(t.limitaciones),
    nivel: t.nivel ?? null,
    estado: t.estado ?? null,
    valores: [],
    fuente: principal(fuentes),
    fuentes,
    ruta: enRepo(t.fichero_origen ?? rel),
  };
}

function fuenteDeTexto(s: string, enlaces: Map<string, string>): FuenteFicha {
  if (/^https?:\/\//i.test(s)) {
    return { nombre: enlaces.get(s) ?? sitioYRuta(s), url: s, archivo: null, ubicacion: null, edicion: null, consultado: null };
  }
  const archivo = enRepo(s);
  return { nombre: archivo, url: null, archivo, ubicacion: null, edicion: null, consultado: null };
}

function fuenteDeObjeto(f: z.infer<typeof FuenteObjeto>): FuenteFicha {
  return {
    nombre: f.obra,
    url: f.url ?? null,
    archivo: f.archivo_local ?? null,
    ubicacion: f.seccion ?? null,
    edicion: f.edicion ?? null,
    consultado: f.consulta_local ?? null,
  };
}

function sitioYRuta(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return url;
  }
}

/** Texto de los enlaces Markdown de la biblioteca, por URL exacta. Si una URL aparece varias veces, el texto más largo. */
function textosDeEnlaces(dir: string): Map<string, string> {
  const mapa = new Map<string, string>();
  const archivos = [
    ...safeReaddir(dir).filter((a) => a.endsWith('.md')),
    ...carpetas(dir).filter((d) => d !== 'skills').flatMap((d) => safeReaddir(path.join(dir, d)).filter((a) => a.endsWith('.md')).map((a) => `${d}/${a}`)),
  ];
  for (const a of archivos) {
    let texto = '';
    try {
      texto = readFileSync(path.join(dir, a), 'utf8');
    } catch {
      continue;
    }
    for (const m of texto.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g)) {
      const previo = mapa.get(m[2]);
      if (!previo || m[1].length > previo.length) mapa.set(m[2], m[1]);
    }
  }
  return mapa;
}

function safeReaddir(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------
// Capacidades de fabricación (`datos/fabricacion.json`)

const ValorCrudo = z.object({
  valor: z.number(),
  valor_min: z.number().optional(),
  valor_max: z.number().optional(),
  condicion: z.string().default(''),
  nivel: z.string().default(''),
  fuente: z.object({ titulo: z.string(), url: z.string().optional(), ubicacion: z.string().optional(), consultado: z.string().optional() }),
});

const ServicioCrudo = z.object({
  id: z.string(),
  proveedor: z.string(),
  servicio: z.string(),
  capacidades: z.record(z.string(), z.unknown()),
});

const NOMBRE_CAPACIDAD: Readonly<Record<string, string>> = {
  separacion_min_mm: 'Separación mínima entre cobres',
  ancho_pista_min_mm: 'Ancho mínimo de pista',
  taladro_min_mm: 'Taladro mínimo',
  anillo_anular_min_mm: 'Anillo anular mínimo',
  diametro_via_min_mm: 'Diámetro mínimo de vía',
  distancia_cobre_borde_min_mm: 'Distancia mínima del cobre al borde',
  distancia_taladros_min_mm: 'Distancia mínima entre taladros',
  distancia_taladro_cobre_min_mm: 'Distancia mínima del taladro al cobre',
  relacion_aspecto_max: 'Relación de aspecto máxima',
  cobre_externo_oz: 'Cobre externo',
  capas: 'Capas de cobre',
  espesor_placa_mm: 'Espesor de placa',
};

function unidadDe(clave: string): string {
  const m = /_(mm|oz|um|mil|v|c)$/i.exec(clave);
  return m ? m[1] : '';
}

function capacidades(crudo: unknown, errores: string[]): Ficha[] {
  const rel = 'knowledge/datos/fabricacion.json';
  const lista = z.object({ servicios: z.array(z.unknown()) }).safeParse(crudo);
  if (!lista.success) {
    errores.push(`${rel}: falta la lista \`servicios\`.`);
    return [];
  }
  const porClave = new Map<string, ValorCitado[]>();
  lista.data.servicios.forEach((s, i) => {
    const sv = ServicioCrudo.safeParse(s);
    if (!sv.success) {
      errores.push(`${rel}: servicios[${i}] no tiene el formato de un servicio.`);
      return;
    }
    for (const [clave, v] of Object.entries(sv.data.capacidades)) {
      const val = ValorCrudo.safeParse(v);
      if (!val.success) {
        errores.push(`${rel}: ${sv.data.id}.${clave} no es un valor citado.`);
        continue;
      }
      const d = val.data;
      const lista = porClave.get(clave) ?? [];
      lista.push({
        servicio: `${sv.data.proveedor}, ${sv.data.servicio}`,
        servicioId: sv.data.id,
        magnitud: d.valor,
        minimo: d.valor_min ?? null,
        maximo: d.valor_max ?? null,
        unidad: unidadDe(clave),
        condicion: d.condicion,
        nivel: d.nivel,
        fuente: { nombre: d.fuente.titulo, url: d.fuente.url ?? null, archivo: null, ubicacion: d.fuente.ubicacion ?? null, edicion: null, consultado: d.fuente.consultado ?? null },
      });
      porClave.set(clave, lista);
    }
  });

  return [...porClave.entries()].map(([clave, valores]) => {
    const nombre = NOMBRE_CAPACIDAD[clave] ?? clave;
    const fuentes = valores.map((v) => v.fuente);
    const niveles = [...new Set(valores.map((v) => v.nivel).filter(Boolean))];
    return {
      id: `fab-${clave}`,
      tipo: 'capacidad' as const,
      titulo: `${nombre}, publicada por fabricante (${valores.length} ${valores.length === 1 ? 'servicio' : 'servicios'})`,
      disciplina: 'fabricacion',
      resumen: valores.map((v) => `${v.servicio}: ${v.magnitud}${v.unidad ? ` ${v.unidad}` : ''}`).join('; '),
      esperado: null,
      limitaciones: null,
      nivel: niveles.length ? niveles.join(', ') : null,
      estado: null,
      valores,
      fuente: principal(fuentes),
      fuentes,
      ruta: rel,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Artículos (`knowledge/<tema>/*.md` con metadatos)

function articulo(texto: string, disciplina: string, rel: string): Ficha[] {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(texto);
  if (!fm) return [];
  const meta = new Map<string, string>();
  for (const linea of fm[1].split(/\r?\n/)) {
    const m = /^([a-z_]+):\s*(.*)$/.exec(linea);
    if (m) meta.set(m[1], m[2].trim());
  }
  const id = meta.get('id');
  const titulo = meta.get('titulo');
  if (!id || !titulo) return [];

  const cuerpo = texto.slice(fm[0].length);
  const secciones = cuerpo.split(/^## /m).slice(1).map((s) => {
    const fin = s.indexOf('\n');
    return { titulo: (fin < 0 ? s : s.slice(0, fin)).trim(), cuerpo: fin < 0 ? '' : s.slice(fin + 1) };
  });

  // Tabla de `## Fuentes`: | Emisor y documento | Revisión o fecha | Ubicación | Enlace |
  const tabla = new Map<string, { nombre: string; edicion: string }>();
  const fuentesSec = secciones.find((s) => normalizar(s.titulo) === 'fuentes');
  if (fuentesSec) {
    for (const fila of fuentesSec.cuerpo.split(/\r?\n/)) {
      const celdas = fila.split('|').map((c) => c.trim());
      const enlace = /\((https?:\/\/[^)\s]+)\)/.exec(fila);
      if (celdas.length >= 5 && enlace) tabla.set(sinAncla(enlace[1]), { nombre: celdas[1], edicion: celdas[2] });
    }
  }

  return secciones
    .filter((s) => s !== fuentesSec)
    .map((s) => {
      const fuentes: FuenteFicha[] = [];
      const vistas = new Set<string>();
      for (const m of s.cuerpo.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g)) {
        if (vistas.has(m[2])) continue;
        vistas.add(m[2]);
        const fila = tabla.get(sinAncla(m[2]));
        fuentes.push({ nombre: fila?.nombre ?? m[1], url: m[2], archivo: null, ubicacion: m[1], edicion: fila?.edicion ?? null, consultado: null });
      }
      const parrafo = s.cuerpo.split(/\r?\n\s*\r?\n/).map((p) => p.trim()).find(Boolean) ?? '';
      return {
        id: `${id}#${slug(s.titulo)}`,
        tipo: 'articulo' as const,
        titulo: `${titulo}: ${s.titulo}`,
        disciplina,
        // Los enlaces son citas: ya van en `fuentes`, así que se quitan del resumen.
        resumen: recortar(parrafo.replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, '').replace(/\*\*/g, '').replace(/(\s*·)+\s*$/, '').replace(/\s+/g, ' ').trim()),
        esperado: null,
        limitaciones: null,
        nivel: null,
        estado: null,
        valores: [],
        fuente: principal(fuentes),
        fuentes,
        ruta: enRepo(rel),
      };
    });
}

// ---------------------------------------------------------------------------------------------
// Utilidades

const SIN_FUENTE: FuenteFicha = { nombre: 'sin fuente', url: null, archivo: null, ubicacion: null, edicion: null, consultado: null };

function principal(fuentes: FuenteFicha[]): FuenteFicha {
  return fuentes.find((f) => f.url) ?? fuentes[0] ?? SIN_FUENTE;
}

function aplanar(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(aplanar).filter(Boolean).join(' ');
  if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${aplanar(x) ?? ''}`).join(' · ');
  return null;
}

const DIACRITICOS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, 'g');

/** Minúsculas, sin tildes, solo letras, dígitos, `_` y espacios. */
function normalizar(s: string): string {
  return s.normalize('NFD').replace(DIACRITICOS, '').toLowerCase().replace(/[^a-z0-9_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function sinAncla(url: string): string {
  const i = url.indexOf('#');
  return i < 0 ? url : url.slice(0, i);
}

function slug(s: string): string {
  return normalizar(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function recortar(s: string, max = 400): string {
  if (s.length <= max) return s;
  const corte = s.lastIndexOf('. ', max);
  return corte > 80 ? s.slice(0, corte + 1) : `${s.slice(0, max).trimEnd()}…`;
}
