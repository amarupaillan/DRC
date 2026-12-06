import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const baseUrl = new URL(process.argv[2] ?? 'http://localhost:3000');
const projectId = `demo-separacion-${randomUUID()}`;
const fixture = new URL('../examples/kicad-10.0.8-sonda/', import.meta.url);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function request(path, status, options) {
  const response = await fetch(new URL(path, baseUrl), {
    signal: AbortSignal.timeout(45_000),
    ...options,
  });
  const body = await response.text();
  assert.equal(response.status, status, `${path}: ${body.slice(0, 500)}`);
  return body;
}

async function submit(revision, folder = revision) {
  const source = await readFile(new URL(`${folder}/placa.kicad_pcb`, fixture));
  const form = new FormData();
  form.set('board', new Blob([source]), 'placa.kicad_pcb');
  form.set('projectId', projectId);
  form.set('revisionId', revision);
  const run = JSON.parse(await request('/api/pcbqa/runs', 201, { method: 'POST', body: form }));
  assert.equal(run.contractVersion, 'pcbqa.v1');
  assert.equal(run.projectId, projectId);
  assert.equal(run.revisionId, revision);
  assert.equal(run.boardHash, digest(source));
  assert.equal(run.isSampleData, false);
  return run;
}

const health = JSON.parse(await request('/api/pcbqa/health', 200));
assert.equal(health.kicadCli.available, true, health.kicadCli.error);
const a = await submit('A');
const b = await submit('B');
const invalid = await submit('invalido');
assert.notEqual(a.boardHash, b.boardHash);

for (const [run, expected] of [[a, ['clearance', 'track_dangling', 'track_dangling']], [b, ['track_dangling', 'track_dangling']]]) {
  assert.equal(run.result, 'findings', JSON.stringify(run.toolError));
  assert.equal(run.engine.exitCode, 5);
  assert.deepEqual(run.findings.map((finding) => finding.ruleCode).sort(), expected);
  const boardPath = `/api/pcbqa/board?runId=${encodeURIComponent(run.runId)}`;
  const { board } = JSON.parse(await request(boardPath, 200));
  assert.equal(board.tracks.length, 2);
  assert.equal(digest(await request(`${boardPath}&formato=kicad`, 200)), run.boardHash);
  const snapshot = JSON.parse(await request(`/api/pcbqa/inventario?runId=${encodeURIComponent(run.runId)}`, 200));
  assert.equal(snapshot.boardHash, run.boardHash);
  assert.deepEqual(Object.keys(snapshot.inventario.clasificacion).sort(), snapshot.inventario.componentes.map(({ id }) => id).sort());
}
assert.equal(invalid.result, 'tool_error');
assert.equal(invalid.engine.exitCode, 3);
assert.equal(invalid.toolError.kind, 'input_invalid');
await request(`/api/pcbqa/inventario?runId=${encodeURIComponent(invalid.runId)}`, 422);

const comparison = JSON.parse(await request('/api/pcbqa/comparisons', 201, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ baseRunId: a.runId, headRunId: b.runId }),
}));
assert.equal(comparison.comparable, true, comparison.notComparableReasons.join(', '));
assert.deepEqual(comparison.items.map(({ ruleCode, status }) => [ruleCode, status]).sort(), [
  ['clearance', 'resolved'],
  ['track_dangling', 'moved'],
  ['track_dangling', 'still_present'],
]);
const stored = JSON.parse(await request('/api/pcbqa/comparisons', 200));
assert.ok(stored.some(({ comparisonId }) => comparisonId === comparison.comparisonId));
await request('/pcbqa', 200);
const cm4 = JSON.parse(await request('/pcbqa/board', 200)).board;
const scene = JSON.parse(await request('/pcbqa/escena3d?ref=cm4io', 200)).escena;
assert.ok(cm4.tracks.length > 0);
assert.ok(scene.componentes.length > 0);
const { inventario } = JSON.parse(await request('/api/pcbqa/inventario?ref=cm4io', 200));
assert.equal(inventario.componentes.length, 151);
assert.equal(inventario.capas.length, 22);
assert.ok(inventario.componentes.every(({ id }) => Object.hasOwn(inventario.clasificacion, id)));
const fichas = Object.values(inventario.clasificacion);
for (const rol of ['alimentacion', 'desacoplo', 'interfaz', 'proteccion', 'test', 'mecanica']) {
  assert.ok(fichas.some((ficha) => ficha.primaria?.rol === rol && ficha.evidencia.length), `CM4 IO: falta ${rol} con evidencia`);
}
assert.ok(fichas.some(({ estado, requiereRevision }) => estado === 'desconocido' && requiereRevision));

console.log(`KiCad ${health.kicadCli.version} | proyecto ${projectId}`);
console.log(`A ${a.runId} → B ${b.runId} | clearance resuelto, dos avisos conservados | ${comparison.comparisonId}`);
console.log(`Entrada inválida ${invalid.runId} | tool_error`);
console.log(`CM4 IO | ${fichas.length} fichas | ${fichas.filter((f) => f.requiereRevision).length} por revisar`);
