import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const host = new URL(process.argv[2] ?? 'http://localhost:3000');
const placa = new URL('../references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb', import.meta.url);
const datos = await readFile(placa);
const hashOriginal = createHash('sha256').update(datos).digest('hex');
const projectId = `explorador-${randomUUID()}`;

async function solicitud(ruta, estado, opciones) {
  const respuesta = await fetch(new URL(ruta, host), {
    signal: AbortSignal.timeout(90_000),
    ...opciones,
  });
  const json = await respuesta.json();
  assert.equal(respuesta.status, estado, `${ruta}: ${JSON.stringify(json).slice(0, 500)}`);
  return json;
}

const post = (ruta, estado, body) => solicitud(ruta, estado, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const { kicadCli } = await solicitud('/api/pcbqa/health', 200);
assert.ok(kicadCli.available, kicadCli.error);
const form = new FormData();
form.set('board', new Blob([datos]), 'cm4io.kicad_pcb');
form.set('projectId', projectId);
form.set('revisionId', 'A');
const base = await solicitud('/api/pcbqa/runs', 201, { method: 'POST', body: form });
assert.equal(base.boardHash, hashOriginal);
assert.ok(['findings', 'no_findings'].includes(base.result), base.toolError?.message);

const rutaInventario = (runId) => `/api/pcbqa/inventario?runId=${encodeURIComponent(runId)}`;
const inventario = (await solicitud(rutaInventario(base.runId), 200)).inventario;
assert.equal(inventario.componentes.length, 151);
assert.equal(inventario.capas.length, 22);
assert.equal(inventario.componentes.flatMap((c) => c.pads).length, 944);
assert.ok(inventario.componentes.some((c) => c.hoja));
const pieza = inventario.componentes.find((c) => /^R\d+$/.test(c.referencia ?? '') && c.pads.some((p) => p.red));
assert.ok(pieza);

const peticion = {
  baseRunId: base.runId,
  boardHash: base.boardHash,
  modo: 'previsualizar',
  cambio: { tipo: 'editar_huella', componenteId: pieza.id, operacion: { tipo: 'mover', dxMm: 0.2, dyMm: 0 } },
};
const corridas = async () => (await solicitud('/api/pcbqa/runs', 200)).filter((r) => r.projectId === projectId);
await post('/api/pcbqa/edicion', 409, { ...peticion, boardHash: '0'.repeat(64) });
const previa = await post('/api/pcbqa/edicion', 200, peticion);
assert.equal(previa.previewHash.length, 64);
assert.equal((await corridas()).length, 1, 'Previsualizar y cancelar no crean una corrida.');
await post('/api/pcbqa/edicion', 409, { ...peticion, modo: 'aplicar', previewHash: 'f'.repeat(64) });
assert.equal((await corridas()).length, 1);
const movida = await post('/api/pcbqa/edicion', 201, {
  ...peticion, modo: 'aplicar', previewHash: previa.previewHash, revisionId: 'B',
});
assert.equal(movida.run.boardHash, previa.previewHash);
assert.equal(movida.comparacion.baseRunId, base.runId);
assert.equal(movida.comparacion.headRunId, movida.run.runId);
assert.equal(movida.comparacion.comparable, true);
const piezaMovida = (await solicitud(rutaInventario(movida.run.runId), 200)).inventario.componentes.find((c) => c.id === pieza.id);
assert.ok(piezaMovida);
assert.ok(Math.abs(piezaMovida.x - pieza.x - 0.2) < 0.000001);
assert.equal(piezaMovida.y, pieza.y);

const peticionC = { ...peticion, cambio: { ...peticion.cambio, operacion: { tipo: 'girar', grados: 90 } } };
const previaC = await post('/api/pcbqa/edicion', 200, peticionC);
const girada = await post('/api/pcbqa/edicion', 201, {
  ...peticionC, modo: 'aplicar', previewHash: previaC.previewHash, revisionId: 'C',
});
assert.equal(girada.comparacion.baseRunId, base.runId);
assert.equal(girada.comparacion.comparable, true);
assert.equal((await corridas()).length, 3);
assert.equal((await solicitud(rutaInventario(base.runId), 200)).boardHash, hashOriginal);
const copiaBase = await fetch(new URL(`/api/pcbqa/board?runId=${base.runId}&formato=kicad`, host));
assert.equal(copiaBase.status, 200);
assert.equal(createHash('sha256').update(Buffer.from(await copiaBase.arrayBuffer())).digest('hex'), hashOriginal);
assert.deepEqual(await readFile(placa), datos);

console.log(`KiCad ${kicadCli.version} · ${projectId} · ${pieza.referencia} · 151 huellas / 22 capas`);
for (const r of [movida, girada]) {
  const nuevos = r.comparacion.items.filter((i) => i.status === 'new').length;
  console.log(`A ${base.runId} → ${r.run.revisionId} ${r.run.runId} · ${r.comparacion.comparisonId} · ${nuevos} hallazgos nuevos`);
}
