// @effect-diagnostics nodeBuiltinImport:off - Reads the stored probe reports synchronously at test load.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import {
  PCBQA_CONTRACT_VERSION,
  PCBQA_DRC_NOT_CHECKED,
  PcbQaComparison,
  type PcbQaFinding,
  type PcbQaRun,
} from "@t3tools/contracts/pcbqa";
import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { comparePcbQaRuns, withVerification } from "./compare.ts";
import { pcbQaFindingFingerprint } from "./compareFingerprint.ts";

const PROBE_DIR = NodePath.join(
  import.meta.dirname,
  "../../../../pcbqa/examples/kicad-10.0.8-sonda",
);
const META = { comparisonId: "cmp-1", createdAt: "2026-12-06T00:00:00.000Z" };

interface ReportItem {
  readonly description: string;
  readonly pos?: { readonly x: number; readonly y: number };
  readonly uuid?: string;
}
interface ReportViolation {
  readonly type: string;
  readonly severity: string;
  readonly description: string;
  readonly excluded?: boolean;
  readonly items: ReadonlyArray<ReportItem>;
}

// Test-only stand-in for the PCBQA-E2 normalizer: just enough to feed real reports to compare.
function findingFrom(violation: ReportViolation, index: number): PcbQaFinding {
  const items = violation.items.map((entry) => ({
    description: entry.description,
    uuid: entry.uuid ?? null,
    position: entry.pos ? { x: entry.pos.x, y: entry.pos.y, units: "mm" } : null,
  }));
  return {
    findingId: `violations/${index}`,
    fingerprint: pcbQaFindingFingerprint({ ruleCode: violation.type, items }),
    section: "violations",
    ruleCode: violation.type,
    severity: violation.severity === "error" ? "error" : "warning",
    engineSeverity: violation.severity,
    message: violation.description,
    items,
    location: items[0]?.position ?? null,
    references: [...violation.description.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1] ?? ""),
    excluded: violation.excluded ?? false,
    evidence: { reportName: "drc.json", jsonPointer: `/violations/${index}`, raw: violation },
    proposal: null,
    verification: { status: "pending", verifiedByRunId: null },
  };
}

function runFrom(
  revisionId: string,
  violations: ReadonlyArray<ReportViolation>,
  overrides: Partial<PcbQaRun> = {},
): PcbQaRun {
  const findings = violations.map(findingFrom);
  return {
    contractVersion: PCBQA_CONTRACT_VERSION,
    runId: `run-${revisionId}`,
    projectId: "probe",
    revisionId,
    revisionLabel: revisionId,
    checkType: "pcb_drc",
    result: findings.length > 0 ? "findings" : "no_findings",
    engine: {
      name: "kicad-cli",
      version: "10.0.8",
      argv: [],
      exitCode: findings.length > 0 ? 5 : 0,
      timedOut: false,
      durationMs: 1,
    },
    inputs: { board: null, project: null, customRules: null, schematics: [] },
    boardHash: `board-${revisionId}`,
    rulesHash: null,
    reports: [],
    findings,
    coverage: {
      ruleCodesReported: [...new Set(findings.map((finding) => finding.ruleCode))],
      ignoredChecks: [],
      includedSeverities: ["error", "warning"],
      notChecked: [...PCBQA_DRC_NOT_CHECKED],
    },
    toolError: null,
    notExecutedReason: null,
    isSampleData: false,
    startedAt: META.createdAt,
    finishedAt: META.createdAt,
    ...overrides,
  };
}

const readProbe = (revision: "A" | "B"): ReadonlyArray<ReportViolation> =>
  (
    JSON.parse(NodeFS.readFileSync(NodePath.join(PROBE_DIR, revision, "drc.json"), "utf8")) as {
      readonly violations: ReadonlyArray<ReportViolation>;
    }
  ).violations;

const clearance = (uuids: readonly [string, string], y: number, nets = ["N1", "N2"]) => ({
  type: "clearance",
  severity: "error",
  description: `Clearance violation between [${nets[0]}] and [${nets[1]}]`,
  items: uuids.map((uuid) => ({ description: "Track", pos: { x: 10, y }, uuid })),
});

const statuses = (comparison: PcbQaComparison) =>
  comparison.items.map((entry) => `${entry.ruleCode}:${entry.status}`).toSorted();

