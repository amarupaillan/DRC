import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, readdir, open, unlink, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { stateDir } from '@/server/state';
import { kicadEnv, locateKicadCli } from '@/server/kicad/locate';
import { parseBoard } from '../../../../prototipo-vite/src/lib/kicad';
import type { PcbQaFinding } from '@/contracts/pcbqa';
import { FASES_LAB, PeticionLab, prepararContextoDiseno, puedeRegistrarMejora, propuestaSinCambios, varianteDeAceptacion, type FaseLabId, type FichaDivisor, type RevisionLab, type EstadoLab } from '@/huecos/contexto/laboratorio';

const sha = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
const root = () => path.join(stateDir(), 'laboratorio');
const dir = (id: string) => path.join(root(), z.string().uuid().parse(id));
const worker = path.join(process.cwd(), 'src/huecos/agente/laboratorio/herramienta.mjs');
const Motor = z.object({ estado: z.string(), cantidad: z.number().optional(), omitidos: z.array(z.string()).optional(), motivo: z.string().optional() }).passthrough();
const Tecnica = z.object({ boardHash: z.string(), rulesHash: z.string().nullable(), version: z.string().nullable(),
  sinComprobar: z.array(z.string()), paridadSolicitada: z.boolean(), resultados: z.object({ erc: Motor, drc: Motor, netlist: Motor }) }).passthrough();
const Modelo = z.object({ salida_V: z.array(z.number().finite()), cotas_potencia_W: z.array(z.number().finite()), dentro: z.boolean() }).passthrough();
const Medicion = z.object({ boardHash: z.string(), errorMotor: z.boolean(), aceptable: z.boolean(), modelo: Modelo,
  spice: z.string(), verificacion: Tecnica, spiceDetalle: z.object({ motor: z.string().optional(), medidas: z.array(z.object({ caso: z.string(), salida_V: z.number().finite() })).optional() }).passthrough() }).passthrough();

async function json(file: string): Promise<unknown> { return JSON.parse(await readFile(file, 'utf8')); }
async function guardar(r: RevisionLab) {
  const target = path.join(dir(r.id), 'revision.json');
  await writeFile(`${target}.tmp`, JSON.stringify(r, null, 2)); await rename(`${target}.tmp`, target);
}
async function revision(id: string) {
  const r = await json(path.join(dir(id), 'revision.json')) as RevisionLab;
  if (r.version !== 'pcbqa.laboratorio.v1' || r.id !== id) throw Error('Revisión inválida.');
  return r;
}
function fase(r: RevisionLab, id: FaseLabId, estado: EstadoLab, detalle: string, datos: Record<string, unknown> = {}) {
  const fecha = new Date().toISOString();
  r.fases[id] = { estado, detalle, datos, fecha };
  r.actividad.push({ fecha, origen: id === 'propuesta' ? 'receta local · sin LLM' : id === 'requisitos' ? 'generador local' : 'motor local', texto: detalle, estado });
}
async function intacta(r: RevisionLab) {
  if (!r.boardHash || sha(await readFile(path.join(dir(r.id), 'cad/board.kicad_pcb'))) !== r.boardHash) throw Error('El hash de la placa cambió. Crea otra revisión antes de medir.');
}

