import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PcbQaRun, type PcbQaRun as Run } from '@/contracts/pcbqa';
import { GET, POST } from '@/app/api/pcbqa/biblioteca/route';
import { cambiarArchivoProyecto, listarBiblioteca } from './biblioteca';
import { comparar, guardarComparacion } from './comparar';

let dir: string;
const base = JSON.parse(await readFile('pcbqa/examples/run-a-findings.json', 'utf8'));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const runDir = (id: string) => path.join(dir, 'pcbqa', 'runs', id);
async function guardarRun(n: number, cambios: Partial<Run> = {}) {
  const run = PcbQaRun.parse({ ...base, runId: `run-2026120600000${n}-aaaaaa`, projectId: 'usuario', revisionId: 'A', boardHash: 'hash-A', isSampleData: false, ...cambios });
  await mkdir(runDir(run.runId), { recursive: true });
  await Promise.all(['run.json', 'board.kicad_pcb', 'drc.json'].map((name) => writeFile(path.join(runDir(run.runId), name), name === 'run.json' ? JSON.stringify(run) : `evidencia original ${name}`)));
  return run;
}
const request = (cuerpo: unknown, origin?: string) => new Request('http://localhost/api/pcbqa/biblioteca', {
  method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost', ...(origin ? { origin } : {}) }, body: JSON.stringify(cuerpo),
});
async function evidencia() {
  const dirs = await readdir(path.join(dir, 'pcbqa', 'runs'));
  return Promise.all(dirs.sort().flatMap((id) => ['run.json', 'board.kicad_pcb', 'drc.json'].map(async (file) => sha(await readFile(path.join(runDir(id), file), 'utf8')))));
}
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-biblioteca-'));
  vi.stubEnv('PCBQA_STATE_DIR', dir);
});
afterEach(async () => { vi.unstubAllEnvs(); await rm(dir, { recursive: true, force: true }); });

