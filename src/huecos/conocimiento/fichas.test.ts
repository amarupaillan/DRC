import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { corridaDeLaSonda } from '../panel/prueba-datos';
import { buscarFichas, estadoBiblioteca, fichasParaHallazgo, LIMITE_FICHAS, MAPA_REGLAS, recargarBiblioteca, tieneFuente, type Ficha } from './fichas';
import { sonda } from './sonda';

/** Estas pruebas leen la biblioteca real del repo (`knowledge/`), no una copia. */

function conFuenteCompleta(f: Ficha) {
  expect(f.fuente.url, `${f.id} sin URL principal`).toMatch(/^https?:\/\//);
  expect(f.fuente.nombre.length, `${f.id} sin nombre de fuente`).toBeGreaterThan(0);
  expect(f.fuentes.some((x) => x.url)).toBe(true);
  for (const v of f.valores) expect(v.fuente.url, `${f.id}/${v.servicioId} sin fuente`).toMatch(/^https?:\/\//);
  expect(f.ruta).toMatch(/^knowledge\//);
}

describe('biblioteca knowledge/', () => {
  beforeEach(() => recargarBiblioteca());

  it('carga sin errores y casi todas las fichas traen fuente', () => {
    const e = estadoBiblioteca();
    expect(e.errores).toEqual([]);
    expect(e.fichas).toBeGreaterThan(0);
    expect(e.conFuente).toBeGreaterThan(0);
    expect(e.conFuente).toBeLessThanOrEqual(e.fichas);
    expect(e.porTipo.prueba).toBeGreaterThan(0);
  });

  it('clearance devuelve al menos una ficha, con fuente', () => {
    const fichas = fichasParaHallazgo({ ruleCode: 'clearance', message: 'Infracción de margen ( margen 0.2000 mm; real 0.1000 mm)' });
    expect(fichas.length).toBeGreaterThan(0);
    expect(fichas.length).toBeLessThanOrEqual(LIMITE_FICHAS);
    fichas.forEach(conFuenteCompleta);
    expect(fichas.map((f) => f.id)).toContain('PCB-GAP-001');
  });

  it('track_dangling de la sonda real de KiCad trae la prueba de perfil', () => {
    const fichas = fichasParaHallazgo({ ruleCode: 'track_dangling', message: 'Track has unconnected end' });
    expect(fichas.map((f) => f.id)).toContain('PCB-PROFILE-001');
  });

  it('un código desconocido, sin mensaje, devuelve vacío', () => {
    expect(fichasParaHallazgo({ ruleCode: 'codigo_que_no_existe' })).toEqual([]);
    expect(fichasParaHallazgo({ ruleCode: 'codigo_que_no_existe', message: 'zzz qqq' })).toEqual([]);
  });

  it('ninguna ficha devuelta sale sin fuente, para ningún código de la tabla', () => {
    for (const ruleCode of Object.keys(MAPA_REGLAS)) {
      for (const message of ['', 'Clearance violation (netclass Default clearance 0.2 mm; actual 0.1 mm)', 'Track has unconnected end']) {
        const fichas = fichasParaHallazgo({ ruleCode, message });
        expect(fichas.length).toBeLessThanOrEqual(LIMITE_FICHAS);
        for (const f of fichas) {
          expect(tieneFuente(f)).toBe(true);
          conFuenteCompleta(f);
        }
      }
    }
  });

  it('cada ID de la tabla existe en la biblioteca o el código está marcado sin ficha', () => {
    const conocidas = new Set<string>();
    for (const { fichas } of Object.values(MAPA_REGLAS)) fichas.forEach((id) => conocidas.add(id));
    const ids = new Set(Object.keys(MAPA_REGLAS).flatMap((c) => fichasParaHallazgo({ ruleCode: c }, 10).map((f) => f.id)));
    for (const id of conocidas) expect(ids, `la tabla nombra ${id} y la biblioteca no lo devuelve`).toContain(id);
  });
});

describe('sonda del hueco 10', () => {
  let dir: string;
  const previo = { state: process.env.PCBQA_STATE_DIR, kb: process.env.PCBQA_KNOWLEDGE_DIR };

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-conocimiento-'));
    process.env.PCBQA_STATE_DIR = dir;
    delete process.env.PCBQA_KNOWLEDGE_DIR;
    recargarBiblioteca();
  });
  afterEach(async () => {
    for (const [k, v] of [['PCBQA_STATE_DIR', previo.state], ['PCBQA_KNOWLEDGE_DIR', previo.kb]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    recargarBiblioteca();
    await rm(dir, { recursive: true, force: true });
  });

  it('sin corridas reales, se conecta con los hallazgos de la sonda real de KiCad', async () => {
    const e = await sonda();
    expect(e.tipo).toBe('conectado');
    expect(e.detalle).toContain('sonda real de KiCad');
    expect(e.detalle).toContain('clearance');
    expect(e.detalle).not.toContain('\n');
  });

  it('con una corrida real, la usa a ella', async () => {
    const run = { ...(await corridaDeLaSonda()), runId: 'r1', isSampleData: false };
    await mkdir(path.join(dir, 'pcbqa', 'runs', 'r1'), { recursive: true });
    await writeFile(path.join(dir, 'pcbqa', 'runs', 'r1', 'run.json'), JSON.stringify(run));
    const e = await sonda();
    expect(e.tipo).toBe('conectado');
    expect(e.detalle).toContain('1 corrida real');
  });

  it('si la biblioteca no carga, dice error', async () => {
    process.env.PCBQA_KNOWLEDGE_DIR = path.join(dir, 'no-existe');
    recargarBiblioteca();
    const e = await sonda();
    expect(e.tipo).toBe('error');
    expect(e.detalle).toContain('No carga la biblioteca');
  });
});

describe('total de coincidencias (#45)', () => {
  // El mensaje real de KiCad para clearance suma una ficha por texto libre a las 5 de la tabla.
  const h = { ruleCode: 'clearance', message: 'Clearance violation separación pistas fabricación margen cobre placa' };
  it('dice cuántas fichas coinciden aunque entregue menos', () => {
    const r = buscarFichas(h);
    expect(r.fichas).toHaveLength(LIMITE_FICHAS);
    expect(r.total).toBeGreaterThan(r.fichas.length);
  });
  it('fichasParaHallazgo sigue entregando las mismas fichas', () => {
    expect(fichasParaHallazgo(h).map((f) => f.id)).toEqual(buscarFichas(h).fichas.map((f) => f.id));
  });
});
