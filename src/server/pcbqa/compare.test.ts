import { beforeAll, describe, expect, it } from 'vitest';
import { PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import { locateKicadCli } from '@/server/kicad/locate';
import { comparePcbQaRuns, withVerification } from './compare';
import { runDrc } from './runner';
import { sondaFile, tempDir } from './testkit';

const bin = await locateKicadCli();

describe.skipIf(!bin)('comparación A → B con corridas reales de la sonda', () => {
  let A: PcbQaRun;
  let B: PcbQaRun;
  let runsDir: string;
  beforeAll(async () => {
    runsDir = await tempDir('cmp');
    A = await runDrc({ board: await sondaFile('A', 'placa.kicad_pcb'), projectId: 'sonda', revisionId: 'A' }, { runsDir });
    B = await runDrc({ board: await sondaFile('B', 'placa.kicad_pcb'), projectId: 'sonda', revisionId: 'B' }, { runsDir });
  });

  it('sin reglas y misma versión del motor: comparables; clearance resuelto, SIG_A sigue, SIG_B se movió', () => {
    const c = PcbQaComparison.parse(comparePcbQaRuns(A, B));
    expect(c.comparable).toBe(true);
    expect(c.engineVersionChanged).toBe(false);
    const by = (s: string) => c.items.filter((i) => i.status === s);
    expect(by('resolved').map((i) => i.ruleCode)).toEqual(['clearance']);
    expect(by('still_present')).toHaveLength(1);
    expect(by('moved')).toHaveLength(1);
    expect(by('new')).toHaveLength(0);
    const moved = A.findings.find((f) => f.findingId === by('moved')[0].baseFindingId)!;
    expect(moved.references).toEqual(['SIG_B']);
  });

  it('withVerification marca los hallazgos de A con la corrida que los verificó', () => {
    const c = comparePcbQaRuns(A, B);
    const v = PcbQaRun.parse(withVerification(A, c));
    expect(v.findings.find((f) => f.ruleCode === 'clearance')!.verification).toEqual({ status: 'resolved', verifiedByRunId: B.runId });
    expect(v.findings.every((f) => f.verification.status !== 'pending')).toBe(true);
  });

  it('B → A: el clearance aparece como new', () => {
    const c = comparePcbQaRuns(B, A);
    expect(c.items.filter((i) => i.status === 'new').map((i) => i.ruleCode)).toEqual(['clearance']);
  });

  it('una exclusión en B no cuenta como resuelto, y cambia el rulesHash → no comparables', async () => {
    const pro = (excl: unknown[]) => Buffer.from(JSON.stringify({ board: { design_settings: { drc_exclusions: excl, rules: { min_clearance: 0.2 } } } }));
    const exclusion = ['track_dangling|105000000|60000000|22222222-2222-4222-8222-222222222222|00000000-0000-0000-0000-000000000000', 'prueba'];
    const A2 = await runDrc({ board: await sondaFile('A', 'placa.kicad_pcb'), project: pro([]), projectId: 'sonda', revisionId: 'A2' }, { runsDir });
    const B2 = await runDrc({ board: await sondaFile('B', 'placa.kicad_pcb'), project: pro([exclusion]), projectId: 'sonda', revisionId: 'B2' }, { runsDir });
    // drc_exclusions queda fuera del rulesHash (RU-19): A2 y B2 son comparables.
    expect(A2.rulesHash).toBe(B2.rulesHash);
    const c = comparePcbQaRuns(A2, B2);
    expect(c.comparable).toBe(true);
    const sigA = c.items.find((i) => i.ruleCode === 'track_dangling' && A2.findings.find((f) => f.findingId === i.baseFindingId)!.references[0] === 'SIG_A')!;
    expect(sigA.status).toBe('excluded');
    expect(c.items.filter((i) => i.status === 'resolved').map((i) => i.ruleCode)).toEqual(['clearance']);
    // Con reglas contra sin reglas: rules_changed y todo not_comparable.
    const x = comparePcbQaRuns(A, B2);
    expect(x.comparable).toBe(false);
    expect(x.notComparableReasons).toContain('rules_changed');
    expect(x.items.every((i) => i.status === 'not_comparable')).toBe(true);
  });

  it('cambiar una regla → rules_changed', async () => {
    const pro = (min: number) => Buffer.from(JSON.stringify({ board: { design_settings: { rules: { min_clearance: min } } } }));
    const A3 = await runDrc({ board: await sondaFile('A', 'placa.kicad_pcb'), project: pro(0.2), projectId: 'sonda', revisionId: 'A3' }, { runsDir });
    const B3 = await runDrc({ board: await sondaFile('A', 'placa.kicad_pcb'), project: pro(0.05), projectId: 'sonda', revisionId: 'B3' }, { runsDir });
    expect(comparePcbQaRuns(A3, B3).notComparableReasons).toEqual(['rules_changed']);
  });
});

describe('comparación: casos sin motor', () => {
  const run = (over: Partial<PcbQaRun>): PcbQaRun => ({
    contractVersion: 'pcbqa.v1', runId: 'r', projectId: 'p', revisionId: 'A', revisionLabel: 'A', checkType: 'pcb_drc', result: 'no_findings',
    engine: { name: 'kicad-cli', version: '10.0.8', argv: [], exitCode: 0, timedOut: false, durationMs: 1 },
    inputs: { board: { name: 'board.kicad_pcb', sha256: 'x', bytes: 1 }, project: null, customRules: null, schematics: [] },
    boardHash: 'x', rulesHash: null, reports: [], findings: [],
    coverage: { ruleCodesReported: [], ignoredChecks: [], includedSeverities: [], notChecked: [] },
    toolError: null, notExecutedReason: null, isSampleData: false, startedAt: '2026-12-05T00:00:00Z', finishedAt: null, ...over,
  });
  it('sin reglas y otra versión del motor → rules_unknown', () => {
    expect(comparePcbQaRuns(run({}), run({ runId: 's', engine: { ...run({}).engine, version: '10.0.9' } })).notComparableReasons).toEqual(['rules_unknown']);
  });
  it('con reglas iguales y otra versión → comparables, engineVersionChanged', () => {
    const c = comparePcbQaRuns(run({ rulesHash: 'h' }), run({ runId: 's', rulesHash: 'h', engine: { ...run({}).engine, version: '10.0.9' } }));
    expect(c.comparable).toBe(true);
    expect(c.engineVersionChanged).toBe(true);
  });
  it('tool_error, otro proyecto u otro checkType → no comparables', () => {
    const r = comparePcbQaRuns(run({}), run({ runId: 's', result: 'tool_error', projectId: 'q', checkType: 'sch_erc' })).notComparableReasons;
    expect(r).toEqual(expect.arrayContaining(['head_not_completed', 'project_changed', 'check_type_changed']));
  });
});