describe('biblioteca reversible de proyectos', () => {
  it('agrupa revisiones y reensayos sin perder linaje ni comparaciones; archiva y restaura sin cambiar evidencia', async () => {
    const a = await guardarRun(0);
    await guardarRun(1);
    const b = await guardarRun(2, { revisionId: 'B', boardHash: 'hash-B' });
    await guardarRun(3, { checkType: 'sch_erc', startedAt: '2026-12-06T23:00:00Z' });
    await writeFile(path.join(runDir(b.runId), 'origen.json'), JSON.stringify({ padreRunId: a.runId, padreBoardHash: a.boardHash, descripcion: 'Hija', cambio: {} }));
    await guardarComparacion(comparar(a, b));
    const anterior = await evidencia();
    const index = await listarBiblioteca();
    expect(index.proyectos[0]).toMatchObject({ revisionCount: 2, runCount: 4, archivado: false, candidatoEnsayo: { valor: false }, latestRun: { checkType: 'pcb_drc' } });
    expect(index.proyectos[0].origenes[0].origen.padreRunId).toBe(a.runId);
    expect(index.proyectos[0].comparaciones).toHaveLength(1);
    const respuesta = await POST(request({ accion: 'archivar', projectId: 'usuario' }));
    expect(respuesta.status).toBe(200);
    const archivadoEn = (await respuesta.json()).proyecto.archivadoEn;
    expect((await listarBiblioteca()).proyectos).toEqual([]);
    expect((await listarBiblioteca({ estado: 'archivados' })).proyectos[0].archivadoEn).toBe(archivadoEn);
    await cambiarArchivoProyecto({ accion: 'archivar', projectId: 'usuario' });
    expect((await listarBiblioteca({ estado: 'todos' })).proyectos[0].archivadoEn).toBe(archivadoEn);
    expect((await POST(request({ accion: 'restaurar', projectId: 'usuario' }))).status).toBe(200);
    expect((await listarBiblioteca()).proyectos[0].revisiones).toHaveLength(2);
    expect(await evidencia()).toEqual(anterior);
  });

  it('incluye sesiones y CAD sin corridas; la sesión real evita clasificar sus ensayos como proyecto de ejemplo', async () => {
    const id = '3cdfbeeb-6d71-4906-b6fb-e2cabec5685a';
    const productoId = '6440def3-d66d-47ed-8e1d-24887346efe0';
    await mkdir(path.join(dir, 'disenos', id), { recursive: true });
    // Las sesiones históricas del usuario no declaraban isSampleData.
    await writeFile(path.join(dir, 'disenos', id, 'sesion.json'), JSON.stringify({ id, idea: 'GPS del usuario', actualizada: '2026-12-06T12:00:00Z', productoId }));
    await mkdir(path.join(dir, 'productos', productoId), { recursive: true });
    await writeFile(path.join(dir, 'productos', productoId, 'revision.json'), JSON.stringify({ id: productoId, sesionId: id, creada: '2026-12-06T12:00:00Z', boardHash: 'hash', isSampleData: true }));
    let proyecto = (await listarBiblioteca()).proyectos[0];
    expect(proyecto).toMatchObject({ projectId: id, latestRun: null, runCount: 0, revisionCount: 1, sesionId: id, productoActualId: productoId, isSampleData: false, candidatoEnsayo: { valor: false } });
    await cambiarArchivoProyecto({ accion: 'archivar', projectId: id });
    expect((await listarBiblioteca({ estado: 'archivados' })).proyectos).toHaveLength(1);
    await guardarRun(0, { projectId: id, isSampleData: true });
    proyecto = (await listarBiblioteca({ estado: 'todos' })).proyectos[0];
    expect(proyecto.candidatoEnsayo.valor).toBe(false);
  });

  it('rechaza traversal, acciones desconocidas, campos extra, origen externo y proyectos ausentes', async () => {
    for (const cuerpo of [
      { accion: 'archivar', projectId: '../usuario' }, { accion: 'borrar', projectId: 'usuario' },
      { accion: 'archivar', projectId: 'usuario', path: '/tmp' },
    ]) expect((await POST(request(cuerpo))).status).toBe(400);
    expect((await POST(request({ accion: 'archivar', projectId: 'ausente' }))).status).toBe(404);
    expect((await POST(request({ accion: 'archivar', projectId: 'usuario' }, 'https://otro.test'))).status).toBe(403);
    for (const query of ['?projectId=../usuario', '?estado=otro', '?estado=todos&estado=activos', '?ruta=/tmp']) {
      expect((await GET(new Request(`http://localhost/api/pcbqa/biblioteca${query}`))).status).toBe(400);
    }
    expect((await POST(new Request('http://localhost/api/pcbqa/biblioteca', { method: 'POST', headers: { 'content-type': 'application/json' }, body: ' '.repeat(4097) }))).status).toBe(413);
  });

  it('metadatos corruptos dejan el proyecto visible, avisan y bloquean la mutación sin sobrescribirlos', async () => {
    await guardarRun(0);
    await cambiarArchivoProyecto({ accion: 'archivar', projectId: 'usuario' });
    const filename = path.join(dir, 'pcbqa', 'biblioteca', `${sha('usuario')}.json`);
    await writeFile(filename, '{corrupto');
    const biblioteca = await listarBiblioteca();
    expect(biblioteca.proyectos[0].archivado).toBe(false);
    expect(biblioteca.advertencias).toHaveLength(1);
    expect((await POST(request({ accion: 'restaurar', projectId: 'usuario' }))).status).toBe(409);
    expect(await readFile(filename, 'utf8')).toBe('{corrupto');
  });

  it('actualizaciones independientes concurrentes persisten sin perder proyectos; clasifica sólo ensayos explícitos', async () => {
    await guardarRun(0, { projectId: 'test-propio' });
    await guardarRun(1, { projectId: 'ejemplo', isSampleData: true });
    await guardarRun(2, { projectId: 'real' });
    await Promise.all(['test-propio', 'ejemplo'].map((projectId) => cambiarArchivoProyecto({ accion: 'archivar', projectId })));
    const biblioteca = await listarBiblioteca({ estado: 'todos' });
    expect(biblioteca.totales).toEqual({ activos: 1, archivados: 2 });
    expect(biblioteca.proyectos.filter((p) => p.candidatoEnsayo.valor).map((p) => p.projectId).sort()).toEqual(['ejemplo', 'test-propio']);
  });

  it('conserva producto con CAD pendiente y no confunde hash ausente con una medición', async () => {
    const id = '6440def3-d66d-47ed-8e1d-24887346efe0';
    const sesionId = '3cdfbeeb-6d71-4906-b6fb-e2cabec5685a';
    await mkdir(path.join(dir, 'productos', id), { recursive: true });
    await writeFile(path.join(dir, 'productos', id, 'revision.json'), JSON.stringify({ id, sesionId, creada: '2026-12-06T12:00:00Z', boardHash: null }));
    const proyecto = (await listarBiblioteca()).proyectos[0];
    expect(proyecto).toMatchObject({ projectId: sesionId, runCount: 0, isSampleData: false, revisionCount: 1 });
    expect(proyecto.revisiones[0]).toMatchObject({ boardHash: null, revisionLabel: 'Producto · CAD pendiente' });
  });

  it('un enlace simbólico en metadatos no oculta el proyecto ni modifica el destino externo', async () => {
    await guardarRun(0);
    const externo = path.join(dir, 'ajeno.json');
    const texto = JSON.stringify({ version: 1, projectId: 'usuario', archivado: true, actualizadoEn: '2026-12-06T12:00:00Z' });
    await writeFile(externo, texto);
    await mkdir(path.join(dir, 'pcbqa', 'biblioteca'), { recursive: true });
    await symlink(externo, path.join(dir, 'pcbqa', 'biblioteca', `${sha('usuario')}.json`));
    expect((await listarBiblioteca()).proyectos[0].archivado).toBe(false);
    expect((await POST(request({ accion: 'archivar', projectId: 'usuario' }))).status).toBe(409);
    expect(await readFile(externo, 'utf8')).toBe(texto);
  });
});
