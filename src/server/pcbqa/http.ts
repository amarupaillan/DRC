/**
 * Handlers HTTP de `PCBQA_ROUTES`. Las rutas de `src/app/api/pcbqa/` solo los reexportan, así se prueban sin Next.
 * Pendiente (pedido a Base): el sistema del equipo exige sesión en cada ruta; esta base todavía no tiene sesiones.
 */
import {
  PCBQA_ID_PATTERN, PCBQA_REVISION_LABEL_MAX, PCBQA_RUN_UPLOAD_FIELDS as F, PCBQA_UPLOAD_LIMITS,
} from '@/contracts/pcbqa';
import { comparePcbQaRuns, withVerification } from './compare';
import { runDrc, type RunnerOptions } from './runner';
import { defaultComparisonsDir, defaultRunsDir, getRun, isSafeId, listRuns, readRunReport, saveComparison, saveRun } from './store';

export interface HttpOptions {
  runsDir?: string;
  comparisonsDir?: string;
  runner?: Omit<RunnerOptions, 'runsDir'>;
}

/** Margen para los campos de texto y los separadores del multipart, por encima de la suma de los límites. */
const MULTIPART_OVERHEAD = 64 * 1024;
const MAX_BODY = PCBQA_UPLOAD_LIMITS.board + PCBQA_UPLOAD_LIMITS.project + PCBQA_UPLOAD_LIMITS.rules + MULTIPART_OVERHEAD;
const MAX_JSON_BODY = 4096;

const err = (status: number, error: string) => Response.json({ error }, { status });

const FILES = [
  { field: F.board, ext: '.kicad_pcb', limit: PCBQA_UPLOAD_LIMITS.board, required: true },
  { field: F.project, ext: '.kicad_pro', limit: PCBQA_UPLOAD_LIMITS.project, required: false },
  { field: F.rules, ext: '.kicad_dru', limit: PCBQA_UPLOAD_LIMITS.rules, required: false },
] as const;

/** `POST /api/pcbqa/runs`: `400` y `413` no ejecutan nada; `201` con el `PcbQaRun`, también si es `tool_error`. */
export async function postRun(req: Request, opts: HttpOptions = {}): Promise<Response> {
  const len = Number(req.headers.get('content-length') ?? NaN);
  if (Number.isFinite(len) && len > MAX_BODY) return err(413, `La subida pesa ${len} bytes; el máximo es ${MAX_BODY}.`);
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('multipart/form-data')) {
    return err(400, 'La subida debe ser multipart/form-data.');
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err(400, 'No se pudo leer el formulario multipart.');
  }

  const text = (name: string) => {
    const v = form.get(name);
    return typeof v === 'string' ? v.trim() : null;
  };
  const projectId = text(F.projectId);
  const revisionId = text(F.revisionId);
  const revisionLabel = text(F.revisionLabel);
  if (!projectId || !PCBQA_ID_PATTERN.test(projectId)) return err(400, `«${F.projectId}» falta o no cumple el patrón ${PCBQA_ID_PATTERN}.`);
  if (!revisionId || !PCBQA_ID_PATTERN.test(revisionId)) return err(400, `«${F.revisionId}» falta o no cumple el patrón ${PCBQA_ID_PATTERN}.`);
  if (revisionLabel && revisionLabel.length > PCBQA_REVISION_LABEL_MAX) return err(400, `«${F.revisionLabel}» supera ${PCBQA_REVISION_LABEL_MAX} caracteres.`);

  const files: Record<string, File | null> = {};
  for (const f of FILES) {
    const v = form.get(f.field);
    if (v === null || (typeof v !== 'string' && v.size === 0 && !v.name)) {
      if (f.required) return err(400, `Falta el archivo «${f.field}» (${f.ext}).`);
      files[f.field] = null;
      continue;
    }
    if (typeof v === 'string') return err(400, `«${f.field}» debe ser un archivo, no texto.`);
    if (!v.name.toLowerCase().endsWith(f.ext)) return err(400, `«${f.field}» debe ser un archivo ${f.ext}.`);
    if (v.size > f.limit) return err(413, `«${f.field}» pesa ${v.size} bytes; el máximo es ${f.limit}.`);
    files[f.field] = v;
  }

  const bytes = async (f: File | null) => (f ? new Uint8Array(await f.arrayBuffer()) : null);
  const run = await runDrc({
    board: (await bytes(files[F.board]))!,
    project: await bytes(files[F.project]),
    rules: await bytes(files[F.rules]),
    projectId, revisionId, revisionLabel,
  }, { ...opts.runner, runsDir: opts.runsDir ?? defaultRunsDir() });
  return Response.json(run, { status: 201 });
}

