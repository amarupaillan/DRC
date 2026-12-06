import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseBoard } from '../../../prototipo-vite/src/lib/kicad';
import { construirInventario } from '../../../plataforma/src/kicad/inventario';
import { etiquetasComponentesPCB } from './etiquetas-componentes';
const placa = readFileSync('pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb', 'utf8');
const board = parseBoard(placa, 'referencia-propia.kicad_pcb');
describe('referencias y valores extraídos del CAD', () => {
  it('identifica todas las huellas con referencia sin inventar valor ni función', () => {
    const inventario = construirInventario(placa), etiquetas = etiquetasComponentesPCB(board, inventario.componentes);
    expect(etiquetas.length).toBe(inventario.componentes.filter(c => c.referencia).length);
    for (const ref of ['R1', 'C1', 'U1']) {
      const source = inventario.componentes.find(c => c.referencia === ref)!, etiqueta = etiquetas.find(c => c.referencia === ref)!;
      expect(etiqueta).toMatchObject({ id: source.id, valor: source.valor, huella: source.huella, x: source.x, y: source.y, fuente: 'inventario_cad' });
    }
  });
  it('fallback usa el centro de todos los pads y no inventa valores ausentes', () => {
    const etiquetas = etiquetasComponentesPCB(board), e = etiquetas[0], pads = board.pads.filter(p => p.ref === e.referencia);
    const x = (Math.min(...pads.map(p => p.at.x - p.w / 2)) + Math.max(...pads.map(p => p.at.x + p.w / 2))) / 2;
    expect(e.x).toBe(x); expect(e.valor).toBeNull(); expect(e.huella).toBeNull(); expect(e.fuente).toBe('centro_pads_cad');
  });
});