/** Solo binario configurado por el servidor y herramientas fijas. Nunca usa shell ni entorno heredado. */
async function ejecutar(r: RevisionLab, accion: string, entrada: Record<string, unknown> = {}, script = worker, args: string[] = []) {
  const node = process.env.PCBQA_NODE || process.execPath;
  const env = kicadEnv();
  env.PATH = [path.dirname(node), '/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(path.delimiter);
  env.LANG = 'C'; env.LC_ALL = 'C';
  for (const k of ['KICAD10_SYMBOL_DIR', 'KICAD10_FOOTPRINT_DIR', 'NGSPICE_LIBRARY']) if (process.env[k]) env[k] = process.env[k];
  const kicad = await locateKicadCli(); if (kicad) env.KICAD_CLI = kicad;
  const log = `herramienta-${accion}`;
  const start = Date.now();
  const result = await new Promise<{ code: number | null; out: string; err: string; timeout: boolean; truncado: boolean }>((resolve, reject) => {
    const child = spawn(/* turbopackIgnore: true */ node, [script, ...args], { cwd: dir(r.id), env, shell: false, detached: process.platform !== 'win32', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '', used = 0, timeout = false, truncado = false;
    const matar = () => { try { if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch { /* Ya terminó. */ } };
    const timer = setTimeout(() => { timeout = true; matar(); }, 90_000);
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    const take = (chunk: Buffer, stderr: boolean) => {
      used += chunk.length;
      if (used > 2 * 1024 * 1024) { truncado = true; matar(); return; }
      if (stderr) err += chunk.toString('utf8'); else out += chunk.toString('utf8');
    };
    child.stdout.on('data', (c) => take(c, false)); child.stderr.on('data', (c) => take(c, true));
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err, timeout, truncado }); });
    child.stdin.on('error', () => {}); child.stdin.end(JSON.stringify({ accion, ...entrada }));
  });
  await writeFile(path.join(dir(r.id), `${log}.stdout`), result.out);
  await writeFile(path.join(dir(r.id), `${log}.stderr`), result.err);
  await writeFile(path.join(dir(r.id), `${log}.json`), JSON.stringify({ herramienta: path.basename(script), args, code: result.code,
    timeout: result.timeout, salidaTruncada: result.truncado, duracionMs: Date.now() - start, stdoutSha256: sha(result.out), stderrSha256: sha(result.err) }));
  if (result.timeout || result.truncado || result.code !== 0) throw Error(result.timeout ? 'La herramienta superó 90 segundos.' : result.truncado ? 'La herramienta superó el límite de salida.' : 'La herramienta no pudo completar la fase. Revisa Node 24+, KiCad 10 y sus bibliotecas en la configuración local.');
  return JSON.parse(result.out) as unknown;
}

function resumenMedicion(m: z.infer<typeof Medicion>) {
  return { modelo: m.modelo, spice: m.spice, medidas: m.spiceDetalle.medidas ?? null,
    motor: m.spiceDetalle.motor ?? null, rulesHash: m.verificacion.rulesHash, boardHash: m.boardHash,
    notChecked: [...m.verificacion.sinComprobar, 'Modelo resistivo DC ideal; sin transitorios ni datos de banco.'] };
}
function contextoMemoria(r: RevisionLab) {
  return sha(JSON.stringify([r.boardHash, r.ficha, r.cargaEsfuerzo, r.fases.tecnica.datos.rulesHash, r.fases.tecnica.datos.version, r.fases.esfuerzo.datos.motor]));
}

async function crear(idea: string, ficha: FichaDivisor, cargaEsfuerzo: [number, number], padre: RevisionLab | null = null, diseno?: RevisionLab['diseno']) {
  const id = randomUUID(), creada = new Date().toISOString();
  await mkdir(dir(id));
  const r: RevisionLab = { version: 'pcbqa.laboratorio.v1', id, creada, padre: padre?.id ?? null, idea, ficha, cargaEsfuerzo,
    boardHash: null, isSampleData: true, propuesta: null, actividad: [], aprobacion: null, ...(diseno ? {diseno} : padre?.diseno ? {diseno:padre.diseno} : {}),
    fases: Object.fromEntries(FASES_LAB.map((id) => [id, { estado: 'not_executed', detalle: 'No ejecutada.', datos: {}, fecha: null }])) as RevisionLab['fases'] };
  await writeFile(path.join(dir(id), 'ficha.json'), JSON.stringify(ficha));
  await guardar(r);
  try {
    const result = z.object({ boardHash: z.string(), runtime: z.string(), adaptadorSha256: z.string(), consistencia:z.unknown(),manifiesto:z.unknown() }).parse(await ejecutar(r, 'crear'));
    r.boardHash = result.boardHash;
    fase(r, 'requisitos', 'completed', 'Archivos del divisor DC generados; esto no declara que un producto funcione.', { familia: 'Divisor DC', dimensionesMm: [60, 8], fuente: 'plataforma/src/pcb/divisor.ts', runtime: result.runtime, adaptadorSha256: result.adaptadorSha256, consistencia:result.consistencia,manifiesto:result.manifiesto,origen: diseno ? 'plan_aprobado' : padre?.diseno ? 'variante_de_plan' : 'ejemplo_explicito' });
  } catch (e) { fase(r, 'requisitos', 'tool_error', (e as Error).message); }
  await guardar(r); return r;
}

/** Entrada interna: el servicio de diseño ya comprobó plan, capacidad y aprobación. No se expone como acción HTTP. */
export async function construirRevisionDiseno(idea: string, ficha: FichaDivisor, carga: [number, number], origen: NonNullable<RevisionLab['diseno']>) {
  await mkdir(root(), {recursive:true});
  const lockPath = path.join(root(), '.operacion.lock');
  const lock = await open(lockPath,'wx').catch(()=>{throw Error('Hay otra herramienta local en ejecución.');});
  try { return await crear(idea,ficha,carga,null,origen); }
  finally { await lock.close(); await unlink(lockPath); }
}

