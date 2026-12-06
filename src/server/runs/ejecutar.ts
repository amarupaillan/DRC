/**
 * Hueco 1 (Placa), 2 (Reglas) y 3 (Motores): de unos archivos KiCad a un `PcbQaRun` real.
 * - Copia las entradas a `<carpeta>/<runId>/` con nombres fijos (RU-5): el nombre del usuario no llega al motor.
 * - Congela las reglas en `reglas.json` con su `rulesHash`.
 * - Ejecuta `kicad-cli` sin shell, con `PCBQA_DRC_ARGV`, límite de tiempo y de salida, y entorno fijo (RU-9).
 * - Mide la placa (hueco 11) y guarda todo junto a la corrida. El original nunca se modifica.
 */
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  PCBQA_CONTRACT_VERSION, PCBQA_DRC_ARGV, PCBQA_DRC_NOT_CHECKED, PCBQA_RUN_FILES, PcbQaRun,
  type PcbQaRun as Run,
} from '@/contracts/pcbqa';
import { medirTexto, type Metricas } from '@/huecos/metricas/medir';
import { kicadCliStatus, kicadEnv, locateKicadCli } from '@/server/kicad/locate';
import { stateDir } from '@/server/state';
import { normalizarDrc, ReporteInvalido } from './normalizar';
import { bloquesPlaca } from './sexpr-texto';
import { verificarReglas, type VerificacionReglas } from './verificar-reglas';

export const DRC_TIMEOUT_MS = 60_000;
const DRC_MAX_SALIDA = 1024 * 1024;

export interface Archivo { nombre: string; datos: Buffer }
export interface Origen { padreRunId: string; padreBoardHash: string; cambio: unknown; descripcion: string }
export interface EntradaCorrida {
  board: Archivo;
  project?: Archivo | null;
  rules?: Archivo | null;
  projectId: string;
  revisionId: string;
  revisionLabel?: string;
  origen?: Origen | null;
  /** Carpeta donde se guardan las corridas. Por defecto `<stateDir>/pcbqa/runs`. */
  carpeta?: string;
}

export interface ReglasCongeladas {
  rulesHash: string;
  reglasPorDefectoDelMotor: boolean;
  fuentes: { tipo: 'kicad_dru' | 'kicad_pro.design_settings' | 'kicad_pro.net_settings' | 'kicad_pcb.setup'; sha256: string }[];
}

export const carpetaCorridas = () => path.join(stateDir(), 'pcbqa', 'runs');
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const archivo = (name: string, datos: Buffer) => ({ name, sha256: sha(datos), bytes: datos.length });

/** Reglas efectivas: `.kicad_dru`, `design_settings` del proyecto y el bloque `(setup …)` de la placa. */
export function congelarReglas(board: string, project: Buffer | null, rules: Buffer | null): ReglasCongeladas {
  const fuentes: ReglasCongeladas['fuentes'] = [];
  const partes: Record<string, string> = { motor: 'kicad-cli pcb drc' };
  if (rules) { partes.dru = rules.toString('utf8'); fuentes.push({ tipo: 'kicad_dru', sha256: sha(rules) }); }
  if (project) {
    try {
      // Reglas efectivas del proyecto: ajustes de diseño y clases de red con sus asignaciones y patrones.
      const pro = JSON.parse(project.toString('utf8')) as { board?: { design_settings?: unknown }; net_settings?: unknown };
      const ds = JSON.stringify(pro.board?.design_settings ?? null);
      const ns = JSON.stringify(pro.net_settings ?? null);
      partes.proyecto = ds;
      partes.clasesDeRed = ns;
      fuentes.push({ tipo: 'kicad_pro.design_settings', sha256: sha(ds) });
      fuentes.push({ tipo: 'kicad_pro.net_settings', sha256: sha(ns) });
    } catch { partes.proyecto = 'ilegible'; }
  }
  const setup = bloquesPlaca(board).hijos.find((b) => b.cabeza === 'setup')?.texto ?? '';
  partes.setup = setup;
  fuentes.push({ tipo: 'kicad_pcb.setup', sha256: sha(setup) });
  return { rulesHash: sha(JSON.stringify(partes)), reglasPorDefectoDelMotor: !rules && !project, fuentes };
}

