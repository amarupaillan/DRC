import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { crearCorrida } from '@/server/runs/ejecutar';
import { dirCorrida } from '@/server/runs/almacen';
import { confirmarEdicion, prepararEdicion } from '@/huecos/panel/editar-existente';
import { locateKicadCli } from '@/server/kicad/locate';
import { repetirEnsayoPCB } from './ensayo';

describe('ensayo y edición sobre copia con KiCad real', () => {
  it('preserva fuente, exige hash/aprobación, rechaza noop y registra dos corridas de la misma revisión', async (ctx) => {
    if (!await locateKicadCli()) { ctx.skip(); return; }
    const temporal = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-asistentes-test-'));
    vi.stubEnv('PCBQA_STATE_DIR', temporal);
    try {
      const bytes = await readFile('pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb');
      const { run: base } = await crearCorrida({ board: { nombre: 'prueba.kicad_pcb', datos: bytes }, projectId: 'TEST-ASISTENTES', revisionId: 'A' });
      expect(['findings', 'no_findings']).toContain(base.result);
      const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
      const c = { tipo: 'ancho_pista', uuid: '33333333-3333-4333-8333-333333333333', anchoMm: 0.3 };
      await expect(prepararEdicion(base.runId, '0'.repeat(64), c)).rejects.toThrow(/base/);
      await expect(prepararEdicion(base.runId, base.boardHash, { ...c, anchoMm: 0.25 })).rejects.toThrow(/no cambia/);
      const p = await prepararEdicion(base.runId, base.boardHash, c);
      await expect(confirmarEdicion(base.runId, base.boardHash, c, p.propuestaHash, false)).rejects.toThrow(/aprobar/);
      await expect(confirmarEdicion(base.runId, base.boardHash, c, '0'.repeat(64), true)).rejects.toThrow(/no coincide/);
      const repetida = await repetirEnsayoPCB(base.runId, base.boardHash);
      expect(repetida.run.runId).not.toBe(base.runId);
      expect(repetida.run.revisionId).toBe(base.revisionId);
      expect(repetida.run.boardHash).toBe(base.boardHash);
      expect(repetida.run.coverage.notChecked).toEqual(expect.arrayContaining(base.coverage.notChecked));
      expect(repetida.notChecked.join(' ')).toContain('bibliotecas locales');
      expect(sha(await readFile(path.join(dirCorrida(base.runId), 'board.kicad_pcb')))).toBe(base.boardHash);
      expect(sha(bytes)).toBe(base.boardHash);
    } finally { vi.unstubAllEnvs(); await rm(temporal, { recursive: true, force: true }); }
  }, 30000);
});