/** Todas las revisiones guardadas, sin el tope de la lista del panel. */
async function todasLasRevisiones() {
  const ids = (await readdir(root())).filter((id) => z.string().uuid().safeParse(id).success);
  return (await Promise.all(ids.map((id) => revision(id).catch(() => null)))).filter((r): r is RevisionLab => !!r);
}

export async function listarLaboratorio() {
  await mkdir(root(), { recursive: true });
  const files = (await readdir(root())).filter((id) => z.string().uuid().safeParse(id).success);
  const revisions = await Promise.all(files.slice(-100).map((id) => revision(id).catch(() => null)));
  return revisions.filter((r): r is RevisionLab => !!r).sort((a, b) => b.creada.localeCompare(a.creada));
}

export async function detalleLaboratorio(id: string) {
  const r = await revision(id);
  if (!r.boardHash) return { revision: r, board: null, findings: [] };
  await intacta(r);
  const board = parseBoard(await readFile(path.join(dir(id), 'cad/board.kicad_pcb'), 'utf8'), `${r.padre ? 'Variante' : 'Base'} · ${id.slice(0, 8)}`);
  return { revision: r, board, findings: await findingsDrc(id) };
}

export async function actuarLaboratorio(raw: unknown, aprobacionOrigen: 'usuario' | 'test_integracion' = 'usuario') {
  const p = PeticionLab.parse(raw);
  await mkdir(root(), { recursive: true });
  const lockPath = path.join(root(), '.operacion.lock');
  const lock = await open(lockPath, 'wx').catch(() => { throw Error('Hay otra fase local en ejecución. Espera y vuelve a intentarlo.'); });
  try {
    if (p.accion === 'crear') return await crear(p.idea, p.ficha, p.cargaEsfuerzo);
    const r = await revision(p.id); await intacta(r);
    if (p.accion === 'aplicar') {
      const pr = r.propuesta;
      if (!pr || pr.id !== p.propuestaId || pr.boardHash !== r.boardHash || pr.rulesHash !== r.fases.tecnica.datos.rulesHash) throw Error('La propuesta ya no corresponde a esta revisión.');
      // Una aceptación crea una sola variante (#33). El candado de archivo serializa: la segunda la encuentra.
      const existente = varianteDeAceptacion(await todasLasRevisiones(), r.id, pr.id);
      if (existente) return await revision(existente.id);
      if (propuestaSinCambios(r, pr)) throw Error('La propuesta no cambia el diseño: la variante sería idéntica a la base.');
      const nueva = await crear(r.idea, pr.ficha, r.cargaEsfuerzo, r);
      nueva.aprobacion = { propuestaId: pr.id, fecha: new Date().toISOString(), boardHash: pr.boardHash, origen: aprobacionOrigen };
      await guardar(nueva); return nueva;
    }
    if (r.fases[p.accion].fecha) throw Error('Esta fase ya tiene un resultado guardado. Crea una revisión nueva para repetirla.');
    const requisitos: Partial<Record<typeof p.accion, FaseLabId[]>> = { electrica: ['tecnica'], esfuerzo: ['tecnica', 'electrica'], propuesta: ['tecnica', 'electrica', 'esfuerzo'], comparacion: ['tecnica', 'electrica', 'esfuerzo'] };
    if ((requisitos[p.accion] ?? []).some((id) => !['completed', 'findings'].includes(r.fases[id].estado))) throw Error('Ejecuta primero las fases anteriores y resuelve sus errores de herramienta.');
    try {
      if (p.accion === 'tecnica') {
        const t = Tecnica.parse(await ejecutar(r, 'tecnica'));
        const estados = Object.values(t.resultados).map((m) => m.estado);
        const estado: EstadoLab = estados.some((s) => ['tool_error', 'not_executed'].includes(s)) ? 'tool_error' : estados.includes('findings') ? 'findings' : 'completed';
        fase(r, 'tecnica', estado, 'ERC, DRC, paridad y netlist ejecutados; consultar el alcance de cada motor.', { rulesHash: t.rulesHash, version: t.version, motores: t.resultados, notChecked: t.sinComprobar, paridad: t.paridadSolicitada });
      } else if (p.accion === 'electrica' || p.accion === 'esfuerzo') {
        const m = Medicion.parse(await ejecutar(r, p.accion, { carga: r.cargaEsfuerzo }));
        if (m.verificacion.rulesHash !== r.fases.tecnica.datos.rulesHash) throw Error('Las reglas cambiaron entre fases.');
        let estado: EstadoLab = m.errorMotor ? 'tool_error' : m.aceptable ? 'completed' : 'findings';
        const datos: Record<string, unknown> = resumenMedicion(m);
        const limites = p.accion === 'esfuerzo' ? { ...r.ficha, carga_ohm: r.cargaEsfuerzo } : r.ficha;
        datos.incidencias = [
          ...(m.modelo.salida_V[0] < limites.salida_V[0] || m.modelo.salida_V[1] > limites.salida_V[1] ? [{ criterio: 'VOUT fuera del rango declarado', observado: m.modelo.salida_V, limite: limites.salida_V, unidad: 'V', fuente: `${p.accion}/resultado.json#/modelo/salida_V` }] : []),
          ...(m.modelo.cotas_potencia_W.some((v) => v > limites.potencia_max_W) ? [{ criterio: 'Cota de potencia por resistor supera el límite', observado: Math.max(...m.modelo.cotas_potencia_W), limite: limites.potencia_max_W, unidad: 'W', fuente: `${p.accion}/resultado.json#/modelo/cotas_potencia_W` }] : []),
        ];
        if (p.accion === 'esfuerzo' && !m.errorMotor) {
          const input = path.join(dir(r.id), 'esfuerzo/cad/ficha.json');
          const simulador = path.join(process.cwd(), '.agents/skills/simular-pcb/scripts/divisor.ts');
          const replicas = [];
          for (const seed of ['laboratorio-01', 'laboratorio-02']) {
            const data = z.object({ muestras: z.number(), pasan: z.number(), fallan: z.number(), semilla: z.string(),
              fraccion_cumple: z.number(), ic95_wilson_muestreo: z.array(z.number()), fallas_por_criterio: z.record(z.string(), z.number()) }).passthrough().parse(await ejecutar(r, `mc-${seed}`, {}, simulador, [input, '10000', seed]));
            replicas.push(data);
          }
          datos.replicas = replicas;
          datos.resumen = { carga_ohm: r.cargaEsfuerzo, modelo: m.modelo, replicas };
          datos.supuestos = 'Uniformes independientes de VIN, carga en ohmios y cada resistencia. Simulación exploratoria; sin datos físicos.';
          if (replicas.some((x) => x.fallan > 0)) estado = 'findings';
          await writeFile(path.join(dir(r.id), 'esfuerzo/resumen.json'), JSON.stringify(datos));
        }
        fase(r, p.accion, estado, p.accion === 'electrica' ? 'Tres puntos DC de ngspice contrastados con las cotas analíticas.' : 'Carga declarada ensayada en ngspice y dos réplicas Monte Carlo; no incluye ensayo físico ni ciclos térmicos.', datos);
      } else if (p.accion === 'propuesta') {
        if (r.fases.tecnica.estado !== 'completed') throw Error('Esta receta requiere ERC y DRC sin entradas.');
        const paquete = { ...prepararContextoDiseno(r), memoria: null as unknown };
        const opcion = paquete.opciones[0];
        if (opcion && typeof paquete.rulesHash === 'string') {
          paquete.memoria = await ejecutar(r, 'consultar-memoria', { contexto: contextoMemoria(r) });
          r.propuesta = { id: randomUUID(), origen: 'receta_determinista', texto: opcion.motivo, ficha: opcion.ficha,
            boardHash: r.boardHash!, rulesHash: paquete.rulesHash, requiresHumanApproval: true, paquete };
          fase(r, 'propuesta', 'pending_approval', 'Propuesta local: dividir las resistencias por diez usando el catálogo confirmado. Falta aprobación y medición.', { paquete });
        } else fase(r, 'propuesta', 'completed', 'No hay una edición compatible con esta receta y el catálogo declarado. Revisar el requisito o ampliar las herramientas, sin relajar reglas.', { paquete });
      } else {
        if (!r.padre || !r.aprobacion) throw Error('La comparación requiere una variante aprobada y su revisión de origen.');
        const base = await revision(r.padre); await intacta(base);
        const c = z.object({ comparable: z.boolean(), motivos: z.array(z.string()), inventario: z.unknown(),
          origen: z.unknown(), variante: z.unknown() }).passthrough().parse(await ejecutar(r, 'comparacion', { base: path.join('..', base.id) }));
        const resuelto = puedeRegistrarMejora(c.comparable, base, r);
        fase(r, 'comparacion', c.comparable ? 'completed' : 'findings', c.comparable ? 'Revisiones comparables. Se contrastan también salida y potencia bajo el mismo perfil.' : 'Comparación no válida como mejora; revisar los motivos.', { ...c, requisitoCargaResuelto: resuelto, antes: base.fases.esfuerzo.datos.modelo, despues: r.fases.esfuerzo.datos.modelo });
        const observables = c.comparable && ['completed', 'findings'].includes(r.fases.esfuerzo.estado)
          && !['tecnica', 'electrica', 'esfuerzo'].some((id) => [r, base].some((x) => x.fases[id as FaseLabId].estado === 'tool_error'));
        const feedback = { version: 'pcbqa.feedback-diseno.v1', base: base.id, variante: r.id, boardHash: r.boardHash,
          resuelto, comparable: c.comparable, fuente: 'comparacion/comparacion.json', origen: 'CAD y simulación de ejemplo; sin hardware ni LLM' };
        await writeFile(path.join(dir(r.id), 'comparacion/retroalimentacion.json'), JSON.stringify(feedback));
        let memoria: unknown = null;
        if (observables && base.fases.esfuerzo.estado === 'findings') {
          memoria = await ejecutar(r, 'aprender', { contexto: contextoMemoria(base), resuelto });
        }
        fase(r, 'retroalimentacion', 'completed', memoria ? 'Observación CAD/simulada guardada en memoria Markov de ejemplo: requisito de carga pendiente o resuelto.' : 'Resultado guardado. No se alimenta Markov con una comparación incompleta o fuera de su contexto.', { ...feedback, memoria });
      }
    } catch (e) { fase(r, p.accion, 'tool_error', (e as Error).message); }
    await intacta(r); await guardar(r); return r;
  } finally { await lock.close(); await unlink(lockPath); }
}

