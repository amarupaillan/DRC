import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { inventariarCopia } from '@/server/runs/inventario';
import { construirInventario, type ComponenteInventario } from '../../../plataforma/src/kicad/inventario';
import { parseBoard } from '../../../prototipo-vite/src/lib/kicad';
import { aplicarCambioHuella, EdicionImposible, type CambioHuella } from './cambios';

/** Placa real de la Raspberry Pi CM4 IO, formato KiCad 5.99 (version 20211014). */
const ARCHIVO = path.join(process.cwd(), 'pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb');
const placa = readFileSync(ARCHIVO, 'utf8');
const inventario = construirInventario(placa);
const bloques = bloquesPlaca(placa).hijos.filter((h) => h.cabeza === 'footprint' || h.cabeza === 'module');
const bloqueado = (i: number) => /^\((?:footprint|module)\s+"[^"]*"\s+locked\b/.test(bloques[i].texto)
  || /\(locked(?:\s+yes)?\)/.test(bloques[i].texto.slice(0, 400));

function elegir(filtro: (c: ComponenteInventario, i: number) => boolean): { c: ComponenteInventario; i: number } {
  const i = inventario.componentes.findIndex((c, i) => !bloqueado(i) && filtro(c, i));
  if (i < 0) throw new Error('No hay pieza que cumpla el filtro.');
  return { c: inventario.componentes[i], i };
}

const piezas = {
  pasiva: elegir((c) => /^[RC]\d+$/.test(c.referencia ?? '') && /0402|0603/.test(c.huella) && c.pads.some((p) => p.red)),
  conector: elegir((c) => /^J\d+$/.test(c.referencia ?? '') && c.capa === 'F.Cu'),
  caraB: elegir((c) => c.capa === 'B.Cu' && Boolean(c.referencia)),
};

/** Lo que queda fuera del bloque de la huella es byte a byte igual. */
function soloCambiaBloque(nuevo: string, i: number) {
  const b = bloques[i];
  expect(nuevo.slice(0, b.inicio)).toBe(placa.slice(0, b.inicio));
  expect(nuevo.slice(nuevo.length - (placa.length - b.fin))).toBe(placa.slice(b.fin));
  expect(nuevo.slice(b.inicio, nuevo.length - (placa.length - b.fin))).not.toBe(b.texto);
}

describe('CM4 IO (KiCad 5.99) · inventario', () => {
  it('lee todas las huellas con referencia e ids únicos', () => {
    const { componentes } = inventario;
    const conRef = componentes.filter((c) => c.referencia).length;
    const ids = new Set(componentes.map((c) => c.id));
    console.info(`[cm4io] componentes=${componentes.length} conReferencia=${conRef} idsUnicos=${ids.size} caraB=${componentes.filter((c) => c.capa === 'B.Cu').length} bloqueadas=${bloques.filter((_, i) => bloqueado(i)).length}`);
    console.info(`[cm4io] piezas: ${Object.entries(piezas).map(([k, { c }]) => `${k}=${c.referencia} ${c.huella} (${c.x}, ${c.y}) giro ${c.giro} valor ${c.valor}`).join(' | ')}`);
    expect(componentes.length).toBe(bloques.length);
    expect(componentes.length).toBeGreaterThan(100);
    expect(ids.size).toBe(componentes.length);
    expect(conRef).toBe(componentes.length);
    expect(componentes.every((c) => c.valor !== null)).toBe(true);
  });

  it('la ruta de inventario (inventariarCopia) acepta el archivo y su hash', () => {
    const buf = readFileSync(ARCHIVO);
    const r = inventariarCopia(buf);
    expect(r?.componentes.length).toBe(inventario.componentes.length);
    expect(Object.keys(r?.clasificacion ?? {}).length).toBeGreaterThan(0);
  });

  it('parseBoard lee el original', () => {
    const b = parseBoard(placa, 'CM4IOv5.kicad_pcb');
    expect(b.pads.length).toBeGreaterThan(0);
  });
});

