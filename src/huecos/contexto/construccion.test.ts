import { describe, expect, it } from 'vitest';
import { ConstruccionDiseno } from './construccion';

const base = { tipo: 'referencia', fuente: 'cm4io', bloques: ['modulo', 'hdmi'], anchoMm: 140, altoMm: 90 } as const;

describe('ConstruccionDiseno: agujeros de montaje', () => {
  it('sin el campo, la ficha de referencia sigue siendo válida (placa sin agujeros)', () => {
    expect(ConstruccionDiseno.parse(base)).toEqual(base);
  });
  it('acepta cuatro agujeros M2.5 a 3,5 mm de los bordes', () => {
    const f = ConstruccionDiseno.parse({ ...base, agujerosMontaje: { diametroMm: 2.7, margenMm: 3.5 } });
    expect(f.tipo === 'referencia' && f.agujerosMontaje).toEqual({ diametroMm: 2.7, margenMm: 3.5 });
  });
  it('rechaza un agujero que no cabe dentro de la placa y campos extra', () => {
    expect(ConstruccionDiseno.safeParse({ ...base, agujerosMontaje: { diametroMm: 6, margenMm: 2 } }).success).toBe(false);
    expect(ConstruccionDiseno.safeParse({ ...base, agujerosMontaje: { diametroMm: 2.7, margenMm: 3.5, x: 1 } }).success).toBe(false);
    expect(ConstruccionDiseno.safeParse({ ...base, agujerosMontaje: { diametroMm: 0, margenMm: 3.5 } }).success).toBe(false);
  });
  it('la receta de producto no admite el campo', () => {
    const producto = { tipo: 'producto', receta: 'gps-usb', anchoMm: 80, altoMm: 60, controlExterno: false, descripcion: 'x' };
    expect(ConstruccionDiseno.safeParse(producto).success).toBe(true);
    expect(ConstruccionDiseno.safeParse({ ...producto, agujerosMontaje: { diametroMm: 2.7, margenMm: 3.5 } }).success).toBe(false);
  });
});
