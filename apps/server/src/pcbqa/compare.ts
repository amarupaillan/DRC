import {
  PCBQA_CONTRACT_VERSION,
  type PcbQaComparison,
  type PcbQaComparisonItem,
  type PcbQaFinding,
  type PcbQaNotComparableReason,
  type PcbQaRun,
  type PcbQaVerificationStatus,
} from "@t3tools/contracts/pcbqa";

const completed = (run: PcbQaRun): boolean =>
  run.result === "findings" || run.result === "no_findings";

function notComparableReasons(base: PcbQaRun, head: PcbQaRun): PcbQaNotComparableReason[] {
  const reasons: PcbQaNotComparableReason[] = [];
  if (base.projectId !== head.projectId) reasons.push("project_differs");
  if (base.checkType !== head.checkType) reasons.push("check_type_differs");
  if (!completed(base)) reasons.push("base_run_not_completed");
  if (!completed(head)) reasons.push("head_run_not_completed");
  if (base.rulesHash !== head.rulesHash) {
    reasons.push("rules_changed");
  } else if (base.rulesHash === null && base.engine.version !== head.engine.version) {
    // No rule files on either side means engine defaults, which are only known to match within
    // one engine version.
    reasons.push("rules_unknown");
  }
  return reasons;
}

// Positions are compared at 1e-6 of the report's unit, far below anything the engine prints.
const placeKey = (finding: PcbQaFinding): string =>
  finding.items
    .map((entry) =>
      entry.position ? `${entry.position.x.toFixed(6)},${entry.position.y.toFixed(6)}` : "none",
    )
    .toSorted()
    .join("|");

const samePlace = (a: PcbQaFinding, b: PcbQaFinding): boolean => placeKey(a) === placeKey(b);

const sharesReference = (a: PcbQaFinding, b: PcbQaFinding): boolean =>
  a.references.some((reference) => b.references.includes(reference));

const item = (
  status: PcbQaComparisonItem["status"],
  base: PcbQaFinding | null,
  head: PcbQaFinding | null,
): PcbQaComparisonItem => ({
  status,
  fingerprint: (base ?? head)?.fingerprint ?? "",
  ruleCode: (base ?? head)?.ruleCode ?? "",
  baseFindingId: base?.findingId ?? null,
  headFindingId: head?.findingId ?? null,
});

/** Takes the first unused finding that matches, so repeated fingerprints pair one to one. */
function take(
  pool: PcbQaFinding[],
  matches: (finding: PcbQaFinding) => boolean,
): PcbQaFinding | null {
  const index = pool.findIndex(matches);
  return index === -1 ? null : (pool.splice(index, 1)[0] ?? null);
}

function compareFindings(base: PcbQaRun, head: PcbQaRun): PcbQaComparisonItem[] {
  const headActive = head.findings.filter((finding) => !finding.excluded);
  const headExcluded = head.findings.filter((finding) => finding.excluded);
  const items: PcbQaComparisonItem[] = [];

  // Each pass sees only what the stricter passes left, so an exact match is never spent on a
  // looser one. Order: same place, same objects, now excluded, same rule on the same nets.
  const pass = (
    pending: ReadonlyArray<PcbQaFinding>,
    pool: PcbQaFinding[],
    status: PcbQaComparisonItem["status"],
    matches: (finding: PcbQaFinding, other: PcbQaFinding) => boolean,
  ): PcbQaFinding[] =>
    pending.filter((finding) => {
      const match = take(pool, (other) => matches(finding, other));
      if (match) items.push(item(status, finding, match));
      return match === null;
    });

  const sameObjects = (a: PcbQaFinding, b: PcbQaFinding) => a.fingerprint === b.fingerprint;
  let pending = base.findings.filter((finding) => !finding.excluded);
  pending = pass(
    pending,
    headActive,
    "still_present",
    (a, b) => sameObjects(a, b) && samePlace(a, b),
  );
  pending = pass(pending, headActive, "moved", sameObjects);
  pending = pass(pending, headExcluded, "excluded", sameObjects);
  // A redrawn object gets a new uuid: same rule on the same nets or parts is the finding moving,
  // not a fix plus an unrelated new finding.
  pending = pass(
    pending,
    headActive,
    "moved",
    (a, b) => a.ruleCode === b.ruleCode && sharesReference(a, b),
  );

  for (const finding of pending) items.push(item("resolved", finding, null));
  for (const finding of headActive) items.push(item("new", null, finding));
  return items;
}

/** Compares revision A (`base`) with revision B (`head`) under `docs/pcbqa/CONTRACT.md`. */
export function comparePcbQaRuns(
  base: PcbQaRun,
  head: PcbQaRun,
  meta: { readonly comparisonId: string; readonly createdAt: string },
): PcbQaComparison {
  const reasons = notComparableReasons(base, head);
  const comparable = reasons.length === 0;
  return {
    contractVersion: PCBQA_CONTRACT_VERSION,
    comparisonId: meta.comparisonId,
    baseRunId: base.runId,
    headRunId: head.runId,
    comparable,
    notComparableReasons: reasons,
    engineVersionChanged: base.engine.version !== head.engine.version,
    items: comparable
      ? compareFindings(base, head)
      : [
          ...base.findings.map((finding) => item("not_comparable", finding, null)),
          ...head.findings.map((finding) => item("not_comparable", null, finding)),
        ],
    isSampleData: base.isSampleData || head.isSampleData,
    createdAt: meta.createdAt,
  };
}

/** The base run with each finding's `verification` set from a comparison against a later run. */
export function withVerification(base: PcbQaRun, comparison: PcbQaComparison): PcbQaRun {
  const statusByFinding = new Map<string, PcbQaVerificationStatus>();
  for (const entry of comparison.items) {
    if (entry.baseFindingId !== null && entry.status !== "new") {
      statusByFinding.set(entry.baseFindingId, entry.status);
    }
  }
  return {
    ...base,
    findings: base.findings.map((finding) => {
      const status = statusByFinding.get(finding.findingId);
      return status
        ? { ...finding, verification: { status, verifiedByRunId: comparison.headRunId } }
        : finding;
    }),
  };
}