/** `kicad_version` del `drc.json`, si viene. */
export function versionDelReporte(reporte: unknown): string | null {
  const v = reporte && typeof reporte === 'object' ? (reporte as Record<string, unknown>).kicad_version : null;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

const nuevoRunId = () => `run-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;

function ejecutar(bin: string, cwd: string): Promise<{ exitCode: number | null; timedOut: boolean; stderr: string; durationMs: number; error: NodeJS.ErrnoException | null }> {
  const t0 = performance.now();
  return new Promise((resolve) => {
    execFile(/* turbopackIgnore: true */ bin, [...PCBQA_DRC_ARGV], { cwd, timeout: DRC_TIMEOUT_MS, maxBuffer: DRC_MAX_SALIDA, env: kicadEnv(), windowsHide: true },
      (err, _stdout, stderr) => {
        const e = err as (NodeJS.ErrnoException & { killed?: boolean; code?: number | string }) | null;
        const timedOut = !!e?.killed;
        const exitCode = e ? (typeof e.code === 'number' ? e.code : null) : 0;
        resolve({ exitCode, timedOut, stderr: String(stderr).slice(0, 2000), durationMs: Math.round(performance.now() - t0), error: e && typeof e.code === 'string' ? e : null });
      });
  });
}

export interface ResultadoCorrida { run: Run; metricas: Metricas | null; reglas: ReglasCongeladas | null; dir: string }

export async function crearCorrida(e: EntradaCorrida): Promise<ResultadoCorrida> {
  const runId = nuevoRunId();
  const dir = path.join(e.carpeta ?? carpetaCorridas(), runId);
  await mkdir(dir, { recursive: true });
  const startedAt = new Date().toISOString();

  await writeFile(path.join(dir, PCBQA_RUN_FILES.board), e.board.datos);
  if (e.project) await writeFile(path.join(dir, PCBQA_RUN_FILES.project), e.project.datos);
  if (e.rules) await writeFile(path.join(dir, PCBQA_RUN_FILES.rules), e.rules.datos);
  if (e.origen) await writeFile(path.join(dir, 'origen.json'), JSON.stringify(e.origen, null, 2));

  const boardTexto = e.board.datos.toString('utf8');
  const boardHash = sha(e.board.datos);
  let reglas: ReglasCongeladas | null = null;
  try { reglas = congelarReglas(boardTexto, e.project?.datos ?? null, e.rules?.datos ?? null); } catch { reglas = null; }
  if (reglas) await writeFile(path.join(dir, 'reglas.json'), JSON.stringify(reglas, null, 2));

  let metricas: Metricas | null = null;
  try { metricas = medirTexto(boardTexto, boardHash); await writeFile(path.join(dir, 'metricas.json'), JSON.stringify(metricas, null, 2)); } catch { metricas = null; }

  const base = {
    contractVersion: PCBQA_CONTRACT_VERSION,
    runId, projectId: e.projectId, revisionId: e.revisionId,
    revisionLabel: e.revisionLabel?.trim() || e.revisionId,
    checkType: 'pcb_drc' as const,
    inputs: {
      board: archivo(e.board.nombre, e.board.datos),
      project: e.project ? archivo(e.project.nombre, e.project.datos) : null,
      customRules: e.rules ? archivo(e.rules.nombre, e.rules.datos) : null,
      schematics: [],
    },
    boardHash,
    rulesHash: reglas?.rulesHash ?? null,
    isSampleData: false,
    startedAt,
  };
  const vacio = { findings: [], coverage: { ruleCodesReported: [], ignoredChecks: [], includedSeverities: [], notChecked: [...PCBQA_DRC_NOT_CHECKED] }, reports: [] };

  const estado = await kicadCliStatus();
  const bin = await locateKicadCli();
  const motor = { name: 'kicad-cli' as const, version: estado.version ?? 'desconocida', argv: [...PCBQA_DRC_ARGV] };
  let run: Run;
  let verificacion: VerificacionReglas | null = null;
  if (!bin || !estado.available) {
    run = { ...base, ...vacio, result: 'tool_error', engine: { ...motor, exitCode: null, timedOut: false, durationMs: null },
      toolError: { kind: 'engine_not_found', message: estado.error ?? 'No se encontró kicad-cli.' }, notExecutedReason: null, finishedAt: new Date().toISOString() };
  } else if (e.rules && (verificacion = await verificarReglas(bin, motor.version, e.rules.datos)).estado !== 'cargadas') {
    // #29: KiCad descarta en silencio un .kicad_dru que no entiende. Sin esta guarda, la corrida saldría «sin hallazgos».
    await writeFile(path.join(dir, 'reglas-verificacion.json'), JSON.stringify(verificacion, null, 2));
    const kind = verificacion.estado === 'no_cargadas' ? 'input_invalid' as const : 'unexpected_exit_code' as const;
    run = { ...base, ...vacio, result: 'tool_error', engine: { ...motor, exitCode: null, timedOut: false, durationMs: null },
      toolError: { kind, message: verificacion.mensaje }, notExecutedReason: null, finishedAt: new Date().toISOString() };
  } else {
    if (verificacion) await writeFile(path.join(dir, 'reglas-verificacion.json'), JSON.stringify(verificacion, null, 2));
    const x = await ejecutar(bin, dir);
    const engine = { ...motor, exitCode: x.exitCode, timedOut: x.timedOut, durationMs: x.durationMs };
    const fin = new Date().toISOString();
    const falla = (kind: NonNullable<Run['toolError']>['kind'], message: string): Run =>
      ({ ...base, ...vacio, result: 'tool_error', engine, toolError: { kind, message }, notExecutedReason: null, finishedAt: fin });
    if (x.error) run = falla('engine_failed_to_start', x.error.message);
    else if (x.timedOut) run = falla('timeout', `kicad-cli no terminó dentro del límite de ${DRC_TIMEOUT_MS / 1000} s.`);
    else if (x.exitCode !== 0 && x.exitCode !== 5) run = falla(x.exitCode === 3 ? 'input_invalid' : 'unexpected_exit_code', `kicad-cli salió con código ${x.exitCode}. ${x.stderr.trim()}`.trim());
    else {
      let crudo: Buffer | null = null;
      try { crudo = await readFile(path.join(dir, PCBQA_RUN_FILES.drcReport)); } catch { /* sin reporte */ }
      if (!crudo) run = falla('report_missing', 'kicad-cli terminó sin escribir drc.json.');
      else {
        const reports = [{ kind: 'drc', file: archivo(PCBQA_RUN_FILES.drcReport, crudo) }];
        try {
          const reporte = JSON.parse(crudo.toString('utf8')) as unknown;
          const n = normalizarDrc(reporte, PCBQA_RUN_FILES.drcReport, x.exitCode);
          // #36: la versión que importa es la del binario que produjo el reporte, no la consultada antes.
          const delReporte = versionDelReporte(reporte);
          run = { ...base, findings: n.findings, coverage: n.coverage, reports,
            result: n.findings.length ? 'findings' : 'no_findings', engine: delReporte ? { ...engine, version: delReporte } : engine,
            toolError: null, notExecutedReason: null, finishedAt: fin };
        } catch (err) {
          run = { ...falla('report_invalid', err instanceof ReporteInvalido || err instanceof SyntaxError ? err.message : String(err)), reports };
        }
      }
    }
  }
  run = PcbQaRun.parse(run);
  await writeFile(path.join(dir, 'run.json'), JSON.stringify(run, null, 2));
  return { run, metricas, reglas, dir };
}
