/**
 * Hueco 8 · Datos de test. Corre placas con infracciones conocidas por el ejecutor real y cuenta aciertos.
 * Lo esperado sale de la sonda real de kicad-cli 10.0.8 (pcbqa/examples/kicad-10.0.8-sonda/README.md):
 * se compara por `ruleCode` y severidad, nunca por el texto (viene en el idioma del sistema).
 * Las corridas de control van a `<stateDir>/pcbqa/controles/`, separadas de las revisiones.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { crearCorrida } from '@/server/runs/ejecutar';
import { stateDir } from '@/server/state';

interface Esperado { result: 'findings' | 'no_findings' | 'tool_error'; hallazgos: Record<string, number> }
interface Caso { id: string; archivo: string; descripcion: string; esperado: Esperado }

const RAIZ = () => path.join(/* turbopackIgnore: true */ process.cwd(), 'pcbqa', 'examples', 'kicad-10.0.8-sonda');
export const CASOS: Caso[] = [
  { id: 'A', archivo: 'A/placa.kicad_pcb', descripcion: 'Pistas SIG_A y SIG_B a 0,10 mm', esperado: { result: 'findings', hallazgos: { 'clearance:error': 1, 'track_dangling:warning': 2 } } },
  { id: 'B', archivo: 'B/placa.kicad_pcb', descripcion: 'SIG_B desplazada a 1 mm', esperado: { result: 'findings', hallazgos: { 'track_dangling:warning': 2 } } },
  { id: 'invalido', archivo: 'invalido/placa.kicad_pcb', descripcion: 'Archivo que no es una placa', esperado: { result: 'tool_error', hallazgos: {} } },
];

export interface ResultadoCaso { id: string; descripcion: string; acierto: boolean; esperado: Esperado; observado: Esperado; runId: string; motivo: string | null }
export interface ResultadoControles { aciertos: number; total: number; motor: string; fecha: string; casos: ResultadoCaso[] }

const archivoResultado = () => path.join(stateDir(), 'pcbqa', 'controles.json');
const clave = (h: Record<string, number>) => JSON.stringify(Object.entries(h).sort());

export async function ejecutarControles(): Promise<ResultadoControles> {
  const carpeta = path.join(stateDir(), 'pcbqa', 'controles');
  const casos: ResultadoCaso[] = [];
  let motor = 'desconocido';
  for (const c of CASOS) {
    const datos = await readFile(path.join(RAIZ(), c.archivo));
    const { run } = await crearCorrida({ board: { nombre: 'placa.kicad_pcb', datos }, projectId: 'control-sonda', revisionId: c.id, revisionLabel: `Control ${c.id}`, carpeta });
    motor = `${run.engine.name} ${run.engine.version}`;
    const hallazgos: Record<string, number> = {};
    for (const f of run.findings) hallazgos[`${f.ruleCode}:${f.severity}`] = (hallazgos[`${f.ruleCode}:${f.severity}`] ?? 0) + 1;
    const observado: Esperado = { result: run.result === 'not_executed' ? 'tool_error' : run.result, hallazgos };
    const acierto = observado.result === c.esperado.result && clave(observado.hallazgos) === clave(c.esperado.hallazgos);
    casos.push({ id: c.id, descripcion: c.descripcion, acierto, esperado: c.esperado, observado, runId: run.runId,
      motivo: acierto ? null : run.toolError?.message ?? 'Los hallazgos observados no coinciden con los esperados.' });
  }
  const r: ResultadoControles = { aciertos: casos.filter((c) => c.acierto).length, total: casos.length, motor, fecha: new Date().toISOString(), casos };
  await mkdir(path.dirname(archivoResultado()), { recursive: true });
  await writeFile(archivoResultado(), JSON.stringify(r, null, 2));
  return r;
}

export async function ultimoControl(): Promise<ResultadoControles | null> {
  try { return JSON.parse(await readFile(archivoResultado(), 'utf8')) as ResultadoControles; } catch { return null; }
}
