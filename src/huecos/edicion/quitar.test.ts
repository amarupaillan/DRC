import { describe, expect, it } from 'vitest';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { leerAnatomia } from './anatomia';
import { aplicarCambio, aplicarCambioHuella, Cambio } from './cambios';
import { cortaSenal, ordenarCandidatas } from '@/huecos/agente/simplificar';
import { construirInventario } from '../../../plataforma/src/kicad/inventario';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const pad = (num: string, x: number, y: number, net: [number, string] | null, tipo = 'smd rect') =>
  `(pad "${num}" ${tipo} (at ${x} ${y}) (size 1 1) (layers "F.Cu") ${net ? `(net ${net[0]} "${net[1]}") ` : ''}(uuid "${uuid()}"))`;
const huella = (lib: string, ref: string, valor: string, x: number, y: number, pads: string[]) =>
  `  (footprint "${lib}" (layer "F.Cu") (uuid "${uuid()}") (at ${x} ${y})\n    (property "Reference" "${ref}" (at 0 -2 0) (layer "F.SilkS") (uuid "${uuid()}"))\n    (property "Value" "${valor}" (at 0 2 0) (layer "F.Fab") (uuid "${uuid()}"))\n    ${pads.join('\n    ')}\n  )`;
const seg = (x1: number, y1: number, x2: number, y2: number, net: number) => `  (segment (start ${x1} ${y1}) (end ${x2} ${y2}) (width 0.25) (layer "F.Cu") (net ${net}) (uuid "${uuid()}"))`;
const R = { SIG: [1, 'SIG'], GND: [2, 'GND'], OUT: [3, 'OUT'], OUT2: [4, 'OUT2'] } as const;

const placa = [
  '(kicad_pcb (version 20241229) (generator "pcbnew")',
  '  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))',
  '  (net 0 "")', '  (net 1 "SIG")', '  (net 2 "GND")', '  (net 3 "OUT")', '  (net 4 "OUT2")',
  `  (gr_rect (start 0 0) (end 50 40) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts") (uuid "${uuid()}"))`,
  huella('Connector_PinHeader_2.54mm:PinHeader_1x02', 'J1', 'Conn_01x02', 10, 10, [pad('1', -1, 0, [...R.SIG]), pad('2', 1, 0, [...R.GND])]),
  huella('Package_SO:SOIC-8', 'U1', 'MCU', 20, 10, [pad('1', -1, 0, [...R.SIG]), pad('2', 1, 0, [...R.OUT]), pad('3', 0, 2, [...R.GND])]),
  huella('Resistor_SMD:R_0603_1608Metric', 'R1', '22', 30, 10, [pad('1', -1, 0, [...R.OUT]), pad('2', 1, 0, [...R.OUT2])]),
  huella('Connector_PinHeader_2.54mm:PinHeader_1x02', 'J2', 'Conn_01x02', 40, 10, [pad('1', -1, 0, [...R.OUT2]), pad('2', 1, 0, [...R.GND])]),
  huella('TestPoint:TestPoint_Pad_D1.0mm', 'TP1', 'TP', 15, 20, [pad('1', 0, 0, [...R.SIG])]),
  huella('MountingHole:MountingHole_3.2mm_M3', 'H1', 'MountingHole', 5, 30, [pad('', 0, 0, null, 'np_thru_hole circle')]),
  seg(9, 10, 19, 10, 1), seg(15, 10, 15, 20, 1),
  seg(21, 10, 29, 10, 3), seg(31, 10, 39, 10, 4),
  seg(11, 10, 11, 15, 2), seg(11, 15, 41, 15, 2), seg(20, 12, 20, 15, 2), seg(41, 10, 41, 15, 2),
  ')',
].join('\n');

const segmentos = (t: string) => bloquesPlaca(t).hijos.filter((h) => h.cabeza === 'segment').map((h) => /\(start ([^)]*)\) \(end ([^)]*)\)/.exec(h.texto)!.slice(1).join(' → '));

