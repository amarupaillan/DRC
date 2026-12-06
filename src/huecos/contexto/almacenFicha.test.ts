import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dirFichas, guardarFicha, leerUltimaFicha } from './almacenFicha';

let dir: string;
const previo = process.env.PCBQA_STATE_DIR;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-fichas-'));
  process.env.PCBQA_STATE_DIR = dir;
});
afterEach(async () => {
  if (previo === undefined) delete process.env.PCBQA_STATE_DIR;
  else process.env.PCBQA_STATE_DIR = previo;
  await rm(dir, { recursive: true, force: true });
});

const placa = {
  modo: { opcionId: 'placa' }, placa: { opcionId: 'revision' }, objetivo: { opcionId: 'achicar' },
  meta: { opcionId: 'menos10' }, fijas: { opcionId: 'elegir', referencias: ['J1', 'U3'] },
};

describe('hueco 5 · ficha guardada', () => {
  it('sin fichas devuelve null', async () => {
    expect(await leerUltimaFicha()).toBeNull();
  });

  it('guarda una ficha completa y la vuelve a leer, reconstruida en el servidor', async () => {
    const r = await guardarFicha({ respuestas: placa, campos: [{ campo: 'inventado', valor: 1 }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(await readdir(dirFichas())).toEqual([`${r.ficha.id}.json`]);
    const leida = await leerUltimaFicha();
    expect(leida?.id).toBe(r.ficha.id);
    expect(leida?.campos.some((c) => c.campo === 'inventado')).toBe(false);
    expect(leida?.campos.find((c) => c.campo === 'mejora.meta')?.valor).toEqual({ tipo: 'reducir_area', porcentaje: 10 });
  });

  it('rechaza una entrevista incompleta o con una opción bloqueada', async () => {
    expect(await guardarFicha({ respuestas: { modo: { opcionId: 'placa' } } })).toMatchObject({ ok: false });
    const r = await guardarFicha({ respuestas: { ...placa, placa: { opcionId: 'raspberry' } } });
    expect(r.ok).toBe(false);
  });

  it('un archivo ilegible no tapa a la última ficha válida', async () => {
    const r = await guardarFicha({ respuestas: placa });
    if (!r.ok) throw new Error(r.motivo);
    await writeFile(path.join(dirFichas(), '29991231T235959Z-deadbeef.json'), '{ roto', 'utf8');
    expect((await leerUltimaFicha())?.id).toBe(r.ficha.id);
  });
});