describe("comparePcbQaRuns on the real kicad-cli 10.0.8 probe", () => {
  const base = runFrom("A", readProbe("A"));
  const head = runFrom("B", readProbe("B"));
  const comparison = comparePcbQaRuns(base, head, META);

  it("reads the probe as the engine wrote it", () => {
    expect(base.findings.map((finding) => finding.ruleCode)).toEqual([
      "clearance",
      "track_dangling",
      "track_dangling",
    ]);
    expect(head.findings.map((finding) => finding.ruleCode)).toEqual([
      "track_dangling",
      "track_dangling",
    ]);
  });

  it("resolves the clearance, keeps the untouched warning and flags the moved one", () => {
    expect(comparison.comparable).toBe(true);
    expect(statuses(comparison)).toEqual([
      "clearance:resolved",
      "track_dangling:moved",
      "track_dangling:still_present",
    ]);
  });

  it("produces a comparison the contract accepts over JSON", () => {
    const decode = Schema.decodeUnknownSync(PcbQaComparison);
    expect(decode(JSON.parse(JSON.stringify(comparison))).items).toHaveLength(3);
  });

  it("writes the verified state back onto the base findings", () => {
    const verified = withVerification(base, comparison);
    expect(verified.findings.map((finding) => finding.verification)).toEqual([
      { status: "resolved", verifiedByRunId: "run-B" },
      { status: "still_present", verifiedByRunId: "run-B" },
      { status: "moved", verifiedByRunId: "run-B" },
    ]);
  });
});

describe("comparePcbQaRuns rules", () => {
  const base = runFrom("A", [clearance(["u1", "u2"], 5)]);

  it("does not call an excluded finding resolved", () => {
    const head = runFrom("B", [{ ...clearance(["u1", "u2"], 5), excluded: true }]);
    expect(statuses(comparePcbQaRuns(base, head, META))).toEqual(["clearance:excluded"]);
  });

  it("treats a redrawn object on the same nets as moved, not resolved plus new", () => {
    const head = runFrom("B", [clearance(["u9", "u2"], 7)]);
    expect(statuses(comparePcbQaRuns(base, head, META))).toEqual(["clearance:moved"]);
  });

  it("reports a finding on other nets as new next to the resolved one", () => {
    const head = runFrom("B", [clearance(["u7", "u8"], 9, ["N3", "N4"])]);
    expect(statuses(comparePcbQaRuns(base, head, META))).toEqual([
      "clearance:new",
      "clearance:resolved",
    ]);
  });

  it("pairs repeated fingerprints one to one", () => {
    const twice = runFrom("A", [clearance(["u1", "u2"], 5), clearance(["u1", "u2"], 6)]);
    const once = runFrom("B", [clearance(["u1", "u2"], 6)]);
    expect(statuses(comparePcbQaRuns(twice, once, META))).toEqual([
      "clearance:resolved",
      "clearance:still_present",
    ]);
  });

  it("refuses to compare when the rules changed", () => {
    const head = runFrom("B", [], { rulesHash: "other-rules" });
    const comparison = comparePcbQaRuns({ ...base, rulesHash: "rules" }, head, META);
    expect(comparison.comparable).toBe(false);
    expect(comparison.notComparableReasons).toEqual(["rules_changed"]);
    expect(statuses(comparison)).toEqual(["clearance:not_comparable"]);
  });

  it("refuses to compare default rules across engine versions", () => {
    const head = runFrom("B", [], { engine: { ...base.engine, version: "9.0.0", exitCode: 0 } });
    const comparison = comparePcbQaRuns(base, head, META);
    expect(comparison.notComparableReasons).toEqual(["rules_unknown"]);
    expect(comparison.engineVersionChanged).toBe(true);
  });

  it("never resolves against a run that failed or did not execute", () => {
    for (const result of ["tool_error", "not_executed"] as const) {
      const comparison = comparePcbQaRuns(base, runFrom("B", [], { result }), META);
      expect(comparison.notComparableReasons).toEqual(["head_run_not_completed"]);
      expect(statuses(comparison)).toEqual(["clearance:not_comparable"]);
    }
  });

  it("refuses to compare different projects or checks", () => {
    const head = runFrom("B", [], { projectId: "other", checkType: "sch_erc" });
    expect(comparePcbQaRuns(base, head, META).notComparableReasons).toEqual([
      "project_differs",
      "check_type_differs",
    ]);
  });
});

describe("pcbQaFindingFingerprint", () => {
  it("ignores item order, positions and the localized description when uuids exist", () => {
    const a = pcbQaFindingFingerprint({
      ruleCode: "clearance",
      items: [
        { uuid: "u1", description: "Pista [SIG_A]" },
        { uuid: "u2", description: "Pista [SIG_B]" },
      ],
    });
    const b = pcbQaFindingFingerprint({
      ruleCode: "clearance",
      items: [
        { uuid: "u2", description: "Track [SIG_B]" },
        { uuid: "u1", description: "Track [SIG_A]" },
      ],
    });
    expect(a).toBe(b);
  });

  it("separates rules and falls back to the description without its numbers", () => {
    const item = (description: string) => ({ uuid: null, description });
    const width = pcbQaFindingFingerprint({
      ruleCode: "track_width",
      items: [item("Track 0.1 mm")],
    });
    expect(width).toBe(
      pcbQaFindingFingerprint({ ruleCode: "track_width", items: [item("Track 0.25 mm")] }),
    );
    expect(width).not.toBe(
      pcbQaFindingFingerprint({ ruleCode: "clearance", items: [item("Track 0.1 mm")] }),
    );
  });
});
