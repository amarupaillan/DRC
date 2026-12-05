/**
 * Sample data for the PCB QA contract. Hand-written, NOT produced by kicad-cli: every object has
 * `isSampleData: true` and engine version `SAMPLE`. `pcbqa/examples/*.json` are written from here.
 */
import {
  PCBQA_CONTRACT_VERSION,
  PCBQA_DRC_NOT_CHECKED,
  type PcbQaComparison,
  type PcbQaExamples,
  type PcbQaRun,
} from "./pcbqa.ts";

const SAMPLE_PROJECT_ID = "sample-project";
const SAMPLE_RULES_HASH = "sample-rules-hash-0001";
const DRC_ARGV = [
  "pcb",
  "drc",
  "--format",
  "json",
  "--exit-code-violations",
  "-o",
  "drc.json",
  "placa.kicad_pcb",
];

const SAMPLE_IGNORED_CHECKS = [
  { key: "missing_courtyard", description: "Footprint has no courtyard defined" },
];

const sampleClearanceViolation = {
  type: "clearance",
  severity: "error",
  description: "Clearance violation (netclass 'Default' clearance 0.2000 mm; actual 0.1200 mm)",
  items: [
    {
      description: "Track [SIG_A] on F.Cu, length 8.0000 mm",
      pos: { x: 112.5, y: 64.2 },
      uuid: "00000000-0000-4000-8000-00000000a001",
    },
    {
      description: "Track [SIG_B] on F.Cu, length 8.0000 mm",
      pos: { x: 112.5, y: 64.08 },
      uuid: "00000000-0000-4000-8000-00000000a002",
    },
  ],
};

export const pcbQaExampleRunA: PcbQaRun = {
  contractVersion: PCBQA_CONTRACT_VERSION,
  runId: "sample-run-a",
  projectId: SAMPLE_PROJECT_ID,
  revisionId: "A",
  revisionLabel: "Revisión A (ejemplo)",
  checkType: "pcb_drc",
  result: "findings",
  engine: {
    name: "kicad-cli",
    version: "SAMPLE",
    argv: DRC_ARGV,
    exitCode: 5,
    timedOut: false,
    durationMs: 1200,
  },
  inputs: {
    board: { name: "placa.kicad_pcb", sha256: "sample-board-hash-a", bytes: 20480 },
    project: { name: "placa.kicad_pro", sha256: "sample-project-hash", bytes: 4096 },
    customRules: null,
    schematics: [],
  },
  boardHash: "sample-board-hash-a",
  rulesHash: SAMPLE_RULES_HASH,
  reports: [
    { kind: "engine_json", file: { name: "drc.json", sha256: "sample-report-hash-a", bytes: 900 } },
  ],
  findings: [
    {
      findingId: "violations/0",
      fingerprint: "sample-fp-clearance-sig_a-sig_b",
      section: "violations",
      ruleCode: "clearance",
      severity: "error",
      engineSeverity: "error",
      message: sampleClearanceViolation.description,
      items: sampleClearanceViolation.items.map((item) => ({
        description: item.description,
        uuid: item.uuid,
        position: { x: item.pos.x, y: item.pos.y, units: "mm" },
      })),
      location: { x: 112.5, y: 64.2, units: "mm" },
      references: ["SIG_A", "SIG_B"],
      excluded: false,
      evidence: {
        reportName: "drc.json",
        jsonPointer: "/violations/0",
        raw: sampleClearanceViolation,
      },
      proposal: {
        text: "Separar las pistas SIG_A y SIG_B hasta cumplir la separación de 0,2 mm que exige la clase de red, sin cambiar la regla.",
        source: "ai",
        status: "proposed",
        requiresHumanApproval: true,
      },
      verification: { status: "resolved", verifiedByRunId: "sample-run-b" },
    },
  ],
  coverage: {
    ruleCodesReported: ["clearance"],
    ignoredChecks: SAMPLE_IGNORED_CHECKS,
    includedSeverities: ["error", "warning"],
    notChecked: [...PCBQA_DRC_NOT_CHECKED],
  },
  toolError: null,
  notExecutedReason: null,
  isSampleData: true,
  startedAt: "2026-12-05T23:40:00.000Z",
  finishedAt: "2026-12-05T23:40:01.200Z",
};

