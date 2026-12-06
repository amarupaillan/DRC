import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { corridaDesdeReferencia } from './referencia';

const carpetas: string[] = [];
afterAll(async () => { await Promise.all(carpetas.map((c) => rm(c, { recursive: true, force: true }))); });

describe('corridaDesdeReferencia', () => {
  it('crea la corrida de la CM4 IO una vez y la reutiliza con la misma placa', async () => {
    const carpeta = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-ref-'));
    carpetas.push(carpeta);
    const a = await corridaDesdeReferencia('cm4io', carpeta);
    expect(a.creada).toBe(true);
    expect(a.run.projectId).toBe('cm4io');
    expect(a.run.revisionId).toBe('cm4io-v5');
    expect(a.run.revisionLabel).toBe('Raspberry Pi CM4 IO · original');
    expect(a.run.inputs.project?.name).toBe('CM4IOv5.kicad_pro');
    expect(a.run.isSampleData).toBe(false);
    // Sin kicad-cli la corrida es tool_error (nunca aprobada) y no se reutiliza: el reintento ejecuta de nuevo.
    if (a.run.result === 'tool_error') {
      expect(a.run.toolError).not.toBeNull();
      return;
    }
    expect(['findings', 'no_findings']).toContain(a.run.result);
    const b = await corridaDesdeReferencia('cm4io', carpeta);
    expect(b.creada).toBe(false);
    expect(b.run.runId).toBe(a.run.runId);
    expect(b.run.boardHash).toBe(a.run.boardHash);
    expect((await readdir(carpeta)).filter((d) => d.startsWith('run-'))).toHaveLength(1);
  }, 120_000);
});
