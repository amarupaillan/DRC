import { describe, expect, it } from 'vitest';
import { COTA_VACIA, leerAlturas, leerCota, leerEspacios } from './encaje-formulario';

describe('ficha de encaje sin datos implícitos', () => {
  it('omite desconocidos y sólo conserva un cero declarado con fuente', () => {
    expect(leerCota(COTA_VACIA, 'Holgura')).toBeUndefined();
    expect(leerCota({ min: '0', max: '0', fuente: 'Requisito mecánico R1' }, 'Holgura')).toEqual({ min: 0, max: 0, unidad: 'mm', fuente: 'Requisito mecánico R1' });
    expect(() => leerCota({ min: '0', max: '0', fuente: '' }, 'Holgura')).toThrow(/fuente/);
  });
  it('conserva intervalos decimales y rechaza cadenas ambiguas o invertidas', () => {
    expect(leerCota({ min: '1,1', max: '1.2', fuente: 'Plano A' }, 'Altura')?.min).toBe(1.1);
    for (const min of ['-1', '1mm', '1e3', 'Infinity']) expect(() => leerCota({ min, max: '2', fuente: 'Plano A' }, 'Altura')).toThrow();
    expect(() => leerCota({ min: '2', max: '1', fuente: 'Plano A' }, 'Altura')).toThrow(/intervalo/);
  });
  it('limita grupos de alturas a referencias de esta revisión y evita duplicados', () => {
    const fila = { min: '1', max: '1.2', fuente: 'Ficha U1/U2', referencias: 'U1, U2', lado: 'superior' as const };
    expect(leerAlturas([fila], ['U1', 'U2']).map(a => a.referencia)).toEqual(['U1', 'U2']);
    expect(() => leerAlturas([fila], ['U1'])).toThrow(/U2/);
    expect(() => leerAlturas([fila, fila], ['U1', 'U2'])).toThrow(/más de una vez/);
  });
  it('requiere identificación y fuente para espacios sin convertir vacío en cero', () => {
    expect(leerEspacios([{ ...COTA_VACIA, id: '', lado: 'superior', tipo: 'cable' }])).toEqual([]);
    expect(() => leerEspacios([{ min: '2', max: '3', fuente: 'Plano', id: '', lado: 'superior', tipo: 'cable' }])).toThrow(/nombre/);
  });
});
