import { describe, expect, it } from 'vitest';
import { PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import csvBase from '../../../pcbqa/examples/run-a-findings.json';
import csvVariante from '../../../pcbqa/examples/run-b-no-findings.json';
import csvComparacion from '../../../pcbqa/examples/comparison-a-b.json';
import { areaVerificada, domina, evaluarAlternativa } from './evaluar-alternativas';

const a = { ...PcbQaRun.parse(csvBase), isSampleData: false };
const b = { ...PcbQaRun.parse(csvVariante), isSampleData: false };
const comparacion = { ...PcbQaComparison.parse(csvComparacion), isSampleData: false };
const area = (boardHash: string, areaMm2: number) => ({
  areaMm2, metodoArea: 'poligono' as const, fuente: { boardHash, lector: 'fixture' },
});
const ma = area(a.boardHash, 100);
const mb = area(b.boardHash, 95);

describe('alternativas de una revisión KiCad', () => {
  it('usa mm² y únicamente correcciones verificadas como objetivos', () => {
    const estado = evaluarAlternativa(a, b, comparacion, ma, mb);
    expect(estado.bloqueos).toEqual([]);
    expect(estado.deltaAreaMm2).toBe(-5);
    expect(estado.objetivos).toEqual({ areaMm2: 95, resueltos: comparacion.items.filter((it) => it.status === 'resolved').length });
  });

  it('deja sin recomendación una comparación que introduce hallazgos o exclusiones', () => {
    const nuevo = { ...comparacion.items[0], baseFindingId: null, headFindingId: 'new-finding' };
    for (const status of ['new', 'excluded'] as const) {
      const estado = evaluarAlternativa(a, b, { ...comparacion, items: [...comparacion.items, { ...nuevo, status }] }, ma, mb);
      expect(estado.objetivos).toBeNull();
      expect(estado.bloqueos.some((motivo) => motivo.includes('introduce'))).toBe(true);
    }
  });

  it('no sustituye medidas faltantes por cero, ni compara motores distintos', () => {
    expect(areaVerificada(b, { ...mb, metodoArea: 'caja' })).toBeNull();
    expect(areaVerificada(b, area('otro-hash', 90))).toBeNull();
    expect(evaluarAlternativa(a, b, comparacion, ma, null).objetivos).toBeNull();
    expect(evaluarAlternativa(a, { ...b, engine: { ...b.engine, version: '9' } }, comparacion, ma, mb).conteo).toBeNull();
  });

  it('separa una frontera Pareto de un intercambio de objetivos', () => {
    const primera = { areaMm2: 99, resueltos: 3 };
    const segunda = { areaMm2: 98, resueltos: 1 };
    expect(domina(primera, segunda)).toBe(false);
    expect(domina(segunda, primera)).toBe(false);
    expect(domina({ areaMm2: 98, resueltos: 3 }, primera)).toBe(true);
    expect(domina(primera, primera)).toBe(false);
  });
});
