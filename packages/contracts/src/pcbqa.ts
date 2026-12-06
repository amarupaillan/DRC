/**
 * PCB QA data contract (RUN / HALLAZGO / comparison).
 *
 * The engine (kicad-cli) decides results; everything here records what the engine reported and
 * what was not checked. Field-by-field notes for humans live in `docs/pcbqa/CONTRACT.md`.
 *
 * Owner: Benjamín Caldera (PCBQA-C1). Change it through a PR that all four lanes see.
 */
import * as Schema from "effect/Schema";

export const PCBQA_CONTRACT_VERSION = "pcbqa.v1";

/** Base path of every PCB QA HTTP route. The dev web server already proxies `/api/*`. */
const PCBQA_API_BASE = "/api/pcbqa";

export const PCBQA_ROUTES = {
  /** GET: contract version and whether kicad-cli is available. */
  health: `${PCBQA_API_BASE}/health`,
  /** GET: sample data bundle. Always flagged `isSampleData: true`. */
  examples: `${PCBQA_API_BASE}/examples`,
  /** GET: list of stored runs. POST: upload a revision and run a check. */
  runs: `${PCBQA_API_BASE}/runs`,
  /** GET `?id=<runId>`: one stored run. */
  run: `${PCBQA_API_BASE}/run`,
  /** GET `?run=<runId>&name=<report name>`: a stored report file, byte for byte. */
  report: `${PCBQA_API_BASE}/report`,
  /** POST `{ baseRunId, headRunId }`: compare two runs of the same project. */
  comparisons: `${PCBQA_API_BASE}/comparisons`,
} as const;

/**
 * `projectId` and `revisionId` as the client sends them: they become folder and file names on
 * the server, so only letters, digits, `.`, `_` and `-`, starting with a letter or digit.
 */
export const PCBQA_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const PcbQaId = Schema.String.check(Schema.isPattern(PCBQA_ID_PATTERN));

/**
 * `POST /api/pcbqa/runs` is multipart/form-data with these field names. The server copies each
 * file to a fixed name in the run folder (`board.kicad_pcb`, `board.kicad_pro`,
 * `board.kicad_dru`), so the names the user chose never reach the command line.
 */
export const PCBQA_RUN_UPLOAD_FIELDS = {
  /** File, required: the `.kicad_pcb`. */
  board: "board",
  /** File, optional: the `.kicad_pro` that holds the board's rules and net classes. */
  project: "project",
  /** File, optional: the `.kicad_dru` custom rules. */
  rules: "rules",
  /** Text, required, `PCBQA_ID_PATTERN`. Runs compare only within one project. */
  projectId: "projectId",
  /** Text, required, `PCBQA_ID_PATTERN`, e.g. `A`, `B`. */
  revisionId: "revisionId",
  /** Text, optional, up to 120 characters. Defaults to `revisionId`. */
  revisionLabel: "revisionLabel",
} as const;

/** Larger uploads are refused with HTTP 413 before anything runs. */
export const PCBQA_RUN_UPLOAD_MAX_BYTES = {
  board: 25 * 1024 * 1024,
  project: 2 * 1024 * 1024,
  rules: 1024 * 1024,
} as const;

/** One engine, several checks. `pcb_drc` is P0; `sch_erc` is P1 (PCBQA-E3). */
export const PcbQaCheckType = Schema.Literals(["pcb_drc", "sch_erc"]);
export type PcbQaCheckType = typeof PcbQaCheckType.Type;

/**
 * `findings` is kicad-cli exit 5 with `--exit-code-violations`: a result, not an execution error.
 * `tool_error` and `not_executed` are never shown as passed. See `docs/pcbqa/CONTRACT.md`.
 */
export const PcbQaRunResult = Schema.Literals([
  "no_findings",
  "findings",
  "tool_error",
  "not_executed",
]);
export type PcbQaRunResult = typeof PcbQaRunResult.Type;

/** Severity as normalized from the engine. `engineSeverity` on the finding keeps the raw word. */
export const PcbQaSeverity = Schema.Literals(["error", "warning", "exclusion", "info", "unknown"]);
export type PcbQaSeverity = typeof PcbQaSeverity.Type;

