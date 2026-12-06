import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { armarPaquete } from '../contexto/paquete';
import { modeloFalso } from '../agente/modelos';
import { RespuestaAgente } from '../agente/validar';
import { corridaDeEjemplo } from '../panel/prueba-datos';
import { dirAprendizaje, guardarDecision, listarDecisiones } from './almacen';

let dir: string;
const previo = process.env.PCBQA_STATE_DIR;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-aprendizaje-'));
  process.env.PCBQA_STATE_DIR = dir;
});
afterEach(async () => {
  if (previo === undefined) delete process.env.PCBQA_STATE_DIR;
  else process.env.PCBQA_STATE_DIR = previo;
  await rm(dir, { recursive: true, force: true });
});

async function entrada() {
  const run = await corridaDeEjemplo();
  const r = armarPaquete(run, run.findings[0], { tipoPlaca: 'otra', fabricante: '', notas: '' });
  if (!r.ok) throw new Error(r.motivo);
  return { paquete: r.paquete, respuesta: RespuestaAgente.parse(await modeloFalso.responder(r.paquete)) };
}

describe('hueco 7 · aprendizaje', () => {
  it('guarda la decisión con el paquete y la respuesta, y la vuelve a leer', async () => {
    const e = await entrada();
    const d = await guardarDecision({ ...e, decision: 'rechazada', motivo: '  El par diferencial no se puede separar.  ' });
    expect(d.motivo).toBe('El par diferencial no se puede separar.');
    expect(d.isSampleData).toBe(true);
    expect(dirAprendizaje()).toBe(path.join(dir, 'pcbqa', 'aprendizaje'));
    expect(await readdir(dirAprendizaje())).toEqual([`${d.id}.json`]);

    const { decisiones, ilegibles } = await listarDecisiones({ findingId: 'violations/0' });
    expect(ilegibles).toEqual([]);
    expect(decisiones).toHaveLength(1);
    expect(decisiones[0].paquete).toEqual(e.paquete);
    expect(decisiones[0].respuesta).toEqual(e.respuesta);
    expect((await listarDecisiones({ runId: 'otra-corrida' })).decisiones).toEqual([]);
  });

  it('sin carpeta todavía devuelve vacío, y un archivo dañado se informa en vez de ocultarse', async () => {
    expect(await listarDecisiones()).toEqual({ decisiones: [], ilegibles: [] });
    const e = await entrada();
    await guardarDecision({ ...e, decision: 'aprobada', motivo: 'ok' });
    await writeFile(path.join(dirAprendizaje(), '20261205T000000Z-deadbeef.json'), '{ roto');
    const l = await listarDecisiones();
    expect(l.decisiones).toHaveLength(1);
    expect(l.ilegibles).toEqual(['20261205T000000Z-deadbeef.json']);
  });

  it('no guarda una decisión sin motivo', async () => {
    const e = await entrada();
    await expect(guardarDecision({ ...e, decision: 'aprobada', motivo: '   ' })).rejects.toThrow();
  });
});
