import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { canonizarInstancias, copiarProyectoCanonico } from '../../../pcbqa/scripts/proyecto-canonico.mjs';

describe('copia canónica de proyectos externos', () => {
  it('renombra solamente el proyecto de instancias sin reserializar símbolos ni propiedades', () => {
    const src = '(kicad_sch (property "Texto" "(project old)") (project "old") (symbol (instances (project "old" (path "/uuid" (reference "R1"))))) (sheet (instances (project "other" (path "/a")))))';
    const c = canonizarInstancias(src, 'old');
    expect(c.cambios).toHaveLength(1);
    expect(c.texto).toBe(src.replace('(project "old" (path', '(project "board" (path'));
    expect(c.texto).toContain('(reference "R1")');
  });
  it('respeta nombres escapados y conserva una segunda pasada sin cambios', () => {
    const src = '(kicad_sch (instances (project "a\\\"b" (path "x"))))';
    const c = canonizarInstancias(src, 'a"b');
    expect(c.cambios).toHaveLength(1);
    expect(canonizarInstancias(c.texto, 'a"b').texto).toBe(c.texto);
  });
  it('rechaza archivos truncados en lugar de producir una copia incompleta', () => {
    expect(() => canonizarInstancias('(kicad_sch (instances (project "old")', 'old')).toThrow('paréntesis');
    expect(() => canonizarInstancias('(kicad_sch (instances (project "old)))', 'old')).toThrow('cadena');
  });
  async function proyecto(prueba: (dir: string, fuente: string) => Promise<void>) {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'drc-importacion-')), fuente = path.join(dir, 'fuente');
    await mkdir(fuente);
    await Promise.all([writeFile(path.join(fuente, 'original.kicad_pro'), '{}'), writeFile(path.join(fuente, 'original.kicad_pcb'), '(kicad_pcb)'), writeFile(path.join(fuente, 'original.kicad_sch'), '(kicad_sch)')]);
    try { await prueba(dir, fuente); } finally { await rm(dir, { recursive: true, force: true }); }
  }
  it('rechaza ciclos de hojas antes de registrar una corrida', async () => {
    await proyecto(async (dir, fuente) => {
      await writeFile(path.join(fuente, 'original.kicad_sch'), '(kicad_sch (sheet (property "Sheetfile" "hija.kicad_sch")))');
      await writeFile(path.join(fuente, 'hija.kicad_sch'), '(kicad_sch (sheet (property "Sheetfile" "board.kicad_sch")))');
      await expect(copiarProyectoCanonico(path.join(fuente, 'original.kicad_pro'), path.join(dir, 'copia'))).rejects.toThrow('referencia circular');
    });
  });
  it('rechaza hojas externas y enlaces simbólicos sin copiarlos', async () => {
    await proyecto(async (dir, fuente) => {
      await writeFile(path.join(fuente, 'original.kicad_sch'), '(kicad_sch (sheet (property "Sheetfile" "../secreto.kicad_sch")))');
      await expect(copiarProyectoCanonico(path.join(fuente, 'original.kicad_pro'), path.join(dir, 'copia'))).rejects.toThrow('fuera del proyecto');
      await symlink(path.join(fuente, 'original.kicad_pro'), path.join(fuente, 'enlace.kicad_pro'));
      await expect(copiarProyectoCanonico(path.join(fuente, 'original.kicad_pro'), path.join(dir, 'copia2'))).rejects.toThrow('enlace simbólico');
    });
  });
  it('conserva PCB y fuente byte por byte al normalizar las instancias', async () => {
    await proyecto(async (dir, fuente) => {
      const esquema = '(kicad_sch (instances (project "original" (path "/abc" (reference "R1")))))';
      await writeFile(path.join(fuente, 'original.kicad_sch'), esquema);
      await copiarProyectoCanonico(path.join(fuente, 'original.kicad_pro'), path.join(dir, 'copia'));
      expect(await readFile(path.join(fuente, 'original.kicad_sch'), 'utf8')).toBe(esquema);
      expect(await readFile(path.join(dir, 'copia/cad/board.kicad_pcb'), 'utf8')).toBe('(kicad_pcb)');
      expect(await readFile(path.join(dir, 'copia/cad/board.kicad_sch'), 'utf8')).toContain('(project "board"');
    });
  });
});