export const pcbQaExampleRunB: PcbQaRun = {
  ...pcbQaExampleRunA,
  runId: "sample-run-b",
  revisionId: "B",
  revisionLabel: "Revisión B (ejemplo)",
  result: "no_findings",
  engine: { ...pcbQaExampleRunA.engine, exitCode: 0, durationMs: 1100 },
  inputs: {
    ...pcbQaExampleRunA.inputs,
    board: { name: "placa.kicad_pcb", sha256: "sample-board-hash-b", bytes: 20512 },
  },
  boardHash: "sample-board-hash-b",
  reports: [
    { kind: "engine_json", file: { name: "drc.json", sha256: "sample-report-hash-b", bytes: 320 } },
  ],
  findings: [],
  coverage: {
    ruleCodesReported: [],
    ignoredChecks: SAMPLE_IGNORED_CHECKS,
    includedSeverities: ["error", "warning"],
    notChecked: [...PCBQA_DRC_NOT_CHECKED],
  },
  startedAt: "2026-12-05T23:50:00.000Z",
  finishedAt: "2026-12-05T23:50:01.100Z",
};

/** A timeout. It is a tool error and must never render as passed. */
export const pcbQaExampleRunToolError: PcbQaRun = {
  ...pcbQaExampleRunA,
  runId: "sample-run-tool-error",
  revisionId: "A-timeout",
  revisionLabel: "Revisión con error de herramienta (ejemplo)",
  result: "tool_error",
  engine: { ...pcbQaExampleRunA.engine, exitCode: null, timedOut: true, durationMs: 60000 },
  reports: [],
  findings: [],
  coverage: {
    ruleCodesReported: [],
    ignoredChecks: [],
    includedSeverities: [],
    notChecked: [...PCBQA_DRC_NOT_CHECKED],
  },
  toolError: { kind: "timeout", message: "kicad-cli no terminó dentro del límite de 60 s." },
  finishedAt: "2026-12-05T23:41:00.000Z",
};

/** ERC without a schematic: recorded as not executed, not as passed. */
export const pcbQaExampleRunNotExecuted: PcbQaRun = {
  ...pcbQaExampleRunA,
  runId: "sample-run-erc-not-executed",
  checkType: "sch_erc",
  result: "not_executed",
  engine: {
    name: "kicad-cli",
    version: "SAMPLE",
    argv: [],
    exitCode: null,
    timedOut: false,
    durationMs: null,
  },
  reports: [],
  findings: [],
  coverage: {
    ruleCodesReported: [],
    ignoredChecks: [],
    includedSeverities: [],
    notChecked: ["Schematic rules (ERC) were not run: no schematic was supplied."],
  },
  notExecutedReason: "No se adjuntó el esquema (.kicad_sch) ni sus hojas.",
  finishedAt: null,
};

export const pcbQaExampleComparison: PcbQaComparison = {
  contractVersion: PCBQA_CONTRACT_VERSION,
  comparisonId: "sample-comparison-a-b",
  baseRunId: pcbQaExampleRunA.runId,
  headRunId: pcbQaExampleRunB.runId,
  comparable: true,
  notComparableReasons: [],
  engineVersionChanged: false,
  items: [
    {
      status: "resolved",
      fingerprint: "sample-fp-clearance-sig_a-sig_b",
      ruleCode: "clearance",
      baseFindingId: "violations/0",
      headFindingId: null,
    },
  ],
  isSampleData: true,
  createdAt: "2026-12-05T23:50:02.000Z",
};

export const pcbQaExamples: PcbQaExamples = {
  isSampleData: true,
  runs: [pcbQaExampleRunA, pcbQaExampleRunB, pcbQaExampleRunToolError, pcbQaExampleRunNotExecuted],
  comparison: pcbQaExampleComparison,
};
