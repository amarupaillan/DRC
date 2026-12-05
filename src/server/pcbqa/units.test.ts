import { describe, expect, it } from 'vitest';
import { PcbQaFinding } from '@/contracts/pcbqa';
import { canonicalJson, sha256 } from './hash';
import { itemIdentity, pcbQaFindingFingerprint } from './fingerprint';
import { coverageFrom, normalizeFindings, parseDrcReport } from './normalize';
import { computeRulesHash, extractBoardSetup, InputInvalidError } from './rulesHash';
import { sondaFile } from './testkit';

describe('JSON canónico', () => {
  it('ordena claves en todos los niveles y no deja espacios', () => {
    expect(canonicalJson({ b: 1, a: { d: [{ z: 1, y: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[{"y":2,"z":1}]},"b":1}');
  });
});

describe('huella de hallazgo', () => {
  it('usa el uuid y no depende del orden de los items', () => {
    const a = { description: 'Pista [SIG_A]', uuid: 'u-a' };
    const b = { description: 'Pista [SIG_B]', uuid: 'u-b' };
    expect(pcbQaFindingFingerprint('clearance', [a, b])).toBe(pcbQaFindingFingerprint('clearance', [b, a]));
    expect(pcbQaFindingFingerprint('clearance', [a, b])).toBe(sha256('clearance\nu-a\nu-b'));
  });
  it('sin uuid quita las cifras con punto o coma decimal', () => {
    const mac = itemIdentity({ description: 'Pista [SIG_A] en (F.Cu), longitud 20.0000 mm', uuid: null });
    const win = itemIdentity({ description: 'Pista [SIG_A] en (F.Cu), longitud 20,0000 mm', uuid: null });
    expect(mac).toBe(win);
  });
  it('la descripción no entra cuando hay uuid', () => {
    expect(pcbQaFindingFingerprint('x', [{ description: 'Track', uuid: 'u' }]))
      .toBe(pcbQaFindingFingerprint('x', [{ description: 'Pista', uuid: 'u' }]));
  });
});

describe('normalizador sobre el reporte real de la sonda A (macOS, KiCad 10.0.8)', () => {
  it('produce 3 hallazgos válidos con evidencia intacta', async () => {
    const bytes = await sondaFile('A', 'drc.json');
    const parsed = parseDrcReport(bytes);
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.entries).toBe(3);
    const findings = normalizeFindings(parsed.report, 'drc.json').map((f) => PcbQaFinding.parse(f));
    expect(findings.map((f) => f.ruleCode)).toEqual(['clearance', 'track_dangling', 'track_dangling']);
    expect(findings[0].references).toEqual(['SIG_A', 'SIG_B']);
    expect(findings[0].location).toEqual({ x: 105, y: 60, units: 'mm' });
    expect(findings[0].evidence.jsonPointer).toBe('/violations/0');
    expect(findings[0].evidence.raw).toEqual((parsed.report.violations as unknown[])[0]);
    expect(findings.every((f) => f.proposal === null && f.verification.status === 'pending')).toBe(true);
    const cov = coverageFrom(parsed.report, findings);
    expect(cov.ruleCodesReported).toEqual(['clearance', 'track_dangling']);
    expect(cov.ignoredChecks.map((c) => c.key)).toContain('missing_courtyard');
    expect(cov.includedSeverities).toEqual(['error', 'warning']);
    expect(cov.notChecked.length).toBeGreaterThan(0);
  });
  it('la track_dangling de SIG_B conserva la huella entre A y B aunque se movió', async () => {
    const fp = async (rev: 'A' | 'B') => {
      const p = parseDrcReport(await sondaFile(rev, 'drc.json'));
      if (!p.ok) throw new Error(p.reason);
      return normalizeFindings(p.report, 'drc.json').find((f) => f.references.includes('SIG_B') && f.ruleCode === 'track_dangling')!;
    };
    const [a, b] = [await fp('A'), await fp('B')];
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.location).not.toEqual(b.location);
  });
  it('rechaza un reporte que no es JSON o no trae violations', () => {
    expect(parseDrcReport(new TextEncoder().encode('no')).ok).toBe(false);
    expect(parseDrcReport(new TextEncoder().encode('{}')).ok).toBe(false);
  });
});

describe('rulesHash', () => {
  const board = '(kicad_pcb (version 1)\n  (setup (pad_to_mask_clearance 0)\n    (pcbplotparams (outputdirectory "a(b)"))\n  )\n  (net 0 "")\n)';
  const pro = (extra: object = {}) => JSON.stringify({ board: { design_settings: { rules: { min_clearance: 0.2 }, ...extra } }, meta: { filename: 'x' } });

  it('es null sin .kicad_pro ni .kicad_dru', () => {
    expect(computeRulesHash({ board, project: null, customRules: null })).toBeNull();
  });
  it('quita pcbplotparams del setup, respetando paréntesis dentro de cadenas', () => {
    expect(extractBoardSetup(board)).toBe('(setup (pad_to_mask_clearance 0)\n  )');
  });
  it('drc_exclusions, meta y pcbplotparams no cambian la huella; una regla sí', () => {
    const h = computeRulesHash({ board, project: pro(), customRules: null });
    expect(computeRulesHash({ board, project: pro({ drc_exclusions: [['x', 'y']] }), customRules: null })).toBe(h);
    expect(computeRulesHash({ board: board.replace('"a(b)"', '"otra"'), project: pro(), customRules: null })).toBe(h);
    expect(computeRulesHash({ board, project: JSON.stringify({ ...JSON.parse(pro()), meta: { filename: 'otro' } }), customRules: null })).toBe(h);
    expect(computeRulesHash({ board, project: JSON.stringify({ board: { design_settings: { rules: { min_clearance: 0.1 } } } }), customRules: null })).not.toBe(h);
    expect(computeRulesHash({ board: board.replace('pad_to_mask_clearance 0', 'pad_to_mask_clearance 0.05'), project: pro(), customRules: null })).not.toBe(h);
  });
  it('sigue la receta pcbqa.rules.v1', () => {
    const dru = new TextEncoder().encode('(version 1)');
    expect(computeRulesHash({ board, project: null, customRules: dru })).toBe(sha256(canonicalJson({
      recipe: 'pcbqa.rules.v1', designSettings: null, netSettings: null, customRules: sha256(dru), boardSetup: '(setup (pad_to_mask_clearance 0)\n  )',
    })));
  });
  it('un .kicad_pro que no es JSON es entrada inválida', () => {
    expect(() => computeRulesHash({ board, project: '{no', customRules: null })).toThrow(InputInvalidError);
  });
});
