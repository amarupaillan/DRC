/**
 * Comparación A → B por huella (`fingerprint`). Mismo objeto en otra posición es `moved`;
 * lo excluido nunca cuenta como resuelto. Solo se compara dentro del mismo proyecto y con las
 * mismas reglas; si no, se dice por qué y no se clasifica nada.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_CONTRACT_VERSION, PcbQaComparison, type PcbQaComparison as Comparacion, type PcbQaRun } from '@/contracts/pcbqa';
import { stateDir } from '@/server/state';

const carpeta = () => path.join(stateDir(), 'pcbqa', 'comparisons');
const misma = (a: PcbQaRun['findings'][number]['location'], b: PcbQaRun['findings'][number]['location']) =>
  (!a && !b) || (!!a && !!b && Math.abs(a.x - b.x) < 1e-3 && Math.abs(a.y - b.y) < 1e-3);

export function comparar(base: PcbQaRun, head: PcbQaRun): Comparacion {
  const motivos: string[] = [];
  if (base.projectId !== head.projectId) motivos.push(`Proyectos distintos: ${base.projectId} y ${head.projectId}.`);
  if (base.checkType !== head.checkType) motivos.push('Las corridas no son del mismo tipo de prueba.');
  if (base.rulesHash !== head.rulesHash) motivos.push('Las reglas congeladas (rulesHash) no coinciden.');
  for (const [r, n] of [[base, 'A'], [head, 'B']] as const) {
    if (r.result === 'tool_error' || r.result === 'not_executed') motivos.push(`La corrida ${n} no tiene un resultado del motor (${r.result}).`);
  }
  const comparable = motivos.length === 0;
  const items: Comparacion['items'] = [];
  if (comparable) {
    const enHead = new Map(head.findings.map((f) => [f.fingerprint, f]));
    const vistos = new Set<string>();
    for (const b of base.findings) {
      const h = enHead.get(b.fingerprint);
      vistos.add(b.fingerprint);
      const status = !h ? 'resolved' : h.excluded ? 'excluded' : misma(b.location, h.location) ? 'still_present' : 'moved';
      items.push({ status, fingerprint: b.fingerprint, ruleCode: b.ruleCode, baseFindingId: b.findingId, headFindingId: h?.findingId ?? null });
    }
    for (const h of head.findings) {
      if (vistos.has(h.fingerprint)) continue;
      items.push({ status: h.excluded ? 'excluded' : 'new', fingerprint: h.fingerprint, ruleCode: h.ruleCode, baseFindingId: null, headFindingId: h.findingId });
    }
  }
  return PcbQaComparison.parse({
    contractVersion: PCBQA_CONTRACT_VERSION,
    comparisonId: `cmp-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`,
    baseRunId: base.runId, headRunId: head.runId,
    comparable, notComparableReasons: motivos,
    engineVersionChanged: base.engine.version !== head.engine.version,
    items, isSampleData: false, createdAt: new Date().toISOString(),
  });
}

export async function guardarComparacion(c: Comparacion): Promise<void> {
  await mkdir(carpeta(), { recursive: true });
  await writeFile(path.join(carpeta(), `${c.comparisonId}.json`), JSON.stringify(c, null, 2));
}

export async function listarComparaciones(): Promise<Comparacion[]> {
  let archivos: string[];
  try { archivos = (await readdir(carpeta())).filter((f) => /^cmp-[a-z0-9]+-[0-9a-f]{6}\.json$/.test(f)); } catch { return []; }
  const todas = await Promise.all(archivos.map(async (f) => {
    try { const r = PcbQaComparison.safeParse(JSON.parse(await readFile(path.join(carpeta(), f), 'utf8'))); return r.success ? r.data : null; } catch { return null; }
  }));
  return todas.filter((c): c is Comparacion => c !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
