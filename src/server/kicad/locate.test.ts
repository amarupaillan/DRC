import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { crearCorrida } from '@/server/runs/ejecutar';
import { kicadCliStatus, locateKicadCli } from './locate';

const original = process.env.PCBQA_KICAD_CLI;
afterEach(() => { if (original === undefined) delete process.env.PCBQA_KICAD_CLI; else process.env.PCBQA_KICAD_CLI = original; });

const encontrado = await locateKicadCli();
const estado = await kicadCliStatus();
describe.skipIf(!encontrado || !estado.available)('PCBQA_KICAD_CLI relativo (#46)', () => {
  it('se resuelve a ruta absoluta y la corrida ejecuta el motor desde su carpeta', async () => {
    process.env.PCBQA_KICAD_CLI = path.relative(process.cwd(), encontrado!);
    expect(path.isAbsolute(process.env.PCBQA_KICAD_CLI)).toBe(false);
    expect(path.isAbsolute((await locateKicadCli())!)).toBe(true);
    const placa = readFileSync(path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb'));
    const { run } = await crearCorrida({ board: { nombre: 'placa.kicad_pcb', datos: placa }, projectId: 'sonda-46', revisionId: 'A', carpeta: mkdtempSync(path.join(os.tmpdir(), 'pcbqa-46-')) });
    expect(run.toolError).toBeNull();
    expect(run.result).toBe('findings');
  }, 60_000);
});
