import { beforeAll, describe, expect, it } from 'vitest';
import { PCBQA_UPLOAD_LIMITS, PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import { locateKicadCli } from '@/server/kicad/locate';
import { getReport, getRunById, getRuns, postComparison, postRun, type HttpOptions } from './http';
import { sondaFile, tempDir } from './testkit';

const bin = await locateKicadCli();
const U = 'http://x/api/pcbqa';

function upload(fields: Record<string, string | [Uint8Array, string]>): Request {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === 'string') fd.append(k, v);
    else fd.append(k, new Blob([new Uint8Array(v[0])]), v[1]);
  }
  return new Request(`${U}/runs`, { method: 'POST', body: fd });
}

describe('POST /runs: validación sin ejecutar nada', () => {
  let opts: HttpOptions;
  let board: Uint8Array;
  beforeAll(async () => {
    opts = { runsDir: await tempDir('http-val'), runner: { kicadCli: null } };
    board = await sondaFile('A', 'placa.kicad_pcb');
  });
  const status = async (r: Request) => (await postRun(r, opts)).status;

  it('400 si falta la placa, un ID o el ID no cumple el patrón', async () => {
    expect(await status(upload({ projectId: 'p', revisionId: 'A' }))).toBe(400);
    expect(await status(upload({ board: [board, 'x.kicad_pcb'], revisionId: 'A' }))).toBe(400);
    expect(await status(upload({ board: [board, 'x.kicad_pcb'], projectId: '../p', revisionId: 'A' }))).toBe(400);
    expect(await status(upload({ board: [board, 'x.kicad_pcb'], projectId: 'p', revisionId: 'a b' }))).toBe(400);
    expect(await status(upload({ board: [board, 'x.kicad_pcb'], projectId: 'p', revisionId: 'A', revisionLabel: 'x'.repeat(121) }))).toBe(400);
    expect(await status(upload({ board: [board, 'x.txt'], projectId: 'p', revisionId: 'A' }))).toBe(400);
    expect(await status(new Request(`${U}/runs`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }))).toBe(400);
  });
  it('413 si un archivo supera su límite', async () => {
    const big = new Uint8Array(PCBQA_UPLOAD_LIMITS.rules + 1);
    expect(await status(upload({ board: [board, 'x.kicad_pcb'], rules: [big, 'r.kicad_dru'], projectId: 'p', revisionId: 'A' }))).toBe(413);
  });
  it('413 por Content-Length antes de leer el cuerpo', async () => {
    const r = new Request(`${U}/runs`, { method: 'POST', body: 'x', headers: { 'content-type': 'multipart/form-data; boundary=x', 'content-length': String(100 * 1024 * 1024) } });
    expect(await status(r)).toBe(413);
  });
  it('201 con tool_error: la corrida queda registrada', async () => {
    const res = await postRun(upload({ board: [board, 'mi placa.kicad_pcb'], projectId: 'p', revisionId: 'A' }), opts);
    expect(res.status).toBe(201);
    const run = PcbQaRun.parse(await res.json());
    expect(run.result).toBe('tool_error');
    expect(run.toolError?.kind).toBe('engine_not_found');
    expect(run.inputs.board.name).toBe('board.kicad_pcb');
  });
});

describe.skipIf(!bin)('rutas con el motor real', () => {
  let opts: HttpOptions;
  let A: PcbQaRun;
  let B: PcbQaRun;
  beforeAll(async () => {
    const dir = await tempDir('http');
    opts = { runsDir: `${dir}/runs`, comparisonsDir: `${dir}/comparisons` };
    const post = async (rev: 'A' | 'B') => {
      const res = await postRun(upload({ board: [await sondaFile(rev, 'placa.kicad_pcb'), 'placa.kicad_pcb'], projectId: 'sonda', revisionId: rev, revisionLabel: `Revisión ${rev}` }), opts);
      expect(res.status).toBe(201);
      return PcbQaRun.parse(await res.json());
    };
    A = await post('A');
    B = await post('B');
  });

  it('POST /runs devuelve la corrida real de A', () => {
    expect(A.result).toBe('findings');
    expect(A.findings).toHaveLength(3);
    expect(A.revisionLabel).toBe('Revisión A');
  });
  it('GET /runs y GET /run?id=', async () => {
    const list = (await (await getRuns(new Request(`${U}/runs`), opts)).json()) as PcbQaRun[];
    expect(list.map((r) => r.runId).sort()).toEqual([A.runId, B.runId].sort());
    expect(((await (await getRuns(new Request(`${U}/runs?projectId=otro`), opts)).json()) as unknown[])).toEqual([]);
    const one = await getRunById(new Request(`${U}/run?id=${A.runId}`), opts);
    expect(one.status).toBe(200);
    expect(await one.json()).toEqual(A);
    expect((await getRunById(new Request(`${U}/run?id=no-existe`), opts)).status).toBe(404);
    expect((await getRunById(new Request(`${U}/run?id=..%2Fx`), opts)).status).toBe(400);
  });
  it('GET /report devuelve el reporte original y nada fuera de lo registrado', async () => {
    const res = await getReport(new Request(`${U}/report?run=${A.runId}&name=drc.json`), opts);
    expect(res.status).toBe(200);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const { createHash } = await import('node:crypto');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(A.reports[0].file.sha256);
    expect((await getReport(new Request(`${U}/report?run=${A.runId}&name=board.kicad_pcb`), opts)).status).toBe(404);
    expect((await getReport(new Request(`${U}/report?run=${A.runId}&name=..%2F..%2Fpackage.json`), opts)).status).toBe(404);
  });
  it('POST /comparisons guarda la comparación y verifica los hallazgos de A', async () => {
    const res = await postComparison(new Request(`${U}/comparisons`, { method: 'POST', body: JSON.stringify({ baseRunId: A.runId, headRunId: B.runId }) }), opts);
    expect(res.status).toBe(201);
    const c = PcbQaComparison.parse(await res.json());
    expect(c.items.find((i) => i.status === 'resolved')?.ruleCode).toBe('clearance');
    const a = PcbQaRun.parse(await (await getRunById(new Request(`${U}/run?id=${A.runId}`), opts)).json());
    expect(a.findings.find((f) => f.ruleCode === 'clearance')!.verification.status).toBe('resolved');
    expect((await postComparison(new Request(`${U}/comparisons`, { method: 'POST', body: '{}' }), opts)).status).toBe(400);
    expect((await postComparison(new Request(`${U}/comparisons`, { method: 'POST', body: JSON.stringify({ baseRunId: A.runId, headRunId: 'nada' }) }), opts)).status).toBe(404);
  });
});