const archivos = {
  consistencia:'consistencia.json',manifiesto:'manifiesto.json',
  placa: 'cad/board.kicad_pcb', esquema: 'cad/board.kicad_sch', ficha: 'ficha.json',
  erc: 'tecnica/erc.json', drc: 'tecnica/drc.json', dc: 'electrica/evidencia/spice.json',
  esfuerzo: 'esfuerzo/resumen.json', comparacion: 'comparacion/comparacion.json', feedback: 'comparacion/retroalimentacion.json',
} as const;
export async function archivoLaboratorio(id: string, nombre: string) {
  if (!Object.hasOwn(archivos, nombre)) throw Error('Artefacto no permitido.');
  const r = await revision(id); await intacta(r);
  const file = path.join(dir(id), archivos[nombre as keyof typeof archivos]);
  if ((await stat(file)).size > 25 * 1024 * 1024) throw Error('Artefacto demasiado grande.');
  return { nombre: path.basename(file), bytes: await readFile(file) };
}

async function findingsDrc(id: string): Promise<PcbQaFinding[]> {
  const item = z.object({ description: z.string(), uuid: z.string().nullable().optional(), pos: z.object({ x: z.number().finite(), y: z.number().finite() }).nullable().optional() });
  const entrada = z.object({ type: z.string(), description: z.string(), severity: z.string(), excluded: z.boolean().optional(), items: z.array(item).optional() });
  const schema = z.object({ coordinate_units: z.literal('mm'), violations: z.array(entrada), unconnected_items: z.array(entrada), schematic_parity: z.array(entrada) });
  const raw = await json(path.join(dir(id), 'tecnica/drc.json')).catch(() => null);
  const parsed = schema.safeParse(raw); if (!parsed.success) return [];
  return (['violations', 'unconnected_items', 'schematic_parity'] as const).flatMap((section) => parsed.data[section].map((f, i) => {
    const items = (f.items ?? []).map((it) => ({ description: it.description, uuid: it.uuid ?? null, position: it.pos ? { ...it.pos, units: 'mm' as const } : null }));
    return { findingId: `${section}-${i}`, fingerprint: sha(JSON.stringify([f.type, items.map((x) => x.uuid ?? x.description).sort()])),
      section, ruleCode: f.type, severity: f.severity === 'warning' ? 'warning' as const : 'error' as const, engineSeverity: f.severity,
      message: f.description, items, location: items.find((it) => it.position)?.position ?? null, references: [], excluded: f.excluded ?? false,
      evidence: { reportName: 'drc.json', jsonPointer: `/${section}/${i}`, raw: f }, proposal: null,
      verification: { status: 'pending' as const, verifiedByRunId: null } };
  }));
}
