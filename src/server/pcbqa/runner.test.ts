/** Integración con el motor real. Si `kicad-cli` no está, estas pruebas se saltan y lo dicen. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PCBQA_DRC_ARGV, PcbQaRun } from '@/contracts/pcbqa';
import { locateKicadCli } from '@/server/kicad/locate';
import { runDrc } from './runner';
import { getRun, listRuns, readRunReport } from './store';
import { sondaFile, tempDir } from './testkit';

const bin = await locateKicadCli();
const engine = describe.skipIf(!bin);
if (!bin) console.warn('kicad-cli no encontrado: se saltan las pruebas con el motor real.');

engine('ejecutor del DRC con kicad-cli real', () => {
  let runsDir: string;
  beforeAll(async () => { runsDir = await tempDir('runs'); });

  it('placa A: código 5, 3 violaciones (clearance, track_dangling x2)', async () => {
    const board = await sondaFile('A', 'placa.kicad_pcb');
    const run = await runDrc({ board, projectId: 'sonda', revisionId: 'A' }, { runsDir });
    expect(() => PcbQaRun.parse(run)).not.toThrow();
    expect(run.result).toBe('findings');
    expect(run.engine.exitCode).toBe(5);
    expect(run.engine.version).toMatch(/^\d+\.\d+/);
    expect(run.engine.argv).toEqual([...PCBQA_DRC_ARGV]);
    expect(run.findings.map((f) => f.ruleCode).sort()).toEqual(['clearance', 'track_dangling', 'track_dangling']);
    const { createHash } = await import('node:crypto');
    const hex = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
    expect(run.boardHash).toBe(hex(board));
    // Con core.autocrlf=true la sonda llega con CRLF; sin los \r es el archivo del README de la sonda.
    expect(hex(Buffer.from(board.toString('utf8').replace(/\r/g, '')))).toBe('0f7c4879dc290ba11052c9742dc70645b00c87439df146b6c25942e226422007');
    expect(run.inputs.board.name).toBe('board.kicad_pcb');
    expect(run.rulesHash).toBeNull();
    expect(run.isSampleData).toBe(false);
    // El reporte guardado es el que escribió el motor, byte a byte, y su hash coincide.
    const stored = await readRunReport(run.runId, 'drc.json', runsDir);
    expect(hex(stored!)).toBe(run.reports[0].file.sha256);
    // La evidencia de cada hallazgo es el fragmento original del reporte.
    const report = JSON.parse(Buffer.from(stored!).toString('utf8'));
    expect(run.findings[0].evidence.raw).toEqual(report.violations[0]);
    // El motor escribe junto a la placa; el original de la sonda no se tocó.
    expect(await readFile(path.join(runsDir, run.runId, 'board.kicad_pcb'))).toEqual(board);
    expect(await getRun(run.runId, runsDir)).toEqual(run);
  });

  it('placa B: código 5, 2 track_dangling', async () => {
    const run = await runDrc({ board: await sondaFile('B', 'placa.kicad_pcb'), projectId: 'sonda', revisionId: 'B' }, { runsDir });
    expect(run.result).toBe('findings');
    expect(run.findings.map((f) => f.ruleCode)).toEqual(['track_dangling', 'track_dangling']);
  });

  it('archivo inválido: código 3 → tool_error / input_invalid, nunca aprobado', async () => {
    const run = await runDrc({ board: await sondaFile('invalido', 'placa.kicad_pcb'), projectId: 'sonda', revisionId: 'invalido' }, { runsDir });
    expect(run.result).toBe('tool_error');
    expect(run.engine.exitCode).toBe(3);
    expect(run.toolError?.kind).toBe('input_invalid');
    expect(run.findings).toEqual([]);
    expect(run.reports).toEqual([]);
  });

  it('con .kicad_pro: rulesHash fijo, y la exclusión llega como excluded con su severidad', async () => {
    const project = Buffer.from(JSON.stringify({
      board: { design_settings: {
        drc_exclusions: [['track_dangling|105000000|60000000|22222222-2222-4222-8222-222222222222|00000000-0000-0000-0000-000000000000', 'prueba']],
        rules: { min_clearance: 0.2 },
      } },
      meta: { filename: 'board.kicad_pro', version: 3 },
    }));
    const run = await runDrc({ board: await sondaFile('B', 'placa.kicad_pcb'), project, projectId: 'sonda', revisionId: 'B-excl' }, { runsDir });
    expect(run.result).toBe('findings');
    expect(run.rulesHash).toMatch(/^[0-9a-f]{64}$/);
    expect(run.inputs.project?.name).toBe('board.kicad_pro');
    const excl = run.findings.filter((f) => f.excluded);
    expect(excl).toHaveLength(1);
    expect(excl[0].severity).toBe('warning');
    expect(excl[0].references).toEqual(['SIG_A']);
  });

  it('.kicad_pro inválido → input_invalid sin lanzar el motor', async () => {
    const run = await runDrc({ board: await sondaFile('A', 'placa.kicad_pcb'), project: Buffer.from('{no'), projectId: 'sonda', revisionId: 'pro-malo' }, { runsDir });
    expect(run.toolError?.kind).toBe('input_invalid');
    expect(run.engine.exitCode).toBeNull();
    expect(run.engine.durationMs).toBeNull();
  });

  it('timeout → tool_error / timeout', async () => {
    const run = await runDrc({ board: await sondaFile('A', 'placa.kicad_pcb'), projectId: 'sonda', revisionId: 'lento' }, { runsDir, timeoutMs: 1 });
    expect(run.result).toBe('tool_error');
    expect(run.toolError?.kind).toBe('timeout');
    expect(run.engine.timedOut).toBe(true);
    expect(run.engine.exitCode).toBeNull();
  });

  it('lista las corridas guardadas', async () => {
    const runs = await listRuns(runsDir);
    expect(runs.length).toBeGreaterThanOrEqual(6);
    expect(runs.every((r) => PcbQaRun.safeParse(r).success)).toBe(true);
  });
});

describe('ejecutor sin motor', () => {
  it('motor no encontrado → tool_error / engine_not_found, registrado', async () => {
    const runsDir = await tempDir('nomotor');
    const run = await runDrc({ board: await sondaFile('A', 'placa.kicad_pcb'), projectId: 'sonda', revisionId: 'A' }, { runsDir, kicadCli: null });
    expect(run.toolError?.kind).toBe('engine_not_found');
    expect(await getRun(run.runId, runsDir)).toEqual(run);
  });
  it('binario que no arranca → engine_failed_to_start', async () => {
    const runsDir = await tempDir('noarranca');
    const run = await runDrc({ board: await sondaFile('A', 'placa.kicad_pcb'), projectId: 'sonda', revisionId: 'A' }, { runsDir, kicadCli: path.join(runsDir, 'no-existe.exe') });
    expect(run.toolError?.kind).toBe('engine_failed_to_start');
  });
});
