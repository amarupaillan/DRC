import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PcbQaComparison, PcbQaExamples, PcbQaRun } from '@/contracts/pcbqa';

const DIR = path.join(process.cwd(), 'pcbqa', 'examples');
const RUNS = ['run-a-findings.json', 'run-b-no-findings.json', 'run-erc-not-executed.json', 'run-tool-error.json'];
const COMPARISONS = ['comparison-a-b.json'];

const read = async (name: string) => JSON.parse(await readFile(path.join(DIR, name), 'utf8')) as unknown;

/** Datos de ejemplo del equipo, validados contra el contrato. Siempre `isSampleData: true` (RU-16). */
export async function loadExamples(): Promise<PcbQaExamples> {
  const runs = await Promise.all(RUNS.map(async (f) => PcbQaRun.parse(await read(f))));
  const comparisons = await Promise.all(COMPARISONS.map(async (f) => PcbQaComparison.parse(await read(f))));
  return PcbQaExamples.parse({ isSampleData: true, runs, comparisons });
}
