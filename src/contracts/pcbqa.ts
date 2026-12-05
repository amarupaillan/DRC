/**
 * Contrato `pcbqa.v1`, reescrito a partir de docs/pcbqa/CONTRACT.md y de los ejemplos de pcbqa/examples/.
 * La definición original (`packages/contracts/src/pcbqa.ts` del repo `hardby`) no está en este repo:
 * lo marcado como SUPUESTO se dedujo de los documentos y hay que conciliarlo cuando se tenga el original.
 * Solo la sesión base edita este archivo.
 */
import { z } from 'zod';

export const PCBQA_CONTRACT_VERSION = 'pcbqa.v1' as const;
export const PCBQA_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const PCBQA_REVISION_LABEL_MAX = 120;

export const PCBQA_UPLOAD_LIMITS = {
  board: 25 * 1024 * 1024,
  project: 2 * 1024 * 1024,
  rules: 1 * 1024 * 1024,
} as const;

export const PCBQA_RUN_UPLOAD_FIELDS = {
  board: 'board',
  project: 'project',
  rules: 'rules',
  projectId: 'projectId',
  revisionId: 'revisionId',
  revisionLabel: 'revisionLabel',
} as const;

/** Nombres fijos dentro de la carpeta de la corrida (RU-5). El nombre del usuario nunca llega al motor. */
export const PCBQA_RUN_FILES = {
  board: 'board.kicad_pcb',
  project: 'board.kicad_pro',
  rules: 'board.kicad_dru',
  drcReport: 'drc.json',
} as const;

/** Vector fijo del DRC (CONTRACT.md, «Comando del motor»). Se ejecuta sin shell desde la carpeta de la corrida. */
export const PCBQA_DRC_ARGV = [
  'pcb', 'drc', '--format', 'json', '--units', 'mm',
  '--severity-error', '--severity-warning', '--severity-exclusions',
  '--exit-code-violations', '--output', PCBQA_RUN_FILES.drcReport, PCBQA_RUN_FILES.board,
] as const;

export const PCBQA_ROUTES = {
  examples: '/api/pcbqa/examples',
  health: '/api/pcbqa/health',
  runs: '/api/pcbqa/runs',
  run: '/api/pcbqa/run',
  report: '/api/pcbqa/report',
  comparisons: '/api/pcbqa/comparisons',
} as const;

/** Lo que un DRC nunca establece (RU-26). La interfaz lo muestra en cada corrida. */
export const PCBQA_DRC_NOT_CHECKED = [
  'Functional electrical behavior was not validated.',
  'No simulation was run.',
  'No physical test or certification is implied.',
  'Schematic rules (ERC) were not run in this check.',
] as const;

export const PcbQaCheckType = z.enum(['pcb_drc', 'sch_erc']);
export const PcbQaResult = z.enum(['no_findings', 'findings', 'tool_error', 'not_executed']);
export const PcbQaSection = z.enum(['violations', 'unconnected_items', 'schematic_parity', 'erc']);
/** SUPUESTO: el vector solo incluye errores y advertencias; lo excluido conserva su severidad y lleva `excluded`. */
export const PcbQaSeverity = z.enum(['error', 'warning']);
export const PcbQaVerificationStatus = z.enum([
  'pending', 'resolved', 'still_present', 'moved', 'excluded', 'not_comparable',
]);
export const PcbQaComparisonStatus = z.enum([
  'still_present', 'moved', 'excluded', 'resolved', 'new', 'not_comparable',
]);
/** SUPUESTO: `engine_not_found` y `engine_failed_to_start` no tienen nombre fijado en los documentos. */
export const PcbQaToolErrorKind = z.enum([
  'engine_not_found', 'engine_failed_to_start', 'timeout', 'unexpected_exit_code',
  'report_missing', 'report_invalid', 'input_invalid',
]);

export const PcbQaPosition = z.object({ x: z.number(), y: z.number(), units: z.literal('mm') });
export const PcbQaFile = z.object({ name: z.string(), sha256: z.string(), bytes: z.number().int().nonnegative() });

