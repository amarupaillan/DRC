import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runRule } from './engine';
import { shapeDist } from './geom';
import { interpretText } from './interpreter';
import { parseBoard } from './kicad';
import { loadRuleLayer, type Check, type Rule } from './rules';

const sample = (f: string) => readFileSync(`public/samples/${f}`, 'utf8');
const board = parseBoard(sample('demo.kicad_pcb'), 'demo.kicad_pcb');
const rule = (check: Check): Rule => ({ id: 'r', title: 't', text: 't', severity: 'error', check, interp: 'declarada' });
const run = (check: Check) => runRule(board, rule(check));

describe('lector .kicad_pcb', () => {
  it('lee capas, redes y conteos de la placa de ejemplo', () => {
    expect(board.copperLayers).toEqual(['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']);
    expect(board.pads).toHaveLength(64 + 8 + 6);
    expect(board.vias).toHaveLength(9);
    expect(board.footprints).toBe(6);
    expect(board.netCount).toBe(12);
    expect(board.bbox).toEqual([0, 0, 60, 40]);
  });
  it('resuelve la red de una pista por su número', () => {
    expect(board.tracks.find((t) => t.width === 0.09)?.net).toBe('VCC_CORE');
  });
  it('gira los pads con la huella: C3 a 90° queda vertical', () => {
    const [a, b] = board.pads.filter((p) => p.ref === 'C3');
    expect(a.at.x).toBeCloseTo(24);
    expect(b.at.x).toBeCloseTo(24);
    expect(Math.abs(a.at.y - b.at.y)).toBeCloseTo(0.96);
  });
  it('rechaza un archivo que no es una placa', () => {
    expect(() => parseBoard('(kicad_sch (version 1))', 'x')).toThrow(/kicad_pcb/);
    expect(() => parseBoard('(kicad_pcb (version 1)', 'x')).toThrow(/truncado/);
  });
});

describe('geometría', () => {
  it('mide borde a borde entre cápsulas y polígonos', () => {
    const a = { pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }], r: 0.1 };
    const b = { pts: [{ x: 0, y: 0.28 }, { x: 10, y: 0.28 }], r: 0.1 };
    expect(shapeDist(a, b).d).toBeCloseTo(0.08);
    const sq = { pts: [{ x: 0, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 2 }, { x: 0, y: 2 }], r: 0 };
    expect(shapeDist(a, sq).d).toBeCloseTo(0.9);
    expect(shapeDist(sq, { pts: [{ x: 0.5, y: 1.5 }], r: 0.1 }).d).toBe(0);
  });
});

describe('motor de chequeos sobre la placa de ejemplo', () => {
  it('ancho de pista: encuentra la de 0.09 mm y nada más bajo 0.127', () => {
    const r = run({ type: 'track_width', min: 0.127 });
    expect(r.status).toBe('falla');
    expect(r.findings.map((f) => +f.measured.toFixed(3)).sort()).toEqual([0.09, 0.12]);
    expect(r.checked).toBe(board.tracks.length);
  });
  it('ancho por red: el alcance filtra', () => {
    const r = run({ type: 'track_width', min: 0.25, nets: '+3V3|+1V8|VCC_CORE' });
    expect(r.findings.every((f) => ['+3V3', '+1V8', 'VCC_CORE'].includes(f.net))).toBe(true);
    expect(r.total).toBe(2);
    expect(run({ type: 'track_width', min: 0.18, max: 0.22, nets: 'USB_*' }).status).toBe('pasa');
  });
  it('separación: detecta las dos pistas a 0.08 mm', () => {
    const r = run({ type: 'clearance', min: 0.127 });
    const pair = r.findings.find((f) => f.net === 'D0' || f.net === 'D1');
    expect(pair?.measured).toBeCloseTo(0.08);
    expect(pair?.layer).toBe('F.Cu');
  });
  it('taladro, anillo, borde, entre taladros y capas', () => {
    expect(run({ type: 'via_drill', min: 0.2 }).findings.map((f) => f.measured)).toEqual([0.15]);
    const ring = run({ type: 'annular_ring', min: 0.13 });
    expect(ring.findings.map((f) => +f.measured.toFixed(3)).sort()).toEqual([0.05, 0.1]);
    const edge = run({ type: 'edge_clearance', min: 0.3 });
    expect(edge.findings.some((f) => f.net === 'RST' && Math.abs(f.measured - 0.05) < 1e-6)).toBe(true);
    const hh = run({ type: 'hole_to_hole', min: 0.25 });
    expect(hh.findings).toHaveLength(1);
    expect(hh.findings[0].measured).toBeCloseTo(0.1);
    expect(run({ type: 'layer_count', min: 4 }).status).toBe('pasa');
    expect(run({ type: 'layer_count', min: 6 }).status).toBe('falla');
  });
  it('la placa de ejemplo solo tiene las violaciones puestas a propósito', () => {
    const fab = loadRuleLayer(sample('reglas-fabricacion.json'), 'reglas-fabricacion.json');
    expect(fab.rules.map((r) => runRule(board, r).total)).toEqual([2, 1, 1, 2, 1, 1]);
  });
  it('una regla sin chequeo no se ejecuta ni se da por buena', () => {
    const r = runRule(board, { id: 'x', title: 't', text: 't', severity: 'error', interp: 'pendiente' });
    expect(r.status).toBe('sin_interprete');
  });
});

describe('capas de reglas', () => {
  it('JSON declarado', () => {
    const l = loadRuleLayer(sample('reglas-fabricacion.json'), 'reglas-fabricacion.json');
    expect(l.rules).toHaveLength(6);
    expect(l.rules.every((r) => r.interp === 'declarada')).toBe(true);
    expect(l.rules[4].severity).toBe('warning');
  });
  it('texto libre: interpreta lo que puede y deja pendiente el resto', () => {
    const l = loadRuleLayer(sample('reglas-alimentacion.md'), 'reglas-alimentacion.md');
    expect(l.rules.map((r) => r.interp)).toEqual(['heuristica', 'heuristica', 'pendiente', 'pendiente']);
    expect(l.rules[0].check).toEqual({ type: 'track_width', min: 0.25, nets: '+3V3|+1V8|VCC_CORE' });
    expect(l.rules[1].check).toEqual({ type: 'layer_count', min: 4 });
  });
  it('.kicad_dru: condición simple sí, función de KiCad queda pendiente', () => {
    const l = loadRuleLayer(sample('reglas-usb.kicad_dru'), 'reglas-usb.kicad_dru');
    expect(l.rules[0].check).toEqual({ type: 'track_width', min: 0.18, max: 0.22, nets: 'USB_*' });
    expect(l.rules[1].interp).toBe('pendiente');
  });
  it('heurística: unidades, máximos y números dentro de nombres', () => {
    expect(interpretText('Separación mínima 6 mil entre pistas')).toEqual({ type: 'clearance', min: 6 * 0.0254 });
    expect(interpretText('Las redes VCC_1V8 llevan ancho de pista mínimo 0,3 mm')).toMatchObject({ type: 'track_width', min: 0.3 });
    expect(interpretText('Distancia del cobre al borde: 0.5mm en F.Cu')).toEqual({ type: 'edge_clearance', min: 0.5, layers: ['F.Cu'] });
    expect(interpretText('Taladro mínimo de vía 0.2 mm')).toEqual({ type: 'via_drill', min: 0.2 });
    expect(interpretText('Usar buen criterio al rutear')).toBeUndefined();
  });
});