export const PcbQaFileRef = Schema.Struct({
  /** File name relative to the run folder. Never an absolute path of the user's machine. */
  name: Schema.String,
  sha256: Schema.String,
  bytes: Schema.Int,
});
export type PcbQaFileRef = typeof PcbQaFileRef.Type;

export const PcbQaPoint = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  /** Taken from the report's `coordinate_units`. */
  units: Schema.String,
});
export type PcbQaPoint = typeof PcbQaPoint.Type;

/** One board object the engine attached to a finding, as reported. */
export const PcbQaFindingItem = Schema.Struct({
  description: Schema.String,
  uuid: Schema.NullOr(Schema.String),
  position: Schema.NullOr(PcbQaPoint),
});
export type PcbQaFindingItem = typeof PcbQaFindingItem.Type;

/** Where the finding sits in the engine's own report: `violations`, `unconnected_items`, ... */
export const PcbQaFindingSection = Schema.Literals([
  "violations",
  "unconnected_items",
  "schematic_parity",
  "erc",
]);
export type PcbQaFindingSection = typeof PcbQaFindingSection.Type;

export const PcbQaEvidence = Schema.Struct({
  /** Name of the stored original report (see `PcbQaRun.reports`). */
  reportName: Schema.String,
  /** JSON Pointer into that report, e.g. `/violations/0`. */
  jsonPointer: Schema.String,
  /** The original fragment, untouched. */
  raw: Schema.Unknown,
});
export type PcbQaEvidence = typeof PcbQaEvidence.Type;

/**
 * A reviewable change suggestion. It never edits the board by itself and never suggests relaxing
 * or excluding a rule (rubric: PCBQA-F1).
 */
export const PcbQaProposal = Schema.Struct({
  text: Schema.String,
  source: Schema.Literals(["ai", "human"]),
  status: Schema.Literals(["proposed", "accepted", "rejected"]),
  /** Always true: a person approves before anything is applied. */
  requiresHumanApproval: Schema.Literal(true),
});
export type PcbQaProposal = typeof PcbQaProposal.Type;

/**
 * State of a finding after a later revision was measured. Only `resolved` counts as fixed:
 * `moved` and `excluded` do not. Conditions for each are in `docs/pcbqa/CONTRACT.md`.
 */
export const PcbQaVerificationStatus = Schema.Literals([
  "pending",
  "resolved",
  "still_present",
  "moved",
  "excluded",
  "not_comparable",
]);
export type PcbQaVerificationStatus = typeof PcbQaVerificationStatus.Type;

export const PcbQaVerification = Schema.Struct({
  status: PcbQaVerificationStatus,
  /** The later run that produced this status, or null while pending. */
  verifiedByRunId: Schema.NullOr(Schema.String),
});
export type PcbQaVerification = typeof PcbQaVerification.Type;

/** HALLAZGO. */
export const PcbQaFinding = Schema.Struct({
  /** Unique inside its run, e.g. `violations/0`. */
  findingId: Schema.String,
  /**
   * Stable identity across revisions: rule code plus the objects involved, without coordinates.
   * Two runs match findings by this value. See `docs/pcbqa/CONTRACT.md` for the recipe.
   */
  fingerprint: Schema.String,
  section: PcbQaFindingSection,
  /** The engine's rule code (`type` in KiCad reports), e.g. `clearance`. */
  ruleCode: Schema.String,
  severity: PcbQaSeverity,
  /** The severity word exactly as the engine wrote it. */
  engineSeverity: Schema.String,
  /** The engine's own description. The AI explanation is separate and must cite this. */
  message: Schema.String,
  items: Schema.Array(PcbQaFindingItem),
  /** First position the engine gave, if any. */
  location: Schema.NullOr(PcbQaPoint),
  /** Reference designators or net names the report names, if any. Empty when none. */
  references: Schema.Array(Schema.String),
  /** True when the engine marks the finding as excluded. */
  excluded: Schema.Boolean,
  evidence: PcbQaEvidence,
  proposal: Schema.NullOr(PcbQaProposal),
  verification: PcbQaVerification,
});
export type PcbQaFinding = typeof PcbQaFinding.Type;

