/** Diez ediciones mediante HTTP real; KiCad lee cada hija. Nunca escribe en las referencias. */
import './cargar-ts.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, cp, readdir } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const { construirInventario } = await import('../../../../plataforma/src/kicad/inventario.ts');
const { construirEscena } = await import('../../../../plataforma/src/kicad/escena3d.ts');
const { bloquesPlaca } = await import('../../../server/runs/sexpr-texto.ts');
const { verificar } = await import('../../../../plataforma/src/pcb/verificar.ts');
const url = process.argv[2] ?? 'http://localhost:3002';
const out = path.resolve(process.argv[3] ?? '.pcbqa-state/edicion-existentes-20261206/evidencia');
await mkdir(out, { recursive: false });
const sha = (s) => createHash('sha256').update(s).digest('hex');
const guardar = (name, value) => writeFile(path.join(out, name), JSON.stringify(value, null, 2));
const informe = { version: 'pcbqa.ensayo-editar-existentes.v1', isSampleData: true, autorizacion: 'Solicitud del usuario: ensayar diez modificaciones en copias; no adopción ni fabricación.', commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), inicio: new Date().toISOString(), bases: [], casos: [], controles: [], notChecked: ['Hardware, encaje físico, SI/PI, EMC, arranque, estabilidad y fabricación.', 'Los cambios de valores o retirada no actualizan automáticamente el esquema.'] };
async function http(route, body, expected = 200) {
  const res = await fetch(url + route, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) } : { signal: AbortSignal.timeout(120000) });
  const datos = await res.json();
  assert.equal(res.status, expected, JSON.stringify(datos).slice(0, 800));
  return datos;
}
const referencias = {
  cm4: 'pcbqa/references/raspberry-pi/CM4IO/CM4IOv5',
  pi4: 'pcbqa/references/raspberry-pi/pi4-boardview/1.4/pi4_rev_1.4',
  propia: 'pcbqa/examples/kicad-10.0.8-sonda/A/placa',
};
const bases = {};
for (const [id, prefix] of Object.entries(referencias)) {
  const bytes = await readFile(prefix + '.kicad_pcb');
  const project = await readFile(prefix + '.kicad_pro').catch(() => null);
  const form = new FormData();
  form.set('board', new Blob([bytes]), 'entrada.kicad_pcb');
  if (project) form.set('project', new Blob([project]), 'entrada.kicad_pro');
  form.set('projectId', `ensayo-editar-${id}`); form.set('revisionId', 'base');
  const res = await fetch(url + '/api/pcbqa/runs', { method: 'POST', body: form, headers: { Origin: url }, signal: AbortSignal.timeout(120000) });
  const run = await res.json(); assert.equal(res.status, 201); assert.ok(['findings', 'no_findings'].includes(run.result), JSON.stringify(run.toolError));
  assert.equal(run.boardHash, sha(bytes));
  bases[id] = { run, prefix, originalHash: sha(bytes), texto: bytes.toString(), inventario: construirInventario(bytes.toString()) };
  const verificacionProyecto = await verificar(prefix + '.kicad_pcb', path.join(out, `base-${id}`));
  informe.bases.push({ id, runId: run.runId, boardHash: run.boardHash, rulesHash: run.rulesHash, resultado: run.result, hallazgos: run.findings.length, motor: run.engine.version, verificacionProyecto });
  console.log(`Base ${id}: ${run.result}, ${run.findings.length} hallazgos`);
  await guardar('informe.json', informe);
}
const cm4 = bases.cm4, pi4 = bases.pi4;
const ref = (b, name) => { const c = b.inventario.componentes.find(c => c.referencia === name); assert.ok(c, name); return c.id; };
const pista = bloquesPlaca(cm4.texto).hijos.find(b => b.cabeza === 'segment');
const pistaId = /\((?:uuid|tstamp)\s+"?([^\s()"]+)/.exec(pista.texto)[1];
const width = Number(/\(width ([\d.]+)/.exec(pista.texto)[1]);
const tp = cm4.inventario.componentes.find(c => /^TP/.test(c.referencia));
assert.ok(tp);
const escena = construirEscena(cm4.texto, 'CM4 IO');
const ps = escena.contornos[0], xs = ps.filter((_, i) => i % 2 === 0), ys = ps.filter((_, i) => i % 2);
const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
const poly = (pts) => ({ tipo: 'contorno_poligono', puntos: pts.map(([x, y]) => ({ x, y })) });
const casos = [
  ['01-mover-pieza', 'pi4', { tipo: 'editar_huella', componenteId: ref(pi4, 'R48'), operacion: { tipo: 'mover', dxMm: 0.5, dyMm: 0 } }],
  ['02-girar-pieza', 'pi4', { tipo: 'editar_huella', componenteId: ref(pi4, 'R48'), operacion: { tipo: 'girar', grados: 90 } }],
  ['03-cambiar-valor', 'cm4', { tipo: 'editar_huella', componenteId: ref(cm4, 'C1'), operacion: { tipo: 'valor', valor: '220n' } }],
  ['04-quitar-punto-prueba', 'cm4', { tipo: 'quitar_huella', referencia: tp.referencia }],
  ['05-mover-pista', 'cm4', { tipo: 'mover_pista', uuid: pistaId, dxMm: 0.2, dyMm: 0 }],
  ['06-ensanchar-pista', 'cm4', { tipo: 'ancho_pista', uuid: pistaId, anchoMm: width + 0.1 }],
  ['07-ajustar-contorno-cobre', 'cm4', { tipo: 'recortar_contorno', margenMm: 1 }],
  ['08-reducir-rectangulo', 'cm4', poly([[x0, y0], [x1 - 5, y0], [x1 - 5, y1], [x0, y1]])],
  ['09-achaflanar-esquinas', 'cm4', poly([[x0 + 5, y0], [x1 - 5, y0], [x1, y0 + 5], [x1, y1 - 5], [x1 - 5, y1], [x0 + 5, y1], [x0, y1 - 5], [x0, y0 + 5]])],
  ['10-agregar-muesca', 'cm4', poly([[x0, y0], [x1, y0], [x1, y1], [x0 + 25, y1], [x0 + 25, y1 - 10], [x0 + 15, y1 - 10], [x0 + 15, y1], [x0, y1]])],
];
const endpoint = '/api/agente/editar-existente';
async function editar(b, cambio) {
  const body = { baseRunId: b.run.runId, boardHash: b.run.boardHash, cambio, modo: 'previsualizar' };
  const p = await http(endpoint, body);
  assert.equal(p.propuestaHash, (await http(endpoint, body)).propuestaHash);
  const confirmacion = { ...body, modo: 'aplicar', propuestaHash: p.propuestaHash, aprobado: true };
  const r = await http(endpoint, confirmacion, 201);
  assert.equal(r.run.boardHash, p.previewHash);
  assert.notEqual(r.run.boardHash, b.run.boardHash);
  assert.equal(r.run.rulesHash, b.run.rulesHash);
  assert.equal(r.run.engine.version, b.run.engine.version);
  assert.ok(['findings', 'no_findings'].includes(r.run.result), JSON.stringify(r.run.toolError));
  const repetida = await http(endpoint, confirmacion, 201);
  assert.equal(repetida.run.runId, r.run.runId);
  const raw = await fetch(url + `/api/pcbqa/board?runId=${r.run.runId}&formato=kicad`).then(r => r.text());
  assert.equal(sha(raw), r.run.boardHash);
  const geometria = await http(`/api/pcbqa/board?runId=${r.run.runId}`);
  assert.ok(geometria.board);
  const sinContorno = b === bases.pi4 ? [101, 76, 186, 76, 186, 132, 101, 132, 101, 76] : undefined;
  const escena = construirEscena(raw, r.run.revisionLabel, sinContorno);
  assert.ok(escena.componentes.length > 0 || b === bases.propia);
  if (cambio.tipo === 'editar_huella') {
    const antes = b.inventario.componentes.find(c => c.id === cambio.componenteId);
    const despues = construirInventario(raw).componentes.find(c => c.id === cambio.componenteId);
    assert.ok(despues);
    if (cambio.operacion.tipo === 'mover') { assert.equal(despues.x, antes.x + cambio.operacion.dxMm); assert.equal(despues.y, antes.y + cambio.operacion.dyMm); }
    if (cambio.operacion.tipo === 'girar') assert.ok(Math.abs((despues.giro - antes.giro - cambio.operacion.grados) % 360) < 1e-6);
    if (cambio.operacion.tipo === 'valor') assert.equal(despues.valor, cambio.operacion.valor);
  }
  if (cambio.tipo === 'quitar_huella') assert.ok(!construirInventario(raw).componentes.some(c => c.referencia === cambio.referencia));
  if (cambio.tipo === 'contorno_poligono') {
    const coords = escena.contornos[0];
    for (const p of cambio.puntos) assert.ok(coords.some((x, i) => i % 2 === 0 && x === p.x && coords[i + 1] === p.y));
  }
  if (cambio.tipo === 'ancho_pista' || cambio.tipo === 'mover_pista') {
    const buscar = (text) => bloquesPlaca(text).hijos.find(b => b.cabeza === 'segment' && b.texto.includes(cambio.uuid)).texto;
    const a = buscar(b.texto), d = buscar(raw);
    if (cambio.tipo === 'ancho_pista') assert.equal(Number(/\(width\s+([\d.]+)/.exec(d)[1]), cambio.anchoMm);
    else for (const campo of ['start', 'end']) {
      const re = new RegExp(`\\(${campo}\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)`), p = re.exec(a), q = re.exec(d);
      assert.ok(Math.abs(Number(q[1]) - Number(p[1]) - cambio.dxMm) < 1e-6);
      assert.ok(Math.abs(Number(q[2]) - Number(p[2]) - cambio.dyMm) < 1e-6);
    }
  }
  return { r, raw, escena, body };
}
for (const [id, baseId, cambio] of casos) {
  const b = bases[baseId];
  const { r, raw, escena, body } = await editar(b, cambio);
  const dir = path.join(out, id); await mkdir(dir);
  await writeFile(path.join(dir, 'board.kicad_pcb'), raw);
  await writeFile(path.join(dir, 'resultado-api.json'), JSON.stringify(r, null, 2));
  await writeFile(path.join(dir, 'escena3d.json'), JSON.stringify(escena));
  const project = path.join(dir, 'proyecto');
  await cp(path.dirname(b.prefix), project, { recursive: true, filter: (s) => !/RPI-CM4IO-Gerber/.test(s) });
  await writeFile(path.join(project, path.basename(b.prefix) + '.kicad_pcb'), raw);
  // Proyecto completo: ERC, DRC con relleno y paridad, netlist. Se conserva separado del DRC API.
  const full = await verificar(path.join(project, path.basename(b.prefix) + '.kicad_pro'), path.join(dir, 'verificacion'));
  for (const motor of ['erc', 'drc']) assert.ok(['findings', 'no_findings'].includes(full.resultados[motor].estado), JSON.stringify(full.resultados[motor]));
  assert.equal(full.resultados.netlist.estado, 'exportado');
  const count = (s) => r.comparacion.items.filter(i => i.status === s).length;
  const c = { id, baseId, cambio, runId: r.run.runId, boardHash: r.run.boardHash, rulesHash: r.run.rulesHash, resultado: r.run.result, hallazgos: r.run.findings.length, nuevos: count('new'), resueltos: count('resolved'), metricas: r.metricas, comparacion: r.comparacion.comparable, verificacionProyecto: full, archivo: `${id}/board.kicad_pcb` };
  informe.casos.push(c);
  console.log(`${id}: ${r.run.result}; nuevos=${c.nuevos}; área=${r.metricas.despues?.areaMm2}`);
  if (id === '01-mover-pieza') {
    await http(endpoint, { ...body, modo: 'aplicar', propuestaHash: r.propuestaHash }, 400);
    await http(endpoint, { ...body, boardHash: '0'.repeat(64) }, 409);
    await http(endpoint, { ...body, modo: 'aplicar', aprobado: true, propuestaHash: '0'.repeat(64) }, 409);
    informe.controles.push('Sin aprobación, base alterada y propuesta ajena: rechazadas.');
  }
  await guardar('informe.json', informe);
}
const control = await editar(bases.propia, poly([[100, 50], [135, 50], [135, 75], [100, 75]]));
informe.controlOtraPlaca = { runId: control.r.run.runId, boardHash: control.r.run.boardHash, resultado: control.r.run.result, areaMm2: control.r.metricas.despues.areaMm2 };
await http(endpoint, { baseRunId: cm4.run.runId, boardHash: cm4.run.boardHash, modo: 'previsualizar', cambio: poly([[0, 0], [10, 10], [0, 10], [10, 0]]) }, 422);
for (const b of Object.values(bases)) assert.equal(sha(await readFile(b.prefix + '.kicad_pcb')), b.originalHash);
informe.controles.push('Diez hijas con hash distinto, reglas y versión conservadas, confirmación idempotente, 2D y escena 3D construidas.', 'PCB propia independiente editada por la misma ruta.', 'Polígono cruzado rechazado. Originales intactos.');
informe.fin = new Date().toISOString();
informe.archivos = await readdir(out);
await guardar('informe.json', informe);
console.log('Ensayo terminado:', path.join(out, 'informe.json'));