describe('quitar una pieza', () => {
  it('quita la pieza y solo la rama de cobre que le llegaba', () => {
    const r = aplicarCambio(placa, { tipo: 'quitar_huella', referencia: 'TP1' });
    expect(construirInventario(r.texto).componentes.map((c) => c.referencia)).not.toContain('TP1');
    expect(segmentos(placa).filter((s) => !segmentos(r.texto).includes(s))).toEqual(['15 10 → 15 20']);
    expect(r.descripcion).toMatch(/1 tramo/);
  });

  it('borra el cobre de las redes que quedan con un solo pad', () => {
    const r = aplicarCambio(placa, { tipo: 'quitar_huella', referencia: 'R1' });
    expect(segmentos(r.texto)).not.toContain('21 10 → 29 10');
    expect(segmentos(r.texto)).not.toContain('31 10 → 39 10');
    expect(segmentos(r.texto)).toContain('9 10 → 19 10');
  });

  it('poda el tramo a masa de un integrado sin tocar la masa común', () => {
    const r = aplicarCambio(placa, { tipo: 'quitar_huella', referencia: 'U1' });
    expect(segmentos(r.texto)).not.toContain('20 12 → 20 15');
    expect(segmentos(r.texto)).toContain('11 15 → 41 15');
  });

  it('deja el resto del archivo igual al quitar una pieza sin redes', () => {
    const r = aplicarCambio(placa, { tipo: 'quitar_huella', referencia: 'H1' });
    const sinH1 = (t: string) => bloquesPlaca(t).hijos.filter((h) => !h.texto.includes('"H1"')).map((h) => h.texto);
    expect(sinH1(r.texto)).toEqual(sinH1(placa));
  });

  it('rechaza piezas bloqueadas o inexistentes y valida la referencia', () => {
    expect(() => aplicarCambio(placa.replace('(at 5 30)', '(at 5 30) (locked yes)'), { tipo: 'quitar_huella', referencia: 'H1' })).toThrow(/bloqueada/);
    expect(() => aplicarCambio(placa, { tipo: 'quitar_huella', referencia: 'X9' })).toThrow(/No hay una pieza/);
    expect(Cambio.safeParse({ tipo: 'quitar_huella', referencia: '../x' }).success).toBe(false);
  });

  it('el editor de huella previsualiza la quita con su poda', () => {
    const id = construirInventario(placa).componentes.find((c) => c.referencia === 'R1')!.id;
    const r = aplicarCambioHuella(placa, { tipo: 'editar_huella', componenteId: id, operacion: { tipo: 'quitar' } });
    expect(r.vistaPrevia.despues).toBeNull();
    expect(r.vistaPrevia.poda).toMatchObject({ tramos: 2, redesSinCobre: ['OUT', 'OUT2'] });
  });
});

describe('anatomía y algoritmo', () => {
  const a = leerAnatomia(placa);
  const por = (ref: string) => a.piezas.find((p) => p.referencia === ref)!;

  it('clasifica el riesgo de quitar cada pieza y protege lo eléctrico por defecto', () => {
    expect(por('H1').riesgo).toBe('bajo');
    expect(por('TP1').riesgo).toBe('medio');
    expect(por('R1').riesgo).toBe('alto');
    expect(por('J1').riesgo).toBe('esencial');
    expect(a.protegidasPorDefecto).toEqual(expect.arrayContaining(['J1', 'J2', 'R1']));
    expect(a.protegidasPorDefecto).not.toContain('H1');
  });

  it('ordena las candidatas de menor a mayor riesgo y excluye las protegidas', () => {
    expect(ordenarCandidatas(a.piezas, new Set(['J1', 'J2', 'U1'])).map((p) => p.referencia)).toEqual(['H1', 'TP1', 'R1']);
  });

  it('descarta sin DRC lo que corta la señal entre dos protegidas', () => {
    const protegidas = new Set(['J1', 'U1', 'J2']);
    const cortes = cortaSenal(a.piezas, 'R1', protegidas);
    expect(cortes).toHaveLength(1);
    expect(cortes[0]).toContain('J2');
    expect(cortaSenal(a.piezas, 'TP1', protegidas)).toEqual([]);
    expect(cortaSenal(a.piezas, 'H1', protegidas)).toEqual([]);
  });
});
