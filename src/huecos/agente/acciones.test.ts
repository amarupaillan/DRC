import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PCBQA_CONTRACT_VERSION, PCBQA_DRC_ARGV, PcbQaRun, type PcbQaFinding } from '@/contracts/pcbqa';
import { aplicarCambio, Cambio } from '@/huecos/edicion/cambios';
import { kicadCliStatus } from '@/server/kicad/locate';
import { normalizarDrc } from '@/server/runs/normalizar';
import { enAlcance, exigidoYReal, planearCorrida, planearHallazgo, referenciaItem } from './acciones';

const SONDA = path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda');
const placaA = readFileSync(path.join(SONDA, 'A/placa.kicad_pcb'), 'utf8');
const SIG_A = '22222222-2222-4222-8222-222222222222';
const SIG_B = '33333333-3333-4333-8333-333333333333';

function corridaA(): PcbQaRun {
  const n = normalizarDrc(JSON.parse(readFileSync(path.join(SONDA, 'A/drc.json'), 'utf8')));
  return PcbQaRun.parse({
    contractVersion: PCBQA_CONTRACT_VERSION, runId: 'run-20261206000000-aaaaaa', projectId: 'sonda', revisionId: 'A', revisionLabel: 'A',
    checkType: 'pcb_drc', result: 'findings',
    engine: { name: 'kicad-cli', version: '10.0.8', argv: [...PCBQA_DRC_ARGV], exitCode: 5, timedOut: false, durationMs: 1 },
    inputs: { board: { name: 'placa.kicad_pcb', sha256: 'x', bytes: 1 }, project: null, customRules: null, schematics: [] },
    boardHash: 'A', rulesHash: 'r', reports: [], findings: n.findings, coverage: n.coverage,
    toolError: null, notExecutedReason: null, isSampleData: false, startedAt: '2026-12-06T00:00:00Z', finishedAt: null,
  });
}

describe('mensajes del motor', () => {
  it('lee exigido y real en español y en inglés', () => {
    expect(exigidoYReal('Infracción de margen ( margen 0.2000 mm; real 0.1000 mm)')).toEqual({ exigido: 0.2, real: 0.1 });
    expect(exigidoYReal("Track width (netclass 'Default' min width 0.2000 mm; actual 0.1500 mm)")).toEqual({ exigido: 0.2, real: 0.15 });
    expect(exigidoYReal('Track has unconnected end')).toBeNull();
  });
  it('saca la referencia de una huella', () => {
    expect(referenciaItem('Footprint U3 on F.Cu')).toBe('U3');
    expect(referenciaItem('Huella R12 en (F.Cu)')).toBe('R12');
  });
});

