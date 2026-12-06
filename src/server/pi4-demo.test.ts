import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { archivoPi4, leerPi4, limitesPi4, moverPiezaPi4 } from './pi4-demo';

describe('demo de edición de la Pi 4', () => {
  let dir: string;
  const previo = process.env.PCBQA_STATE_DIR;
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'pi4-demo-')); process.env.PCBQA_STATE_DIR = dir; });
  afterEach(() => {
    if (previo === undefined) delete process.env.PCBQA_STATE_DIR; else process.env.PCBQA_STATE_DIR = previo;
    rmSync(dir, { recursive: true, force: true });
  });

  it('mueve J8 en una copia nombrada por su hash y deja intacto el original', () => {
    const original = readFileSync(archivoPi4(), 'utf8');
    const [x0, y0] = limitesPi4();
    const cambio = moverPiezaPi4('J8', x0 + 9, y0 + 5);
    expect(cambio).toMatchObject({ ref: 'J8', despues: { x: x0 + 9, y: y0 + 5 }, drc: 'not_executed' });
    expect(cambio.antes).not.toEqual(cambio.despues);
    const copia = leerPi4(cambio.revision);
    expect(createHash('sha256').update(copia).digest('hex')).toBe(cambio.revision);
    expect(archivoPi4(cambio.revision).startsWith(dir)).toBe(true);
    expect(readFileSync(archivoPi4(), 'utf8')).toBe(original);
    expect(copia).not.toBe(original);
  });

  it('rechaza referencias inexistentes y revisiones que no son un hash', () => {
    expect(() => moverPiezaPi4('NOEXISTE', 120, 90)).toThrow('Referencia inexistente');
    expect(() => archivoPi4('../../etc/passwd')).toThrow('Revisión inválida');
  });
});
