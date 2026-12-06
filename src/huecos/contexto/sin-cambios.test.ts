/**
 * #41 · No se crea una hija idéntica a la madre. Un cambio que deja la placa igual (el mismo ancho,
 * un desplazamiento cero, una propuesta con la misma ficha) no se ofrece ni se aplica.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PcbQaRun, type PcbQaFinding } from '@/contracts/pcbqa';
import { planearHallazgo } from '@/huecos/agente/acciones';
import { aplicarCambio } from '@/huecos/edicion/cambios';
import { armarContextoChat, validarAcciones } from './chat';
import { EJEMPLO_LAB, propuestaSinCambios, type RevisionLab } from './laboratorio';

const placa = readFileSync(path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb'), 'utf8');
const SIG_B = '33333333-3333-4333-8333-333333333333';
const run = PcbQaRun.parse({ ...JSON.parse(readFileSync(path.join(process.cwd(), 'pcbqa/examples/run-a-findings.json'), 'utf8')), isSampleData: false });
const ctx = { ...armarContextoChat(run, placa, null, { adjuntos: [], seleccionado: null }), pistasImplicadas: [{ uuid: SIG_B, tipo: 'segment', inicio: null, fin: null, anchoMm: 0.25, capa: 'F.Cu' }] };

describe('#41 · sin hija idéntica a la madre', () => {
  it('recorrido de la auditoría: volver a fijar un valor a su origen deja la placa igual y ya no se acepta', () => {
    const mismoAncho = { tipo: 'ancho_pista' as const, uuid: SIG_B, anchoMm: 0.25 };
    expect(aplicarCambio(placa, mismoAncho).texto).toBe(placa);
    const r = validarAcciones([{ ...mismoAncho, motivo: 'x' }, { tipo: 'mover_pista', uuid: SIG_B, dxMm: 0, dyMm: 0, motivo: 'y' }], placa, ctx);
    expect(r.acciones).toHaveLength(0);
    expect(r.descartadas).toHaveLength(2);
    for (const d of r.descartadas) expect(d).toMatch(/no cambia la placa/);
  });
  it('un cambio real sigue pasando', () => {
    expect(validarAcciones([{ tipo: 'ancho_pista', uuid: SIG_B, anchoMm: 0.3, motivo: 'x' }], placa, ctx).acciones).toHaveLength(1);
  });
  it('el planificador no propone el ancho que la pista ya tiene', () => {
    const f: PcbQaFinding = { ...run.findings[0], ruleCode: 'track_width', message: "Track width (netclass 'Default' min width 0.2500 mm; actual 0.2500 mm)",
      items: [{ description: 'Track [SIG_B] on F.Cu', uuid: SIG_B, position: null }] };
    expect(planearHallazgo(f, placa).acciones).toHaveLength(0);
  });
  it('Laboratorio: una propuesta con la misma ficha no crea variante', () => {
    const ficha = structuredClone(EJEMPLO_LAB.ficha) as RevisionLab['ficha'];
    expect(propuestaSinCambios({ ficha }, { ficha: structuredClone(ficha) })).toBe(true);
    expect(propuestaSinCambios({ ficha }, { ficha: { ...ficha, inferior_ohm: ficha.inferior_ohm / 10 } })).toBe(false);
  });
});
