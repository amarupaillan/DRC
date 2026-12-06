import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PCBQA_CONTRACT_VERSION, PCBQA_DRC_ARGV, PcbQaRun } from '@/contracts/pcbqa';
import { recortarContorno, EdicionImposible } from '@/huecos/edicion/recortar';
import { medirTexto } from '@/huecos/metricas/medir';
import { comparar } from './comparar';
import { congelarReglas } from './ejecutar';
import { normalizarDrc, ReporteInvalido } from './normalizar';
import { bloquesPlaca } from './sexpr-texto';

// Salida real de kicad-cli 10.0.8 (pcbqa/examples/kicad-10.0.8-sonda/README.md).
const SONDA = path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda');
const leer = (f: string) => readFileSync(path.join(SONDA, f), 'utf8');
const drc = (rev: 'A' | 'B') => JSON.parse(leer(`${rev}/drc.json`)) as unknown;

function corrida(rev: 'A' | 'B', rulesHash = 'r1') {
  const n = normalizarDrc(drc(rev));
  return PcbQaRun.parse({
    contractVersion: PCBQA_CONTRACT_VERSION, runId: `run-2026120600000${rev === 'A' ? 0 : 1}-aaaaaa`, projectId: 'sonda', revisionId: rev, revisionLabel: rev,
    checkType: 'pcb_drc', result: n.findings.length ? 'findings' : 'no_findings',
    engine: { name: 'kicad-cli', version: '10.0.8', argv: [...PCBQA_DRC_ARGV], exitCode: 5, timedOut: false, durationMs: 1 },
    inputs: { board: { name: 'placa.kicad_pcb', sha256: 'x', bytes: 1 }, project: null, customRules: null, schematics: [] },
    boardHash: rev, rulesHash, reports: [], findings: n.findings, coverage: n.coverage,
    toolError: null, notExecutedReason: null, isSampleData: false, startedAt: '2026-12-06T00:00:00Z', finishedAt: null,
  });
}

describe('normalizarDrc', () => {
  it('lee el reporte real de A: 1 clearance y 2 track_dangling, con cobertura', () => {
    const n = normalizarDrc(drc('A'));
    expect(n.findings.map((f) => `${f.ruleCode}:${f.severity}`)).toEqual(['clearance:error', 'track_dangling:warning', 'track_dangling:warning']);
    expect(n.findings[0].evidence.jsonPointer).toBe('/violations/0');
    expect(n.findings[0].location).toEqual({ x: 105, y: 60, units: 'mm' });
    expect(n.coverage.ignoredChecks.length).toBeGreaterThan(0);
    expect(n.coverage.notChecked.length).toBe(4);
  });
  it('la huella no depende del texto del idioma', () => {
    const a = normalizarDrc(drc('A')).findings[0];
    const traducido = JSON.parse(JSON.stringify(drc('A'))) as { violations: { description: string }[] };
    traducido.violations[0].description = 'Clearance violation';
    expect(normalizarDrc(traducido).findings[0].fingerprint).toBe(a.fingerprint);
  });
  it('rechaza un reporte sin violations', () => {
    expect(() => normalizarDrc({ hola: 1 })).toThrow(ReporteInvalido);
  });
  it('exige coherencia entre el código de salida y las entradas del reporte', () => {
    expect(normalizarDrc(drc('A'), 'drc.json', 5).findings).toHaveLength(3);
    expect(normalizarDrc({ violations: [] }, 'drc.json', 0).findings).toHaveLength(0);
    expect(() => normalizarDrc(drc('A'), 'drc.json', 0)).toThrow(ReporteInvalido);
    expect(() => normalizarDrc({ violations: [] }, 'drc.json', 5)).toThrow(ReporteInvalido);
  });
});

describe('comparar', () => {
  it('A → B: clearance resuelto, un extremo sigue y el otro se movió', () => {
    const c = comparar(corrida('A'), corrida('B'));
    expect(c.comparable).toBe(true);
    expect(c.items.map((i) => `${i.status}:${i.ruleCode}`).sort()).toEqual(['moved:track_dangling', 'resolved:clearance', 'still_present:track_dangling']);
  });
  it('con reglas distintas no clasifica nada y dice por qué', () => {
    const c = comparar(corrida('A', 'r1'), corrida('B', 'r2'));
    expect(c.comparable).toBe(false);
    expect(c.items).toEqual([]);
    expect(c.notComparableReasons.join(' ')).toMatch(/rulesHash/);
  });
});

