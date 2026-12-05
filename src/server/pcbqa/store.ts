import { randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_ID_PATTERN, PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import { stateDir } from '@/server/state';

export const RUN_RECORD = 'run.json';

/** `<stateDir>/pcbqa/runs` (RU-4). */
export const defaultRunsDir = () => path.join(stateDir(), 'pcbqa', 'runs');
export const defaultComparisonsDir = () => path.join(stateDir(), 'pcbqa', 'comparisons');

/** ID ordenable por fecha y que cumple `PCBQA_ID_PATTERN`. */
export function newId(now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return `${stamp}-${randomBytes(4).toString('hex')}`;
}

export const isSafeId = (id: string | null): id is string => !!id && PCBQA_ID_PATTERN.test(id);

export async function saveRun(run: PcbQaRun, runsDir = defaultRunsDir()): Promise<PcbQaRun> {
  const valid = PcbQaRun.parse(run);
  await writeFile(path.join(/* turbopackIgnore: true */ runsDir, valid.runId, RUN_RECORD), JSON.stringify(valid, null, 2) + '\n', 'utf8');
  return valid;
}

export async function getRun(runId: string, runsDir = defaultRunsDir()): Promise<PcbQaRun | null> {
  if (!isSafeId(runId)) return null;
  try {
    return PcbQaRun.parse(JSON.parse(await readFile(path.join(/* turbopackIgnore: true */ runsDir, runId, RUN_RECORD), 'utf8')));
  } catch {
    return null;
  }
}

/** Corridas guardadas, la más reciente primero. Una carpeta sin `run.json` válido (corrida a medias) no se lista. */
export async function listRuns(runsDir = defaultRunsDir()): Promise<PcbQaRun[]> {
  let names: string[];
  try {
    names = await readdir(/* turbopackIgnore: true */ runsDir);
  } catch {
    return [];
  }
  const runs = await Promise.all(names.filter(isSafeId).map((n) => getRun(n, runsDir)));
  return runs.filter((r): r is PcbQaRun => r !== null).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/**
 * Bytes de un reporte original de una corrida. Solo se sirven los nombres que la corrida registró en `reports`,
 * así un nombre arbitrario nunca se convierte en ruta.
 */
export async function readRunReport(runId: string, name: string, runsDir = defaultRunsDir()): Promise<Uint8Array | null> {
  const run = await getRun(runId, runsDir);
  const ref = run?.reports.find((r) => r.file.name === name);
  if (!run || !ref) return null;
  try {
    return await readFile(path.join(/* turbopackIgnore: true */ runsDir, run.runId, ref.file.name));
  } catch {
    return null;
  }
}

export async function saveComparison(c: PcbQaComparison, dir = defaultComparisonsDir()): Promise<PcbQaComparison> {
  const valid = PcbQaComparison.parse(c);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(/* turbopackIgnore: true */ dir, `${valid.comparisonId}.json`), JSON.stringify(valid, null, 2) + '\n', 'utf8');
  return valid;
}