describe.each(Object.entries(piezas))('CM4 IO · editar_huella sobre %s', (_nombre, { c, i }) => {
  const editar = (operacion: CambioHuella['operacion']) => aplicarCambioHuella(placa, { tipo: 'editar_huella', componenteId: c.id, operacion });
  const tras = (texto: string) => construirInventario(texto).componentes.find((x) => x.id === c.id);

  it('mover 1, -1 mm', () => {
    const r = editar({ tipo: 'mover', dxMm: 1, dyMm: -1 });
    soloCambiaBloque(r.texto, i);
    const d = tras(r.texto)!;
    expect(d.x).toBeCloseTo(c.x + 1, 6);
    expect(d.y).toBeCloseTo(c.y - 1, 6);
    expect(d.giro).toBe(c.giro);
    expect(d.pads.map((p) => p.red)).toEqual(c.pads.map((p) => p.red));
    expect(d.pads[0].x - c.pads[0].x).toBeCloseTo(1, 6);
    expect(parseBoard(r.texto, 'x.kicad_pcb').pads.length).toBe(parseBoard(placa, 'x.kicad_pcb').pads.length);
    console.info(`[cm4io] ${c.referencia} mover: (${c.x}, ${c.y}) -> (${d.x}, ${d.y})`);
  });

  it('girar 90°', () => {
    const r = editar({ tipo: 'girar', grados: 90 });
    soloCambiaBloque(r.texto, i);
    const d = tras(r.texto)!;
    const esperado = ((c.giro + 90 + 180) % 360 + 360) % 360 - 180;
    expect(((d.giro - esperado) % 360 + 360) % 360).toBe(0);
    expect(d.x).toBeCloseTo(c.x, 6);
    expect(d.y).toBeCloseTo(c.y, 6);
    expect(parseBoard(r.texto, 'x.kicad_pcb').pads.length).toBe(parseBoard(placa, 'x.kicad_pcb').pads.length);
    console.info(`[cm4io] ${c.referencia} girar: ${c.giro} -> ${d.giro}`);
  });

  it('valor', () => {
    const r = editar({ tipo: 'valor', valor: 'PRUEBA 10k' });
    soloCambiaBloque(r.texto, i);
    const d = tras(r.texto)!;
    expect(d.valor).toBe('PRUEBA 10k');
    expect(d.referencia).toBe(c.referencia);
    expect(parseBoard(r.texto, 'x.kicad_pcb').pads.length).toBe(parseBoard(placa, 'x.kicad_pcb').pads.length);
    console.info(`[cm4io] ${c.referencia} valor: ${c.valor} -> ${d.valor}`);
  });

  it('quitar', () => {
    const r = editar({ tipo: 'quitar' });
    const despues = construirInventario(r.texto);
    expect(despues.componentes.length).toBe(inventario.componentes.length - 1);
    expect(despues.componentes.some((x) => x.id === c.id)).toBe(false);
    // El resto de huellas sigue byte a byte igual.
    const resto = bloquesPlaca(r.texto).hijos.filter((h) => h.cabeza === 'footprint').map((h) => h.texto);
    expect(resto).toEqual(bloques.filter((_, j) => j !== i).map((b) => b.texto));
    expect(r.texto.slice(0, bloques[0].inicio)).toBe(placa.slice(0, bloques[0].inicio));
    const pb = parseBoard(r.texto, 'x.kicad_pcb');
    expect(pb.pads.length).toBe(parseBoard(placa, 'x.kicad_pcb').pads.length - c.pads.length);
    console.info(`[cm4io] ${c.referencia} quitar: poda=${JSON.stringify(r.vistaPrevia.poda)}`);
  }, 15_000); // Recorre el CAD completo varias veces; conserva todas las comprobaciones bajo carga.
});

describe('CM4 IO · huella bloqueada', () => {
  it('rechaza mover una huella con `locked` de KiCad 5.99', () => {
    const i = bloques.findIndex((_, j) => bloqueado(j));
    const c = inventario.componentes[i];
    expect(() => aplicarCambioHuella(placa, { tipo: 'editar_huella', componenteId: c.id, operacion: { tipo: 'mover', dxMm: 1, dyMm: 0 } })).toThrow(EdicionImposible);
    expect(() => aplicarCambioHuella(placa, { tipo: 'editar_huella', componenteId: c.id, operacion: { tipo: 'quitar' } })).toThrow(EdicionImposible);
  });
});
