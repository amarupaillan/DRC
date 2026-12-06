import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { editarTextoExistente } from './editar-existente';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { medirTexto } from '@/huecos/metricas/medir';

const base = readFileSync('pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb', 'utf8');
const cambio = { tipo: 'contorno_poligono', puntos: [{ x: 100, y: 50 }, { x: 130, y: 50 }, { x: 130, y: 70 }, { x: 100, y: 70 }] };

describe('edición de PCB existente desde Panel', () => {
  it('produce el mismo hash al confirmar y conserva todos los bloques ajenos al contorno', () => {
    const r = editarTextoExistente(base, cambio);
    expect(editarTextoExistente(base, cambio).previewHash).toBe(r.previewHash);
    const ajenos = (s: string) => bloquesPlaca(s).hijos.filter((b) => !b.texto.includes('"Edge.Cuts"')).map((b) => b.texto);
    expect(ajenos(r.texto)).toEqual(ajenos(base));
    expect(medirTexto(r.texto, r.previewHash).areaMm2).toBe(600);
  });
  it('rechaza cruces, vértices repetidos, lados degenerados y valores no finitos', () => {
    for (const puntos of [
      [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }],
      [...cambio.puntos, cambio.puntos[0]],
      [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }],
      [{ x: 0, y: 0 }, { x: Infinity, y: 0 }, { x: 0, y: 1 }],
    ]) expect(() => editarTextoExistente(base, { ...cambio, puntos })).toThrow();
  });
  it('no borra calados interiores', () => {
    const conCalado = base.replace(/\)\s*$/, '(gr_rect (start 110 55) (end 111 56) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts")))');
    expect(() => editarTextoExistente(conCalado, cambio)).toThrow(/calados/);
  });
  it('estabiliza el recorte existente para que la aprobación sea reproducible', () => {
    const c = { tipo: 'recortar_contorno', margenMm: 1 };
    expect(editarTextoExistente(base, c).previewHash).toBe(editarTextoExistente(base, c).previewHash);
  });
  it('edita pistas KiCad 6 con tstamp sin cambiar su identificador ni el resto de bloques', () => {
    const legacy = base.replace('(uuid "33333333-3333-4333-8333-333333333333")', '(tstamp 33333333-3333-4333-8333-333333333333)');
    const r = editarTextoExistente(legacy, { tipo: 'ancho_pista', uuid: '33333333-3333-4333-8333-333333333333', anchoMm: 0.3 });
    expect(r.texto).toContain('(tstamp 33333333-3333-4333-8333-333333333333)');
    expect(r.texto.replace('(width 0.3)', '(width 0.25)')).toBe(legacy);
  });
  it('rechaza pistas bloqueadas, identificadores ambiguos, operaciones vacías y cambios de reglas', () => {
    const c = { tipo: 'ancho_pista', uuid: '33333333-3333-4333-8333-333333333333', anchoMm: 0.3 };
    const b = bloquesPlaca(base).hijos.find((b) => b.cabeza === 'segment' && b.texto.includes(c.uuid))!;
    expect(() => editarTextoExistente(base.replace(b.texto, b.texto.replace('(segment', '(segment (locked yes)')), c)).toThrow(/bloqueada/);
    expect(() => editarTextoExistente(base.replace(b.texto, b.texto + b.texto), c)).toThrow(/ambigua/);
    expect(() => editarTextoExistente(base, { ...c, anchoMm: 0.25 })).toThrow(/no cambia/);
    expect(() => editarTextoExistente(base, { tipo: 'relajar_reglas' })).toThrow();
  });
});