export const PcbQaFindingItem = z.object({
  description: z.string(),
  uuid: z.string().nullable(),
  position: PcbQaPosition.nullable(),
});

export const PcbQaProposal = z.object({
  text: z.string(),
  source: z.string(),
  status: z.string(),
  /** RU-22: siempre `true`. Ninguna propuesta se aplica sin aprobación humana. */
  requiresHumanApproval: z.literal(true),
});

export const PcbQaFinding = z.object({
  findingId: z.string(),
  fingerprint: z.string(),
  section: PcbQaSection,
  ruleCode: z.string(),
  severity: PcbQaSeverity,
  engineSeverity: z.string(),
  message: z.string(),
  items: z.array(PcbQaFindingItem),
  location: PcbQaPosition.nullable(),
  references: z.array(z.string()),
  excluded: z.boolean(),
  evidence: z.object({ reportName: z.string(), jsonPointer: z.string(), raw: z.unknown() }),
  proposal: PcbQaProposal.nullable(),
  verification: z.object({ status: PcbQaVerificationStatus, verifiedByRunId: z.string().nullable() }),
});

export const PcbQaRun = z.object({
  contractVersion: z.literal(PCBQA_CONTRACT_VERSION),
  runId: z.string(),
  projectId: z.string(),
  revisionId: z.string(),
  revisionLabel: z.string(),
  checkType: PcbQaCheckType,
  result: PcbQaResult,
  engine: z.object({
    name: z.literal('kicad-cli'),
    version: z.string(),
    argv: z.array(z.string()),
    exitCode: z.number().int().nullable(),
    timedOut: z.boolean(),
    durationMs: z.number().nullable(),
  }),
  inputs: z.object({
    board: PcbQaFile,
    project: PcbQaFile.nullable(),
    customRules: PcbQaFile.nullable(),
    schematics: z.array(PcbQaFile),
  }),
  boardHash: z.string(),
  rulesHash: z.string().nullable(),
  reports: z.array(z.object({ kind: z.string(), file: PcbQaFile })),
  findings: z.array(PcbQaFinding),
  coverage: z.object({
    ruleCodesReported: z.array(z.string()),
    ignoredChecks: z.array(z.object({ key: z.string(), description: z.string() })),
    includedSeverities: z.array(z.string()),
    notChecked: z.array(z.string()),
  }),
  toolError: z.object({ kind: PcbQaToolErrorKind, message: z.string() }).nullable(),
  notExecutedReason: z.string().nullable(),
  isSampleData: z.boolean(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});

export const PcbQaComparison = z.object({
  contractVersion: z.literal(PCBQA_CONTRACT_VERSION),
  comparisonId: z.string(),
  baseRunId: z.string(),
  headRunId: z.string(),
  comparable: z.boolean(),
  notComparableReasons: z.array(z.string()),
  engineVersionChanged: z.boolean(),
  items: z.array(z.object({
    status: PcbQaComparisonStatus,
    fingerprint: z.string(),
    ruleCode: z.string(),
    baseFindingId: z.string().nullable(),
    headFindingId: z.string().nullable(),
  })),
  isSampleData: z.boolean(),
  createdAt: z.string(),
});

/** SUPUESTO: los documentos solo dicen «versión del contrato y si `kicad-cli` existe». */
export const PcbQaHealth = z.object({
  contractVersion: z.literal(PCBQA_CONTRACT_VERSION),
  kicadCli: z.object({
    available: z.boolean(),
    version: z.string().nullable(),
    error: z.string().nullable(),
  }),
});

export const PcbQaExamples = z.object({
  isSampleData: z.literal(true),
  runs: z.array(PcbQaRun),
  comparisons: z.array(PcbQaComparison),
});

export type PcbQaRun = z.infer<typeof PcbQaRun>;
export type PcbQaFinding = z.infer<typeof PcbQaFinding>;
export type PcbQaComparison = z.infer<typeof PcbQaComparison>;
export type PcbQaHealth = z.infer<typeof PcbQaHealth>;
export type PcbQaExamples = z.infer<typeof PcbQaExamples>;
export type PcbQaResult = z.infer<typeof PcbQaResult>;
