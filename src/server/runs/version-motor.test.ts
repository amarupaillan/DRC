import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { locateKicadCli } from '@/server/kicad/locate';
import { crearCorrida, versionDelReporte } from './ejecutar';

const original = process.env.PCBQA_KICAD_CLI;
afterEach(() => { if (original === undefined) delete process.env.PCBQA_KICAD_CLI; else process.env.PCBQA_KICAD_CLI = original; });

describe('versionDelReporte', () => {
  it('lee kicad_version y descarta lo que no es texto', () => {
    expect(versionDelReporte({ kicad_version: '10.0.8' })).toBe('10.0.8');
    expect(versionDelReporte({ kicad_version: 10 })).toBeNull();
    expect(versionDelReporte(null)).toBeNull();
  });
});

const real = await locateKicadCli();
describe.skipIf(!real || process.platform === 'win32')('versión del motor (#36)', () => {
  it('registra la versión del reporte aunque `kicad-cli version` diga otra', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'pcbqa-36-'));
    const envoltorio = path.join(dir, 'kicad-cli');
    // Sonda del issue: informa 9.0.0 al consultar la versión y corre el binario real para el DRC.
    writeFileSync(envoltorio, `#!/bin/sh\nif [ "$1" = version ]; then echo 9.0.0; exit 0; fi\nexec "${real}" "$@"\n`);
    chmodSync(envoltorio, 0o755);
    process.env.PCBQA_KICAD_CLI = envoltorio;
    const placa = readFileSync(path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb'));
    const { run } = await crearCorrida({ board: { nombre: 'placa.kicad_pcb', datos: placa }, projectId: 'sonda-36', revisionId: 'A', carpeta: path.join(dir, 'runs') });
    expect(run.result).toBe('findings');
    expect(run.engine.version).toMatch(/^10\./);
  }, 60_000);
});
