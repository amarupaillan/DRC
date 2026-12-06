import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { prepararModelos, ARGV_MODELOS } from './modelos-nativos';

describe('modelos nativos para cualquier revisión', () => {
  it('resuelve macros KiCad antiguas con la biblioteca instalada y conserva la transformada', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'drc-modelos-'));
    try {
      await mkdir(path.join(dir, 'Resistor_SMD.3dshapes'));
      await writeFile(path.join(dir, 'Resistor_SMD.3dshapes/R_0402.step'), 'modelo de control');
      const r = await prepararModelos('(kicad_pcb (footprint "R" (at 10 12 90) (model "${KICAD6_3DMODEL_DIR}/Resistor_SMD.3dshapes/R_0402.wrl" (offset (xyz 0 0 1)) (scale (xyz 1 1 1)))))', dir);
      expect(r.fuentes).toHaveLength(1);
      expect(r.texto).toContain('R_0402.step');
      expect(r.texto).toContain('(offset (xyz 0 0 1))');
      expect(r.texto).toContain('(at 10 12 90)');
      expect(ARGV_MODELOS).toContain('--no-board-body');
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('no exporta rutas arbitrarias, escapes relativos ni enlaces fuera de la biblioteca', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'drc-rutas-modelo-'));
    try {
      const lib = path.join(dir, 'lib'); await mkdir(lib);
      await writeFile(path.join(dir, 'privado.step'), 'no debe leerse');
      await symlink(path.join(dir, 'privado.step'), path.join(lib, 'escape.step'));
      const r = await prepararModelos(`(kicad_pcb (footprint "F"
        (model "${dir}/privado.step")
        (model "\${KICAD10_3DMODEL_DIR}/../privado.step")
        (model "\${KICAD10_3DMODEL_DIR}/escape.step")))`, lib);
      expect(r.fuentes).toHaveLength(0);
      expect(r.omitidos).toBe(3);
      expect(r.texto).not.toContain('(model');
      expect(await readFile(path.join(dir, 'privado.step'), 'utf8')).toBe('no debe leerse');
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
