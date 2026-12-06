/**
 * Hueco 8 · Datos de test: corre placas con infracciones conocidas por el motor real y cuenta aciertos sobre el total.
 * Un acierto exige el mismo `result`, el mismo `toolError.kind` si aplica y el mismo multiconjunto de `ruleCode`.
 * El resultado se guarda en `<stateDir>/pcbqa/datos-test/ultima.json` y se reutiliza mientras no cambien
 * los casos, las placas ni la versión del motor.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PcbQaResult } from '@/contracts/pcbqa';
import { kicadCliStatus } from '@/server/kicad/locate';
import { stateDir } from '@/server/state';
import { sha256 } from './hash';
import { runDrc } from './runner';

const Caso = z.object({
  id: z.string(),
  board: z.string(),
  esperado: z.object({ result: PcbQaResult, toolError: z.string().optional(), ruleCodes: z.array(z.string()) }),
  fuente: z.string(),
});
const Manifiesto = z.object({ descripcion: z.string(), casos: z.array(Caso).min(1) });

export interface CasoEvaluado {
  id: string;
  acierto: boolean;
  runId: string;
  esperado: string;
  obtenido: string;
}
export interface Evaluacion {
  clave: string;
  engineVersion: string;
  aciertos: number;
  total: number;
  casos: CasoEvaluado[];
  evaluadoEn: string;
}

const ROOT = () => process.cwd();
const MANIFEST = () => path.join(ROOT(), 'pcbqa', 'fixtures', 'esperado.json');
const outDir = () => path.join(stateDir(), 'pcbqa', 'datos-test');

const firma = (result: string, toolError: string | undefined | null, codes: string[]) =>
  `${result}${toolError ? `/${toolError}` : ''} [${[...codes].sort().join(', ')}]`;

let enCurso: Promise<Evaluacion> | null = null;

/** Evalúa los casos con el motor real. `force` ignora el resultado guardado. Dos llamadas simultáneas comparten la misma evaluación. */
export function evaluarDatosTest(force = false): Promise<Evaluacion> {
  enCurso ??= evaluar(force).finally(() => { enCurso = null; });
  return enCurso;
}

async function evaluar(force: boolean): Promise<Evaluacion> {
  const raw = await readFile(MANIFEST(), 'utf8');
  const manifiesto = Manifiesto.parse(JSON.parse(raw));
  const k = await kicadCliStatus();
  if (!k.available || !k.version) throw new Error(k.error ?? 'kicad-cli no disponible.');
  const boards = await Promise.all(manifiesto.casos.map((c) => readFile(path.resolve(/* turbopackIgnore: true */ ROOT(), c.board))));
  const clave = sha256([raw, k.version, ...boards.map((b) => sha256(b))].join('\n'));

  const cache = path.join(outDir(), 'ultima.json');
  if (!force) {
    try {
      const prev = JSON.parse(await readFile(cache, 'utf8')) as Evaluacion;
      if (prev.clave === clave) return prev;
    } catch {
      // sin evaluación previa
    }
  }

  const runsDir = path.join(outDir(), 'runs');
  await mkdir(runsDir, { recursive: true });
  const casos: CasoEvaluado[] = [];
  for (const [i, c] of manifiesto.casos.entries()) {
    const run = await runDrc({ board: boards[i], projectId: 'datos-test', revisionId: c.id }, { runsDir });
    const esperado = firma(c.esperado.result, c.esperado.toolError, c.esperado.ruleCodes);
    const obtenido = firma(run.result, run.toolError?.kind, run.findings.map((f) => f.ruleCode));
    casos.push({ id: c.id, acierto: esperado === obtenido, runId: run.runId, esperado, obtenido });
  }
  const ev: Evaluacion = {
    clave, engineVersion: k.version, aciertos: casos.filter((c) => c.acierto).length, total: casos.length, casos, evaluadoEn: new Date().toISOString(),
  };
  await writeFile(cache, JSON.stringify(ev, null, 2) + '\n', 'utf8');
  return ev;
}