export const PcbQaToolErrorKind = Schema.Literals([
  "engine_not_found",
  "spawn_failed",
  "timeout",
  "unexpected_exit_code",
  "report_missing",
  "report_invalid",
  "input_invalid",
]);
export type PcbQaToolErrorKind = typeof PcbQaToolErrorKind.Type;

export const PcbQaToolError = Schema.Struct({
  kind: PcbQaToolErrorKind,
  message: Schema.String,
});
export type PcbQaToolError = typeof PcbQaToolError.Type;

export const PcbQaEngine = Schema.Struct({
  name: Schema.Literal("kicad-cli"),
  /** Output of `kicad-cli version`. Null only when the engine could not be found. */
  version: Schema.NullOr(Schema.String),
  /** The fixed argument vector that was executed, with file names relative to the run folder. */
  argv: Schema.Array(Schema.String),
  exitCode: Schema.NullOr(Schema.Int),
  timedOut: Schema.Boolean,
  durationMs: Schema.NullOr(Schema.Int),
});
export type PcbQaEngine = typeof PcbQaEngine.Type;

export const PcbQaInputs = Schema.Struct({
  /** `.kicad_pcb`. Null only for runs that never received one. */
  board: Schema.NullOr(PcbQaFileRef),
  /** `.kicad_pro`, kept next to the board when supplied. */
  project: Schema.NullOr(PcbQaFileRef),
  /** `.kicad_dru`, kept next to the board when supplied. */
  customRules: Schema.NullOr(PcbQaFileRef),
  /** `.kicad_sch` files, used by `sch_erc` only. */
  schematics: Schema.Array(PcbQaFileRef),
});
export type PcbQaInputs = typeof PcbQaInputs.Type;

export const PcbQaReportKind = Schema.Literals(["engine_json", "engine_stdout", "engine_stderr"]);
export type PcbQaReportKind = typeof PcbQaReportKind.Type;

export const PcbQaReport = Schema.Struct({
  kind: PcbQaReportKind,
  file: PcbQaFileRef,
});
export type PcbQaReport = typeof PcbQaReport.Type;

/** One entry of the report's `ignored_checks`: a rule the engine was set to skip. */
export const PcbQaIgnoredCheck = Schema.Struct({
  key: Schema.String,
  description: Schema.String,
});
export type PcbQaIgnoredCheck = typeof PcbQaIgnoredCheck.Type;

/** What this run really covered. Rule categories come from one engine, not separate engines. */
export const PcbQaCoverage = Schema.Struct({
  /** Rule codes that appear in this report. A code missing here was not necessarily checked. */
  ruleCodesReported: Schema.Array(Schema.String),
  /** The report's `ignored_checks`, as written. These rules were not checked. */
  ignoredChecks: Schema.Array(PcbQaIgnoredCheck),
  /** The report's `included_severities`. Findings of other severities are not in the report. */
  includedSeverities: Schema.Array(Schema.String),
  /** Plain statements of what this run does not establish. Shown in the UI as limits. */
  notChecked: Schema.Array(Schema.String),
});
export type PcbQaCoverage = typeof PcbQaCoverage.Type;

