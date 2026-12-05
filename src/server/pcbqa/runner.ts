/**
 * Ejecutor del DRC (hueco 3). Copia las entradas con nombres fijos, calcula hashes antes de ejecutar,
 * lanza `kicad-cli` sin shell con límites y entorno fijo, y traduce código de salida y reporte a `result`.
 */
import { execFile, spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  PCBQA_CONTRACT_VERSION, PCBQA_DRC_ARGV, PCBQA_RUN_FILES, PcbQaRun,
  type PcbQaFinding,
} from '@/contracts/pcbqa';
import { kicadEnv, locateKicadCli } from '@/server/kicad/locate';
import { sha256 } from './hash';
import { coverageFrom, normalizeFindings, parseDrcReport, ReportShapeError } from './normalize';
import { computeRulesHash, InputInvalidError } from './rulesHash';
import { defaultRunsDir, newId, saveRun } from './store';

type ToolErrorKind = NonNullable<PcbQaRun['toolError']>['kind'];

export const DRC_TIMEOUT_MS = 120_000;
/** Límite de stdout + stderr. El reporte va a archivo; la consola solo trae un resumen. */
export const DRC_MAX_OUTPUT_BYTES = 256 * 1024;
const VERSION_TIMEOUT_MS = 10_000;
const MESSAGE_MAX = 2000;

export interface DrcInput {
  board: Uint8Array;
  project?: Uint8Array | null;
  rules?: Uint8Array | null;
  projectId: string;
  revisionId: string;
  revisionLabel?: string | null;
}

export interface RunnerOptions {
  runsDir?: string;
  timeoutMs?: number;
  maxOutputBytes?: number;
  /** Ruta del motor. `undefined` = buscarlo; `null` = forzar «no encontrado» (pruebas). */
  kicadCli?: string | null;
}

const fileRef = (name: string, bytes: Uint8Array) => ({ name, sha256: sha256(bytes), bytes: bytes.byteLength });
const clip = (s: string) => (s.length > MESSAGE_MAX ? s.slice(0, MESSAGE_MAX) + '…' : s);

function engineVersion(bin: string): Promise<{ version: string } | { error: string }> {
  return new Promise((resolve) => {
    execFile(/* turbopackIgnore: true */ bin, ['version'], { timeout: VERSION_TIMEOUT_MS, maxBuffer: 4096, env: kicadEnv(), windowsHide: true, shell: false },
      (err, stdout) => {
        const v = String(stdout).trim();
        resolve(err || !v ? { error: err ? err.message : 'kicad-cli no devolvió versión.' } : { version: v });
      });
  });
}

interface ProcResult {
  exitCode: number | null;
  timedOut: boolean;
  outputExceeded: boolean;
  spawnError: string | null;
  stderr: string;
  durationMs: number;
}

/** Lanza el motor sin shell (RU-7), con límite de tiempo y de salida (RU-8) y entorno fijo (RU-9). */
function runEngine(bin: string, cwd: string, timeoutMs: number, maxOutput: number): Promise<ProcResult> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    let timedOut = false;
    let outputExceeded = false;
    let spawnError: string | null = null;
    let seen = 0;
    const stderr: Buffer[] = [];
    const child = spawn(/* turbopackIgnore: true */ bin, [...PCBQA_DRC_ARGV], {
      cwd, env: kicadEnv(), shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    const count = (chunk: Buffer, keep: boolean) => {
      seen += chunk.byteLength;
      if (seen > maxOutput) {
        if (!outputExceeded) { outputExceeded = true; child.kill(); }
        return;
      }
      if (keep) stderr.push(chunk);
    };
    child.stdout.on('data', (c: Buffer) => count(c, false));
    child.stderr.on('data', (c: Buffer) => count(c, true));
    let done = false;
    const finish = (code: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({
        exitCode: timedOut || outputExceeded ? null : code,
        timedOut, outputExceeded, spawnError,
        stderr: Buffer.concat(stderr).toString('utf8').trim(),
        durationMs: Math.round(performance.now() - t0),
      });
    };
    // Si el binario no arranca, Node emite `error` y puede no emitir `close`.
    child.on('error', (e) => { spawnError = e.message; finish(null); });
    child.on('close', (code) => finish(code));
  });
}

async function readIfExists(p: string): Promise<Uint8Array | null> {
  try {
    return await readFile(p);
  } catch {
    return null;
  }
}