describe('recortarContorno y métricas', () => {
  const placa = leer('A/placa.kicad_pcb');
  it('achica el área, conserva las reglas y el resto del archivo', () => {
    const r = recortarContorno(placa, 1);
    expect(medirTexto(placa, 'a').areaMm2).toBe(900);
    const despues = medirTexto(r.texto, 'b').areaMm2!;
    expect(despues).toBeLessThan(900);
    expect(despues).toBeGreaterThan(0);
    expect(congelarReglas(r.texto, null, null).rulesHash).toBe(congelarReglas(placa, null, null).rulesHash);
    const segmentos = (t: string) => bloquesPlaca(t).hijos.filter((b) => b.cabeza === 'segment').map((b) => b.texto);
    expect(segmentos(r.texto)).toEqual(segmentos(placa));
    expect(r.graficosQuitados).toBe(1);
  });
  it('rechaza un margen fuera de rango', () => {
    expect(() => recortarContorno(placa, 0)).toThrow(EdicionImposible);
  });
});

describe('regresiones del informe de bugs', () => {
  const hallazgo = (over: Record<string, unknown>) => ({
    findingId: 'violations/0', fingerprint: 'f1', section: 'violations', ruleCode: 'clearance', severity: 'error', engineSeverity: 'error',
    message: 'm', items: [], location: null, references: [], excluded: false,
    evidence: { reportName: 'drc.json', jsonPointer: '/violations/0', raw: {} }, proposal: null, verification: { status: 'pending', verifiedByRunId: null }, ...over,
  });
  const conHallazgos = (rev: 'A' | 'B', findings: unknown[]) => PcbQaRun.parse({ ...corrida(rev), findings, result: findings.length ? 'findings' : 'no_findings' });

  it('una exclusión que desaparece no cuenta como resuelta', () => {
    const c = comparar(conHallazgos('A', [hallazgo({ excluded: true })]), conHallazgos('B', []));
    expect(c.items.map((i) => i.status)).toEqual(['excluded']);
  });
  it('dos hallazgos con la misma huella en B: uno sigue y el otro es nuevo', () => {
    const c = comparar(conHallazgos('A', [hallazgo({})]), conHallazgos('B', [hallazgo({}), hallazgo({ findingId: 'violations/1' })]));
    expect(c.items.map((i) => i.status).sort()).toEqual(['new', 'still_present']);
  });
  it('invertir el orden de los objetos no es un movimiento', () => {
    const it1 = { description: 'a', uuid: 'u1', position: { x: 1, y: 1, units: 'mm' } };
    const it2 = { description: 'b', uuid: 'u2', position: { x: 5, y: 5, units: 'mm' } };
    const c = comparar(conHallazgos('A', [hallazgo({ items: [it1, it2], location: it1.position })]), conHallazgos('B', [hallazgo({ items: [it2, it1], location: it2.position })]));
    expect(c.items.map((i) => i.status)).toEqual(['still_present']);
  });
  it('si cambia la versión del motor, no se compara', () => {
    const b = PcbQaRun.parse({ ...corrida('B'), engine: { ...corrida('B').engine, version: '10.0.9' } });
    const c = comparar(corrida('A'), b);
    expect(c.comparable).toBe(false);
    expect(c.notComparableReasons.join(' ')).toMatch(/versión/);
  });
  it('cambiar una clase de red cambia el rulesHash', () => {
    const pro = (clearance: number) => Buffer.from(JSON.stringify({ board: { design_settings: {} }, net_settings: { classes: [{ name: 'Default', clearance }] } }));
    const a = leer('A/placa.kicad_pcb');
    expect(congelarReglas(a, pro(0.2), null).rulesHash).not.toBe(congelarReglas(a, pro(0.3), null).rulesHash);
  });

  const placaCon = (graficos: string, conCapas = true) => `(kicad_pcb (version 20240108) (generator "t")${conCapas ? ' (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))' : ''}
  ${graficos}
  (segment (start 1 1) (end 2 1) (width 0.2) (layer "F.Cu") (net 0) (uuid "s1"))
)`;
  it('el área resta un calado interior', () => {
    const m = medirTexto(placaCon('(gr_rect (start 0 0) (end 10 10) (layer "Edge.Cuts")) (gr_rect (start 4 4) (end 6 6) (layer "Edge.Cuts"))'), 'h');
    expect(m.areaMm2).toBe(96);
    expect(m.metodoArea).toBe('poligono');
  });
  it('un contorno con una cadena abierta no se presenta como polígono', () => {
    const m = medirTexto(placaCon('(gr_rect (start 4 4) (end 6 6) (layer "Edge.Cuts")) (gr_line (start 0 0) (end 10 0) (layer "Edge.Cuts"))'), 'h');
    expect(m.metodoArea).toBe('caja');
  });
  it('un arco cuenta como una pista y sin tabla de capas no se infieren capas', () => {
    const t = `(kicad_pcb (version 20240108) (generator "t")
  (gr_rect (start -1 -1) (end 3 3) (layer "Edge.Cuts"))
  (arc (start 0 0) (mid 1 1) (end 2 0) (width 0.2) (layer "F.Cu") (net 0) (uuid "a1"))
)`;
    const m = medirTexto(t, 'h');
    expect(m.pistas).toBe(1);
    expect(m.capasCobre).toBeNull();
  });
});