/** RUN: one check of one revision. */
export const PcbQaRun = Schema.Struct({
  contractVersion: Schema.Literal(PCBQA_CONTRACT_VERSION),
  runId: Schema.String,
  /** Groups the revisions of one design. */
  projectId: Schema.String,
  /** Identifies the revision inside the project, e.g. `A`, `B`. */
  revisionId: Schema.String,
  revisionLabel: Schema.String,
  checkType: PcbQaCheckType,
  result: PcbQaRunResult,
  engine: PcbQaEngine,
  inputs: PcbQaInputs,
  /** sha256 of the board file. Null when no board was received. */
  boardHash: Schema.NullOr(Schema.String),
  /**
   * sha256 over the rule sources: `.kicad_dru`, the rule settings of `.kicad_pro` and the
   * board's own `(setup …)`. Recipe in `docs/pcbqa/CONTRACT.md`. Null when neither `.kicad_pro`
   * nor `.kicad_dru` was supplied. Two runs are comparable only when these are equal.
   */
  rulesHash: Schema.NullOr(Schema.String),
  reports: Schema.Array(PcbQaReport),
  findings: Schema.Array(PcbQaFinding),
  coverage: PcbQaCoverage,
  /** Set when `result` is `tool_error`. */
  toolError: Schema.NullOr(PcbQaToolError),
  /** Set when `result` is `not_executed`. */
  notExecutedReason: Schema.NullOr(Schema.String),
  /** True for hand-written or seeded sample data. The UI must label it as such. */
  isSampleData: Schema.Boolean,
  startedAt: Schema.String,
  finishedAt: Schema.NullOr(Schema.String),
});
export type PcbQaRun = typeof PcbQaRun.Type;

export const PcbQaNotComparableReason = Schema.Literals([
  "rules_changed",
  "rules_unknown",
  "check_type_differs",
  "project_differs",
  "base_run_not_completed",
  "head_run_not_completed",
]);
export type PcbQaNotComparableReason = typeof PcbQaNotComparableReason.Type;

/** `new` is a finding that only the head run reports. */
export const PcbQaComparisonItemStatus = Schema.Literals([
  "resolved",
  "still_present",
  "moved",
  "excluded",
  "new",
  "not_comparable",
]);
export type PcbQaComparisonItemStatus = typeof PcbQaComparisonItemStatus.Type;

export const PcbQaComparisonItem = Schema.Struct({
  status: PcbQaComparisonItemStatus,
  fingerprint: Schema.String,
  ruleCode: Schema.String,
  baseFindingId: Schema.NullOr(Schema.String),
  headFindingId: Schema.NullOr(Schema.String),
});
export type PcbQaComparisonItem = typeof PcbQaComparisonItem.Type;

/** Comparison of revision A (`base`) against revision B (`head`) of the same project. */
export const PcbQaComparison = Schema.Struct({
  contractVersion: Schema.Literal(PCBQA_CONTRACT_VERSION),
  comparisonId: Schema.String,
  baseRunId: Schema.String,
  headRunId: Schema.String,
  /** False when any reason below applies. Items are then all `not_comparable`. */
  comparable: Schema.Boolean,
  notComparableReasons: Schema.Array(PcbQaNotComparableReason),
  /** True when the engine version differs. Reported, but does not block the comparison. */
  engineVersionChanged: Schema.Boolean,
  items: Schema.Array(PcbQaComparisonItem),
  isSampleData: Schema.Boolean,
  createdAt: Schema.String,
});
export type PcbQaComparison = typeof PcbQaComparison.Type;

export const PcbQaCompareRequest = Schema.Struct({
  baseRunId: Schema.String,
  headRunId: Schema.String,
});
export type PcbQaCompareRequest = typeof PcbQaCompareRequest.Type;

export const PcbQaHealth = Schema.Struct({
  contractVersion: Schema.Literal(PCBQA_CONTRACT_VERSION),
  engine: Schema.Struct({
    name: Schema.Literal("kicad-cli"),
    available: Schema.Boolean,
    version: Schema.NullOr(Schema.String),
  }),
});
export type PcbQaHealth = typeof PcbQaHealth.Type;

/** Body of `GET /api/pcbqa/examples`. */
export const PcbQaExamples = Schema.Struct({
  isSampleData: Schema.Literal(true),
  runs: Schema.Array(PcbQaRun),
  comparison: PcbQaComparison,
});
export type PcbQaExamples = typeof PcbQaExamples.Type;

/** Limits every DRC run carries, so no screen can imply more than the engine established. */
export const PCBQA_DRC_NOT_CHECKED: ReadonlyArray<string> = [
  "Functional electrical behavior was not validated.",
  "No simulation was run.",
  "No physical test or certification is implied.",
  "Schematic rules (ERC) were not run in this check.",
];
