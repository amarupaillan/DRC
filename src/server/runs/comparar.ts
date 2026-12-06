/**
 * Comparación A → B por huella (`fingerprint`). Mismo objeto en otra posición es `moved`;
 * lo excluido nunca cuenta como resuelto, ni cuando desaparece. Las ocurrencias con la misma huella
 * se emparejan una a una: ninguna se pierde. Solo se compara dentro del mismo proyecto, con las
 * mismas reglas y la misma versión del motor; si no, se dice por qué y no se clasifica nada.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_CONTRACT_VERSION, PcbQaComparison, type PcbQaComparison as Comparacion, type PcbQaRun } from '@/contracts/pcbqa';
import { stateDir } from '@/server/state';

type Hallazgo = PcbQaRun['findings'][number];
const carpeta = () => path.join(stateDir(), 'pcbqa', 'comparisons');

/** Posiciones de los objetos de un hallazgo, por uuid y ordenadas: invertir el orden no es moverse. */
const posiciones = (f: Hallazgo) => f.items
  .map((i) => `${i.uuid ?? '-'}@${i.position ? `${i.position.x.toFixed(3)},${i.position.y.toFixed(3)}` : '-'}`)
  .sort().join(';');

export function comparar(base: PcbQaRun, head: PcbQaRun): Comparacion {
  const motivos: string[] = [];
  if (base.projectId !== head.projectId) motivos.push(`Proyectos distintos: ${base.projectId} y ${head.projectId}.`);
  if (base.checkType !== head.checkType) motivos.push('Las corridas no son del mismo tipo de prueba.');
  if (base.rulesHash !== head.rulesHash) motivos.push('Las reglas congeladas (rulesHash) no coinciden.');
  if (base.engine.version !== head.engine.version) motivos.push(`El motor cambió de versión (${base.engine.version} → ${head.engine.version}): sus reglas por defecto pueden ser otras.`);
  for (const [r, n] of [[base, 'A'], [head, 'B']] as const) {
    if (r.result === 'tool_error' || r.result === 'not_executed') motivos.push(`La corrida ${n} no tiene un resultado del motor (${r.result}).`);
  }
  const comparable = motivos.length === 0;
  const items: Comparacion['items'] = [];
  if (comparable) {
    const pendientes = new Map<string, Hallazgo[]>();
    for (const h of head.findings) pendientes.set(h.fingerprint, [...(pendientes.get(h.fingerprint) ?? []), h]);
    for (const b of base.findings) {
      const cola = pendientes.get(b.fingerprint) ?? [];
      // Primero la ocurrencia en la misma posición; si no hay, la primera que quede.
      const k = Math.max(0, cola.findIndex((h) => posiciones(h) === posiciones(b)));
      const h = cola.length ? cola.splice(k, 1)[0] : undefined;
      const status = b.excluded && !h ? 'excluded'
        : !h ? 'resolved'
        : h.excluded ? 'excluded'
        : posiciones(b) === posiciones(h) ? 'still_present' : 'moved';
      items.push({ status, fingerprint: b.fingerprint, ruleCode: b.ruleCode, baseFindingId: b.findingId, headFindingId: h?.findingId ?? null });
    }
    for (const cola of pendientes.values()) for (const h of cola) {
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