/** Ejecuta un DRC y guarda el `PcbQaRun`. Siempre devuelve una corrida registrada, también si es `tool_error`. */
export async function runDrc(input: DrcInput, opts: RunnerOptions = {}): Promise<PcbQaRun> {
  const runsDir = opts.runsDir ?? defaultRunsDir();
  const startedAt = new Date();
  const runId = newId(startedAt);
  const dir = path.join(/* turbopackIgnore: true */ runsDir, runId);
  await mkdir(dir, { recursive: true });

  // RU-4 y RU-5: copia con nombres fijos; los hashes salen de los bytes recibidos, antes de ejecutar.
  const project = input.project ?? null;
  const rules = input.rules ?? null;
  await writeFile(path.join(/* turbopackIgnore: true */ dir, PCBQA_RUN_FILES.board), input.board);
  if (project) await writeFile(path.join(/* turbopackIgnore: true */ dir, PCBQA_RUN_FILES.project), project);
  if (rules) await writeFile(path.join(/* turbopackIgnore: true */ dir, PCBQA_RUN_FILES.rules), rules);
  const inputs: PcbQaRun['inputs'] = {
    board: fileRef(PCBQA_RUN_FILES.board, input.board),
    project: project ? fileRef(PCBQA_RUN_FILES.project, project) : null,
    customRules: rules ? fileRef(PCBQA_RUN_FILES.rules, rules) : null,
    schematics: [],
  };

  const base = {
    contractVersion: PCBQA_CONTRACT_VERSION,
    runId,
    projectId: input.projectId,
    revisionId: input.revisionId,
    revisionLabel: input.revisionLabel || input.revisionId,
    checkType: 'pcb_drc' as const,
    inputs,
    boardHash: inputs.board.sha256,
    notExecutedReason: null,
    isSampleData: false,
    startedAt: startedAt.toISOString(),
  };
  const engine: PcbQaRun['engine'] = {
    name: 'kicad-cli', version: 'no disponible', argv: [...PCBQA_DRC_ARGV], exitCode: null, timedOut: false, durationMs: null,
  };
  const fail = (rulesHash: string | null, kind: ToolErrorKind, message: string, reports: PcbQaRun['reports'] = []) =>
    saveRun({
      ...base, engine, rulesHash, result: 'tool_error', reports, findings: [], coverage: coverageFrom(null, []),
      toolError: { kind, message: clip(message) }, finishedAt: new Date().toISOString(),
    }, runsDir);

  let rulesHash: string | null;
  try {
    rulesHash = computeRulesHash({ board: Buffer.from(input.board).toString('utf8'), project: project ? Buffer.from(project).toString('utf8') : null, customRules: rules });
  } catch (e) {
    if (e instanceof InputInvalidError) return fail(null, 'input_invalid', e.message);
    throw e;
  }

  const bin = opts.kicadCli === undefined ? await locateKicadCli() : opts.kicadCli;
  if (!bin) return fail(rulesHash, 'engine_not_found', 'No se encontró kicad-cli. Define PCBQA_KICAD_CLI con su ruta.');
  const v = await engineVersion(bin);
  if ('error' in v) return fail(rulesHash, 'engine_failed_to_start', `kicad-cli version falló: ${v.error}`);
  engine.version = v.version;

  const p = await runEngine(bin, dir, opts.timeoutMs ?? DRC_TIMEOUT_MS, opts.maxOutputBytes ?? DRC_MAX_OUTPUT_BYTES);
  engine.exitCode = p.exitCode;
  engine.timedOut = p.timedOut;
  engine.durationMs = p.durationMs;

  const reportBytes = await readIfExists(path.join(/* turbopackIgnore: true */ dir, PCBQA_RUN_FILES.drcReport));
  const reports: PcbQaRun['reports'] = reportBytes ? [{ kind: 'engine_json', file: fileRef(PCBQA_RUN_FILES.drcReport, reportBytes) }] : [];

  if (p.spawnError) return fail(rulesHash, 'engine_failed_to_start', p.spawnError, reports);
  if (p.timedOut) return fail(rulesHash, 'timeout', `El motor no terminó en ${opts.timeoutMs ?? DRC_TIMEOUT_MS} ms y se detuvo.`, reports);
  if (p.outputExceeded) return fail(rulesHash, 'unexpected_exit_code', `La salida del motor superó ${opts.maxOutputBytes ?? DRC_MAX_OUTPUT_BYTES} bytes y se detuvo.`, reports);
  if (p.exitCode === 3) return fail(rulesHash, 'input_invalid', p.stderr || 'kicad-cli devolvió 3: no pudo leer la placa.', reports);
  if (p.exitCode !== 0 && p.exitCode !== 5) return fail(rulesHash, 'unexpected_exit_code', `kicad-cli devolvió ${p.exitCode}. ${p.stderr}`.trim(), reports);
  if (!reportBytes) return fail(rulesHash, 'report_missing', `kicad-cli devolvió ${p.exitCode} y no escribió ${PCBQA_RUN_FILES.drcReport}.`);

  const parsed = parseDrcReport(reportBytes);
  if (!parsed.ok) return fail(rulesHash, 'report_invalid', parsed.reason, reports);
  if (p.exitCode === 0 && parsed.entries > 0) return fail(rulesHash, 'report_invalid', `Código 0 con ${parsed.entries} entradas en el reporte.`, reports);
  if (p.exitCode === 5 && parsed.entries === 0) return fail(rulesHash, 'report_invalid', 'Código 5 con el reporte vacío.', reports);

  let findings: PcbQaFinding[];
  try {
    findings = normalizeFindings(parsed.report, PCBQA_RUN_FILES.drcReport);
  } catch (e) {
    if (e instanceof ReportShapeError) return fail(rulesHash, 'report_invalid', e.message, reports);
    throw e;
  }
  return saveRun({
    ...base, engine, rulesHash, result: p.exitCode === 0 ? 'no_findings' : 'findings', reports, findings,
    coverage: coverageFrom(parsed.report, findings), toolError: null, finishedAt: new Date().toISOString(),
  }, runsDir);
}
