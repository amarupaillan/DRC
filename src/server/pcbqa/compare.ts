/**
 * Comparación A → B (CONTRACT.md, «Comparación A → B»). Solo `resolved` cuenta como corregido (RU-20).
 */
import { PCBQA_CONTRACT_VERSION, type PcbQaComparison, type PcbQaFinding, type PcbQaRun } from '@/contracts/pcbqa';
import { newId } from './store';

type Item = PcbQaComparison['items'][number];

/**
 * Motivos de no comparabilidad. `rules_changed` y `rules_unknown` vienen del contrato;
 * los demás (SUPUESTO) nombran los otros casos que el contrato enumera sin código.
 */
export const NOT_COMPARABLE = {
  rulesChanged: 'rules_changed',
  rulesUnknown: 'rules_unknown',
  checkTypeChanged: 'check_type_changed',
  projectChanged: 'project_changed',
  baseNotCompleted: 'base_not_completed',
  headNotCompleted: 'head_not_completed',
} as const;

const completed = (r: PcbQaRun) => r.result === 'findings' || r.result === 'no_findings';
const samePos = (a: PcbQaFinding['location'], b: PcbQaFinding['location']) =>
  a === null || b === null ? a === b : Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;
const sameRefs = (a: string[], b: string[]) =>
  a.length > 0 && a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

export function notComparableReasons(base: PcbQaRun, head: PcbQaRun): string[] {
  const out: string[] = [];
  if (base.projectId !== head.projectId) out.push(NOT_COMPARABLE.projectChanged);
  if (base.checkType !== head.checkType) out.push(NOT_COMPARABLE.checkTypeChanged);
  if (!completed(base)) out.push(NOT_COMPARABLE.baseNotCompleted);
  if (!completed(head)) out.push(NOT_COMPARABLE.headNotCompleted);
  if (base.rulesHash !== head.rulesHash) out.push(NOT_COMPARABLE.rulesChanged);
  else if (base.rulesHash === null && base.engine.version !== head.engine.version) out.push(NOT_COMPARABLE.rulesUnknown);
  return out;
}

export function comparePcbQaRuns(base: PcbQaRun, head: PcbQaRun, now = new Date()): PcbQaComparison {
  const reasons = notComparableReasons(base, head);
  const comparable = reasons.length === 0;
  const items: Item[] = [];
  const item = (status: Item['status'], f: PcbQaFinding, baseId: string | null, headId: string | null): Item =>
    ({ status, fingerprint: f.fingerprint, ruleCode: f.ruleCode, baseFindingId: baseId, headFindingId: headId });

  if (!comparable) {
    for (const f of base.findings) items.push(item('not_comparable', f, f.findingId, null));
    for (const f of head.findings) items.push(item('not_comparable', f, null, f.findingId));
  } else {
    const used = new Set<string>();
    const free = () => head.findings.filter((h) => !used.has(h.findingId));
    const ignoredInHead = new Set(head.coverage.ignoredChecks.map((c) => c.key));
    const ignoredInBase = new Set(base.coverage.ignoredChecks.map((c) => c.key));

    // Primera pasada: misma huella. Se prefiere la de la misma posición.
    const pending: PcbQaFinding[] = [];
    for (const a of base.findings) {
      const same = free().filter((h) => h.fingerprint === a.fingerprint);
      const h = same.find((x) => samePos(x.location, a.location)) ?? same[0];
      if (!h) { pending.push(a); continue; }
      used.add(h.findingId);
      const status = h.excluded && !a.excluded ? 'excluded' : samePos(h.location, a.location) ? 'still_present' : 'moved';
      items.push(item(status, a, a.findingId, h.findingId));
    }
    // Segunda pasada: sin la huella, ¿quedó ignorado en B, o reapareció sobre las mismas referencias o redes?
    for (const a of pending) {
      if (ignoredInHead.has(a.ruleCode) && !ignoredInBase.has(a.ruleCode)) {
        items.push(item('excluded', a, a.findingId, null));
        continue;
      }
      const h = free().find((x) => x.ruleCode === a.ruleCode && sameRefs(x.references, a.references));
      if (h) {
        used.add(h.findingId);
        items.push(item('moved', a, a.findingId, h.findingId));
        continue;
      }
      items.push(item('resolved', a, a.findingId, null));
    }
    for (const h of free()) items.push(item('new', h, null, h.findingId));
  }

  return {
    contractVersion: PCBQA_CONTRACT_VERSION,
    comparisonId: newId(now),
    baseRunId: base.runId,
    headRunId: head.runId,
    comparable,
    notComparableReasons: reasons,
    engineVersionChanged: base.engine.version !== head.engine.version,
    items,
    isSampleData: base.isSampleData || head.isSampleData,
    createdAt: now.toISOString(),
  };
}

/** Escribe en los hallazgos de la corrida base el estado verificado por la comparación. */
export function withVerification(base: PcbQaRun, c: PcbQaComparison): PcbQaRun {
  if (c.baseRunId !== base.runId) throw new Error('La comparación no es de esta corrida base.');
  const byId = new Map(c.items.filter((i) => i.baseFindingId).map((i) => [i.baseFindingId!, i.status]));
  return {
    ...base,
    findings: base.findings.map((f) => {
      const s = byId.get(f.findingId);
      if (!s || s === 'new') return f;
      return { ...f, verification: { status: s, verifiedByRunId: c.headRunId } };
    }),
  };
}