describe('planearHallazgo', () => {
  const run = corridaA();
  const clearance = run.findings.find((f) => f.ruleCode === 'clearance')!;

  it('un clearance entre dos pistas propone separarlas lo que falta más la holgura, en la dirección correcta', () => {
    const p = planearHallazgo(clearance, placaA);
    expect(p.sinArreglo).toBeNull();
    const mover = p.acciones.filter((a) => a.cambio.tipo === 'mover_pista');
    expect(mover).toHaveLength(2);
    const b = mover.find((a) => a.cambio.tipo === 'mover_pista' && a.cambio.uuid === SIG_B)!.cambio as Extract<Cambio, { tipo: 'mover_pista' }>;
    const a = mover.find((x) => x.cambio.tipo === 'mover_pista' && x.cambio.uuid === SIG_A)!.cambio as Extract<Cambio, { tipo: 'mover_pista' }>;
    // SIG_B está debajo (y mayor): baja. SIG_A sube. 0,2 − 0,1 + 0,05 = 0,15 mm.
    expect(Math.abs(b.dyMm)).toBeCloseTo(0.15);
    expect(b.dyMm).toBeGreaterThan(0);
    expect(a.dyMm).toBeLessThan(0);
    expect(p.acciones[0].confianza).toBe('alta');
    // Afinar no baja del mínimo: 0,25 − 0,3 < 0,1, así que no se propone.
    expect(p.acciones.some((x) => x.cambio.tipo === 'ancho_pista')).toBe(false);
  });

  it('todas las acciones son del catálogo y se pueden aplicar a la placa', () => {
    for (const a of planearHallazgo(clearance, placaA).acciones) {
      expect(Cambio.safeParse(a.cambio).success).toBe(true);
      expect(() => aplicarCambio(placaA, a.cambio)).not.toThrow();
    }
  });

  it('lo que el catálogo no arregla se dice literal, sin acciones', () => {
    const dangling = run.findings.find((f) => f.ruleCode === 'track_dangling')!;
    const p = planearHallazgo(dangling, placaA);
    expect(p.acciones).toHaveLength(0);
    expect(p.sinArreglo).toMatch(/KiCad/);
  });

  it('una biblioteca ausente no se convierte en una huella diferente ni se recomienda actualizarla', () => {
    const f = { ...clearance, ruleCode: 'lib_footprint_issues', message: "La configuración actual no incluye la biblioteca de huellas 'XIAO ESP32S3_v1.2_230725'" };
    const p = planearHallazgo(f, placaA);
    expect(p.acciones).toEqual([]);
    expect(p.sinArreglo).toContain('recupera la biblioteca de origen');
    expect(p.sinArreglo).not.toContain('La huella no coincide');
    expect(p.sinArreglo).not.toContain('se actualiza');
    expect(f.message).toContain('no incluye');
    const mismatch = planearHallazgo({ ...f, ruleCode: 'lib_footprint_mismatch' }, placaA);
    expect(mismatch.sinArreglo).toContain('difiere de su copia');
  });

  it.each([
    ['polígono de huella sin red', 'Polígono [<no net>] de USB0 en In1.Cu', 'Pad PTH S2 [GND] de USB0'],
    ['contacto entre redes distintas', 'Pista [VBUS] en F.Cu', 'Pista [GND] en F.Cu'],
  ])('shorting_items conserva la causa pendiente para %s', (_, a, b) => {
    const f = { ...clearance, ruleCode: 'shorting_items', message: 'Elementos conectando dos redes', items: [{ description: a, uuid: null, position: null }, { description: b, uuid: null, position: null }] };
    const p = planearHallazgo(f, placaA);
    expect(p.acciones).toEqual([]);
    expect(p.sinArreglo).toContain('el catálogo no decide la causa');
    expect(p.sinArreglo).not.toMatch(/hay que re.?rutear|falso positivo|sin riesgo|funciona/i);
  });

  it('nunca propone tocar reglas: solo tipos del catálogo', () => {
    const tipos = new Set(planearCorrida(run, placaA).planes.flatMap((p) => p.acciones.map((a) => a.cambio.tipo)));
    for (const t of tipos) expect(['recortar_contorno', 'mover_pista', 'ancho_pista', 'mover_huella']).toContain(t);
  });

  it('track_width pide el ancho de la regla', () => {
    const f: PcbQaFinding = { ...clearance, ruleCode: 'track_width', message: "Track width (netclass 'Default' min width 0.3000 mm; actual 0.2500 mm)", items: [clearance.items[0]] };
    const p = planearHallazgo(f, placaA);
    expect(p.acciones[0].cambio).toEqual({ tipo: 'ancho_pista', uuid: SIG_A, anchoMm: 0.3 });
  });

  it('patios superpuestos: aleja la segunda huella de la primera', () => {
    const f: PcbQaFinding = { ...clearance, ruleCode: 'courtyards_overlap', message: 'Courtyards overlap', items: [
      { description: 'Footprint U1', uuid: null, position: { x: 10, y: 10, units: 'mm' } },
      { description: 'Footprint R2', uuid: null, position: { x: 12, y: 10, units: 'mm' } },
    ] };
    // La geometría se prueba sin la comprobación en seco: U1 y R2 no existen en la placa A.
    const p = planearHallazgo(f, placaA, undefined, () => null);
    expect(p.acciones.map((a) => a.cambio)).toContainEqual({ tipo: 'mover_huella', referencia: 'R2', dxMm: 1, dyMm: 0 });
    // Con la comprobación real, mover una huella que no está en la placa no se ofrece (#30).
    const real = planearHallazgo(f, placaA);
    expect(real.acciones).toHaveLength(0);
    expect(real.sinArreglo).toMatch(/no se puede aplicar.*R2/);
  });
});

describe('planearCorrida', () => {
  it('agrupa problemas generales por regla, los arreglables primero', () => {
    const { generales } = planearCorrida(corridaA(), placaA);
    expect(generales.map((g) => [g.ruleCode, g.hallazgos, g.arreglables])).toEqual([['clearance', 1, 1], ['track_dangling', 2, 0]]);
    expect(generales[0].alcance).toEqual({ tipo: 'regla', ruleCode: 'clearance' });
  });
  it('el alcance filtra por regla, severidad o hallazgo', () => {
    const run = corridaA();
    expect(enAlcance(run, { tipo: 'errores' })).toHaveLength(1);
    expect(enAlcance(run, { tipo: 'regla', ruleCode: 'track_dangling' })).toHaveLength(2);
    expect(enAlcance(run, { tipo: 'todos' })).toHaveLength(3);
  });
});

// Con KiCad instalado: el agente resuelve el clearance de la sonda A con el DRC real como juez.
const estado = await kicadCliStatus();
describe.skipIf(!estado.available)('agente autónomo con kicad-cli real', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pcbqa-auto-'));
  process.env.PCBQA_STATE_DIR = dir;
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('resuelve el clearance sin crear hallazgos nuevos y deja una revisión aparte', async () => {
    const { crearCorrida } = await import('@/server/runs/ejecutar');
    const { resolverAutonomo } = await import('./autonomo');
    const { run: base } = await crearCorrida({ board: { nombre: 'placa.kicad_pcb', datos: Buffer.from(placaA) }, projectId: 'sonda', revisionId: 'A' });
    expect(base.findings.some((f) => f.ruleCode === 'clearance')).toBe(true);
    const eventos: { tipo: string }[] = [];
    const r = await resolverAutonomo(base, { tipo: 'todos' }, { pasosMax: 3, emitir: (e) => eventos.push(e) });
    expect(r.pasos.length).toBeGreaterThanOrEqual(1);
    expect(r.resueltos).toBeGreaterThanOrEqual(1);
    const fin = eventos.at(-1) as { tipo: 'fin'; run: PcbQaRun; comparacion: { items: { status: string }[] } };
    expect(fin.tipo).toBe('fin');
    expect(fin.run.findings.some((f) => f.ruleCode === 'clearance')).toBe(false);
    expect(fin.comparacion.items.some((i) => i.status === 'new')).toBe(false);
    expect(fin.run.runId).not.toBe(base.runId);
    // Los track_dangling quedan: el catálogo no rutea. El agente lo dice.
    expect(r.motivoAlto).toMatch(/KiCad|catálogo/);
  }, 120_000);
});
