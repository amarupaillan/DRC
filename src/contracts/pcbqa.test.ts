import { describe, expect, it } from 'vitest';
import { PCBQA_DRC_ARGV, PCBQA_ID_PATTERN } from './pcbqa';
import { HUECOS, HUECO_IDS } from './huecos';
import { loadExamples } from '../server/examples';

describe('contrato pcbqa.v1', () => {
  it('acepta los ejemplos del equipo sin modificarlos', async () => {
    const ex = await loadExamples();
    expect(ex.runs.map((r) => r.result).sort()).toEqual(['findings', 'no_findings', 'not_executed', 'tool_error']);
    expect(ex.runs.every((r) => r.isSampleData)).toBe(true);
    expect(ex.comparisons).toHaveLength(1);
  });

  it('toda propuesta exige aprobación humana', async () => {
    const ex = await loadExamples();
    const proposals = ex.runs.flatMap((r) => r.findings).flatMap((f) => (f.proposal ? [f.proposal] : []));
    expect(proposals.length).toBeGreaterThan(0);
    expect(proposals.every((p) => p.requiresHumanApproval === true)).toBe(true);
  });

  it('el vector del DRC incluye errores, advertencias y exclusiones', () => {
    for (const flag of ['--severity-error', '--severity-warning', '--severity-exclusions', '--exit-code-violations']) {
      expect(PCBQA_DRC_ARGV).toContain(flag);
    }
  });

  it('el patrón de ID rechaza rutas', () => {
    expect(PCBQA_ID_PATTERN.test('A')).toBe(true);
    expect(PCBQA_ID_PATTERN.test('../A')).toBe(false);
    expect(PCBQA_ID_PATTERN.test('a/b')).toBe(false);
  });
});

describe('huecos', () => {
  it('hay una definición por id, numeradas en orden', () => {
    expect(HUECOS.map((h) => h.id)).toEqual([...HUECO_IDS]);
    expect(HUECOS.map((h) => h.n)).toEqual(HUECOS.map((_, i) => i + 1));
  });
});
