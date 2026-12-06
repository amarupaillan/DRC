import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HERRAMIENTA = path.resolve(__dirname, 'herramienta.mjs');
const BLOQUES = ['modulo', 'usb-hub', 'fuente', 'entrada-dc', 'ethernet', 'hdmi', 'ic-rt9742ggj5', 'entrada-12v'];

/** Corre el constructor como lo hace crearProducto: ficha por stdin y cwd en una revisión nueva. */
function construir(ficha: object) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'herramienta-'));
  try {
    const p = spawnSync(process.execPath, [HERRAMIENTA], { cwd: dir, input: JSON.stringify(ficha), encoding: 'utf8', timeout: 60_000 });
    expect(p.status, p.stderr).toBe(0);
    return {
      ficha: JSON.parse(readFileSync(path.join(dir, 'ficha-composicion.json'), 'utf8')),
      informe: JSON.parse(readFileSync(path.join(dir, 'cad/informe.json'), 'utf8')),
    };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe('herramienta: placa compuesta desde una referencia', () => {
  const base = { tipo: 'referencia', fuente: 'cm4io', bloques: BLOQUES, anchoMm: 140, altoMm: 90 };
  it('sin agujerosMontaje la ficha del compositor va sin agujeros, como antes', () => {
    const r = construir(base);
    expect(r.ficha.contorno).toEqual({ ancho: 140, alto: 90, radio: 3, agujeros: [] });
    expect(r.informe.agujeros).toEqual([]);
  }, 60_000);
  it('con agujerosMontaje pone cuatro agujeros en las esquinas y el informe trae la poda', () => {
    const r = construir({ ...base, agujerosMontaje: { diametroMm: 2.7, margenMm: 3.5 } });
    expect(r.ficha.contorno.agujeros).toEqual([
      { x: 3.5, y: 3.5, diametro: 2.7 }, { x: 136.5, y: 3.5, diametro: 2.7 }, { x: 3.5, y: 86.5, diametro: 2.7 }, { x: 136.5, y: 86.5, diametro: 2.7 },
    ]);
    expect(r.informe.agujeros.map((a: { ref: string; huella: string }) => `${a.ref} ${a.huella}`)).toEqual(
      ['H1', 'H2', 'H3', 'H4'].map((h) => `${h} MountingHole:MountingHole_2.7mm_M2.5`));
    expect(r.informe.pistas.podadas).toBeGreaterThan(0);
    expect(r.informe.vias.podadas).toBeGreaterThan(0);
  }, 60_000);
});
