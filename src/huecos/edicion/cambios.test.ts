import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PcbQaRun } from '@/contracts/pcbqa';
import { armarContextoChat, validarAcciones } from '@/huecos/contexto/chat';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { aplicarCambio, Cambio, EdicionImposible } from './cambios';

const placa = readFileSync(path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb'), 'utf8');
const SIG_B = '33333333-3333-4333-8333-333333333333';
const segmentos = (t: string) => bloquesPlaca(t).hijos.filter((b) => b.cabeza === 'segment').map((b) => b.texto);

describe('aplicarCambio', () => {
  it('mover_pista desplaza solo esa pista y deja el resto igual', () => {
    const r = aplicarCambio(placa, { tipo: 'mover_pista', uuid: SIG_B, dxMm: 0, dyMm: 0.65 });
    const [a, b] = segmentos(r.texto);
    expect(a).toBe(segmentos(placa)[0]);
    expect(b).toContain('(start 105 61)');
    expect(b).toContain('(end 125 61)');
    expect(r.descripcion).toContain('SIG_B');
    expect(r.texto.replace(b, '')).toBe(placa.replace(segmentos(placa)[1], ''));
  });
  it('ancho_pista cambia solo el ancho', () => {
    const r = aplicarCambio(placa, { tipo: 'ancho_pista', uuid: SIG_B, anchoMm: 0.15 });
    expect(segmentos(r.texto)[1]).toContain('(width 0.15)');
    expect(segmentos(r.texto)[0]).toContain('(width 0.25)');
  });
  it('una pista o huella que no existe es un error literal', () => {
    expect(() => aplicarCambio(placa, { tipo: 'mover_pista', uuid: '00000000-0000-4000-8000-000000000000', dxMm: 1, dyMm: 0 })).toThrow(EdicionImposible);
    expect(() => aplicarCambio(placa, { tipo: 'mover_huella', referencia: 'U99', dxMm: 1, dyMm: 0 })).toThrow(/U99/);
  });
  it('el esquema rechaza valores fuera de rango', () => {
    expect(Cambio.safeParse({ tipo: 'mover_pista', uuid: SIG_B, dxMm: 500, dyMm: 0 }).success).toBe(false);
    expect(Cambio.safeParse({ tipo: 'relajar_regla' }).success).toBe(false);
  });
});

describe('validarAcciones del agente', () => {
  const run = PcbQaRun.parse({ ...JSON.parse(readFileSync(path.join(process.cwd(), 'pcbqa/examples/run-a-findings.json'), 'utf8')), isSampleData: false });
  // El hallazgo de ejemplo nombra pistas por uuid; se usan las de la placa A para el paquete.
  const ctx = { ...armarContextoChat(run, placa, null, { adjuntos: [], seleccionado: null }), pistasImplicadas: [{ uuid: SIG_B, tipo: 'segment', inicio: null, fin: null, anchoMm: 0.25, capa: 'F.Cu' }] };
  it('deja pasar lo que está en el paquete y descarta lo inventado o fuera del catálogo', () => {
    const r = validarAcciones([
      { tipo: 'mover_pista', uuid: SIG_B, dxMm: 0, dyMm: 0.15, motivo: 'resuelve violations/0' },
      { tipo: 'mover_pista', uuid: '99999999-9999-4999-8999-999999999999', dxMm: 0, dyMm: 1, motivo: 'inventada' },
      { tipo: 'excluir_regla', motivo: 'no' },
    ], placa, ctx);
    expect(r.acciones).toHaveLength(1);
    expect(r.acciones[0].cambio).toMatchObject({ tipo: 'mover_pista', uuid: SIG_B });
    expect(r.descartadas).toHaveLength(2);
  });
  it('rechaza el uuid de algo que no es una pista (por ejemplo, el contorno)', () => {
    const contorno = '11111111-1111-4111-8111-111111111111';
    const r = validarAcciones([{ tipo: 'ancho_pista', uuid: contorno, anchoMm: 0.3, motivo: 'x' }], placa, { ...ctx, pistasImplicadas: [...ctx.pistasImplicadas, { uuid: contorno, tipo: 'segment', inicio: null, fin: null, anchoMm: 0.1, capa: 'Edge.Cuts' }] });
    expect(r.acciones).toHaveLength(0);
    expect(r.descartadas[0]).toMatch(/no es una pista/);
  });
  it('rechaza una pista real que no está en el paquete', () => {
    const r = validarAcciones([{ tipo: 'mover_pista', uuid: '22222222-2222-4222-8222-222222222222', dxMm: 0, dyMm: 1, motivo: 'x' }], placa, ctx);
    expect(r.descartadas[0]).toMatch(/no está entre las pistas del contexto/);
  });
});
