import { describe, expect, it } from 'vitest';
import { comprobarCorridaProducto, corridaExacta, enlaceAgentes, seleccionAgentes } from './agentes-seleccion';
import type { PcbQaRun } from '@/contracts/pcbqa';

describe('identidad del sector de agentes', () => {
  it('rechaza enlaces ambiguos o repetidos en lugar de escoger una revisión', () => {
    expect(seleccionAgentes({ runId: 'a', productoId: 'b' })).toBeNull();
    expect(seleccionAgentes({ runId: ['a', 'b'] })).toBeNull();
    expect(seleccionAgentes({})).toBeNull();
    expect(seleccionAgentes({ productoId: 'b' })).toEqual({ productoId: 'b' });
  });
  it('conserva la selección y el propósito en el enlace', () => {
    const url = new URL(enlaceAgentes({ runId: 'run a' }, 'arreglar'), 'http://localhost');
    expect(url.searchParams.get('runId')).toBe('run a');
    expect(url.searchParams.get('modo')).toBe('arreglar');
    expect(url.searchParams.has('productoId')).toBe(false);
  });
  it('no reemplaza una corrida ausente ni acepta duplicados', () => {
    expect(() => corridaExacta([{ runId: 'otra' }], 'base')).toThrow('No se abrió otra');
    expect(() => corridaExacta([{ runId: 'base' }, { runId: 'base' }], 'base')).toThrow('inequívoca');
  });
  it('rechaza evidencia de otro hash o de otra revisión del producto', () => {
    const run = { revisionId: 'p', boardHash: 'a', checkType: 'pcb_drc' } as PcbQaRun;
    expect(comprobarCorridaProducto(run, 'p', 'a')).toBe(run);
    expect(() => comprobarCorridaProducto(run, 'p', 'b')).toThrow('no coincide');
    expect(() => comprobarCorridaProducto(run, 'otra', 'a')).toThrow('no coincide');
    expect(comprobarCorridaProducto(null, 'p', 'a')).toBeNull();
  });
});
