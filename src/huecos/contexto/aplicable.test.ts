/**
 * #30 · Lo que la persona acepta tiene que poder aplicarse. Antes, el chat aceptaba una acción del
 * catálogo que luego fallaba al crear la copia (422) y quedaba muerta; el planificador podía ofrecer
 * «ajustar el borde» en una placa donde ese cambio no se puede hacer.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PcbQaRun, type PcbQaFinding } from '@/contracts/pcbqa';
import { planearHallazgo } from '@/huecos/agente/acciones';
import { aplicarCambio, EdicionImposible } from '@/huecos/edicion/cambios';
import { armarContextoChat, validarAcciones } from './chat';

const placa = readFileSync(path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb'), 'utf8');
const sinCobre = placa.split('\n').filter((l) => !/^\s*\(segment /.test(l)).join('\n');
const SIG_B = '33333333-3333-4333-8333-333333333333';
const run = PcbQaRun.parse({ ...JSON.parse(readFileSync(path.join(process.cwd(), 'pcbqa/examples/run-a-findings.json'), 'utf8')), isSampleData: false });

describe('#30 · aceptar solo lo que se puede aplicar', () => {
  it('recorrido de la auditoría: una acción válida por forma pero imposible en la placa ya no llega a la persona', () => {
    const recorte = { tipo: 'recortar_contorno', margenMm: 1, motivo: 'ajustar el borde' };
    // Es un cambio del catálogo, pero sobre esta placa falla al aplicarse.
    expect(() => aplicarCambio(sinCobre, { tipo: 'recortar_contorno', margenMm: 1 })).toThrow(EdicionImposible);
    const ctx = armarContextoChat(run, sinCobre, null, { adjuntos: [], seleccionado: null });
    const r = validarAcciones([recorte], sinCobre, ctx);
    expect(r.acciones).toHaveLength(0);
    expect(r.descartadas[0]).toMatch(/no se puede aplicar a esta revisión.*no tiene cobre/);
  });

  it('todo lo que pasa la validación se aplica sin error a la misma placa', () => {
    const ctx = { ...armarContextoChat(run, placa, null, { adjuntos: [], seleccionado: null }), pistasImplicadas: [{ uuid: SIG_B, tipo: 'segment', inicio: null, fin: null, anchoMm: 0.25, capa: 'F.Cu' }] };
    const r = validarAcciones([
      { tipo: 'recortar_contorno', margenMm: 1, motivo: 'a' },
      { tipo: 'mover_pista', uuid: SIG_B, dxMm: 0, dyMm: 0.15, motivo: 'b' },
    ], placa, ctx);
    expect(r.acciones).toHaveLength(2);
    for (const a of r.acciones) expect(() => aplicarCambio(placa, a.cambio)).not.toThrow();
  });

  it('el planificador no ofrece «ajustar el borde» donde no se puede, y dice por qué', () => {
    const f: PcbQaFinding = { ...run.findings[0], ruleCode: 'copper_edge_clearance', message: 'Board edge clearance violation (clearance 0.5000 mm; actual 0.2000 mm)', items: [] };
    expect(planearHallazgo(f, placa).acciones.map((a) => a.cambio.tipo)).toContain('recortar_contorno');
    const p = planearHallazgo(f, sinCobre);
    expect(p.acciones).toHaveLength(0);
    expect(p.sinArreglo).toMatch(/no se puede aplicar a esta placa.*no tiene cobre/);
  });
});