/** `GET /api/pcbqa/runs`: todas las corridas, la más reciente primero. `?projectId=` filtra. */
export async function getRuns(req: Request, opts: HttpOptions = {}): Promise<Response> {
  const projectId = new URL(req.url).searchParams.get('projectId');
  const runs = await listRuns(opts.runsDir);
  return Response.json(projectId ? runs.filter((r) => r.projectId === projectId) : runs);
}

/** `GET /api/pcbqa/run?id=` */
export async function getRunById(req: Request, opts: HttpOptions = {}): Promise<Response> {
  const id = new URL(req.url).searchParams.get('id');
  if (!isSafeId(id)) return err(400, 'Falta «id» o no cumple el patrón.');
  const run = await getRun(id, opts.runsDir);
  return run ? Response.json(run) : err(404, `No existe la corrida ${id}.`);
}

/** `GET /api/pcbqa/report?run=&name=`: el reporte original, byte a byte. */
export async function getReport(req: Request, opts: HttpOptions = {}): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const runId = q.get('run');
  const name = q.get('name');
  if (!isSafeId(runId) || !name) return err(400, 'Faltan «run» o «name».');
  const bytes = await readRunReport(runId, name, opts.runsDir);
  if (!bytes) return err(404, `La corrida ${runId} no registró el reporte «${name}».`);
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'content-type': name.endsWith('.json') ? 'application/json' : 'application/octet-stream',
      'content-disposition': `inline; filename="${name.replace(/[^A-Za-z0-9._-]/g, '_')}"`,
      'x-content-type-options': 'nosniff',
    },
  });
}

/**
 * `POST /api/pcbqa/comparisons` con `{ "baseRunId": "…", "headRunId": "…" }` (SUPUESTO: el contrato no fija el cuerpo).
 * Guarda la comparación y escribe el estado verificado en los hallazgos de la corrida base.
 */
export async function postComparison(req: Request, opts: HttpOptions = {}): Promise<Response> {
  const raw = await req.text();
  if (raw.length > MAX_JSON_BODY) return err(413, 'El cuerpo es demasiado grande.');
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return err(400, 'El cuerpo debe ser JSON: { "baseRunId": "…", "headRunId": "…" }.');
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const baseRunId = typeof b.baseRunId === 'string' ? b.baseRunId : null;
  const headRunId = typeof b.headRunId === 'string' ? b.headRunId : null;
  if (!isSafeId(baseRunId) || !isSafeId(headRunId)) return err(400, 'Faltan «baseRunId» o «headRunId», o no cumplen el patrón.');
  const runsDir = opts.runsDir ?? defaultRunsDir();
  const [base, head] = await Promise.all([getRun(baseRunId, runsDir), getRun(headRunId, runsDir)]);
  if (!base) return err(404, `No existe la corrida ${baseRunId}.`);
  if (!head) return err(404, `No existe la corrida ${headRunId}.`);
  const comparison = await saveComparison(comparePcbQaRuns(base, head), opts.comparisonsDir ?? defaultComparisonsDir());
  await saveRun(withVerification(base, comparison), runsDir);
  return Response.json(comparison, { status: 201 });
}
