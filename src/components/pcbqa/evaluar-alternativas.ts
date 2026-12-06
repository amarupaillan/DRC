import type { PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import type { Metricas } from '@/huecos/metricas/medir';

export type MedidaArea = Pick<Metricas, 'areaMm2' | 'metodoArea' | 'fuente'>;

interface Objetivos {
  areaMm2: number;
  resueltos: number;
}

export interface EvaluacionAlternativa {
  bloqueos: string[];
  areaMm2: number | null;
  deltaAreaMm2: number | null;
  conteo: { antes: number; despues: number; resueltos: number; nuevos: number; movidos: number; excluidos: number } | null;
  objetivos: Objetivos | null;
}

const resultadoValido = (run: PcbQaRun) => run.result === 'findings' || run.result === 'no_findings';
const incidencias = (run: PcbQaRun) => run.findings.filter((hallazgo) => !hallazgo.excluded).length;

export function areaVerificada(run: PcbQaRun, metrica: MedidaArea | null): number | null {
  return metrica?.fuente?.boardHash === run.boardHash && metrica.metodoArea === 'poligono'
    && typeof metrica.areaMm2 === 'number' && Number.isFinite(metrica.areaMm2) && metrica.areaMm2 > 0
    ? metrica.areaMm2 : null;
}

export function evaluarAlternativa(base: PcbQaRun, variante: PcbQaRun, comparacion: PcbQaComparison | null, baseMetricas: MedidaArea | null, varianteMetricas: MedidaArea | null): EvaluacionAlternativa {
  const bloqueos: string[] = [];
  const areaBase = areaVerificada(base, baseMetricas);
  const areaMm2 = areaVerificada(variante, varianteMetricas);
  const deltaAreaMm2 = areaBase !== null && areaMm2 !== null ? areaMm2 - areaBase : null;
  const parValido = comparacion?.baseRunId === base.runId && comparacion.headRunId === variante.runId;
  const reglasIguales = base.rulesHash === variante.rulesHash && base.engine.version === variante.engine.version;
  const drcValido = resultadoValido(base) && resultadoValido(variante);
  if (base.projectId !== variante.projectId || base.checkType !== variante.checkType) bloqueos.push('Proyecto o tipo de comprobación diferentes.');
  if (!reglasIguales) bloqueos.push('Las reglas congeladas o la versión del motor cambiaron.');
  if (!drcValido) bloqueos.push('Falta un resultado DRC válido en A o en la variante.');
  if (!parValido) bloqueos.push('Falta la comparación de esta pareja.');
  else if (!comparacion.comparable) bloqueos.push(...(comparacion.notComparableReasons.length ? comparacion.notComparableReasons : ['El motor marcó la pareja como no comparable.']));
  if (base.isSampleData || variante.isSampleData || comparacion?.isSampleData) bloqueos.push('Datos ilustrativos. Para decidir se necesitan corridas reales.');
  const drcComparable = parValido && comparacion.comparable && reglasIguales && drcValido
    && base.projectId === variante.projectId && base.checkType === variante.checkType;
  const contar = (estado: PcbQaComparison['items'][number]['status']) => comparacion?.items.filter((item) => item.status === estado).length ?? 0;
  const conteo = drcComparable ? {
    antes: incidencias(base), despues: incidencias(variante),
    resueltos: contar('resolved'), nuevos: contar('new'), movidos: contar('moved'), excluidos: contar('excluded'),
  } : null;
  if (conteo && conteo.nuevos > 0) bloqueos.push('La variante introduce hallazgos nuevos.');
  if (conteo && comparacion?.items.some((it) => it.status === 'excluded' && it.headFindingId !== null
    && !base.findings.some((hallazgo) => hallazgo.findingId === it.baseFindingId && hallazgo.excluded))) {
    bloqueos.push('La variante introduce exclusiones de DRC.');
  }
  if (areaBase === null || areaMm2 === null) bloqueos.push('Falta área verificable de contorno cerrado en A o en la variante.');
  return {
    bloqueos, areaMm2, deltaAreaMm2, conteo,
    objetivos: bloqueos.length === 0 && areaMm2 !== null && conteo ? { areaMm2, resueltos: conteo.resueltos } : null,
  };
}

/** Domina si es igual o mejor en ambas medidas y mejora al menos una. */
export function domina(a: Objetivos, b: Objetivos): boolean {
  return a.areaMm2 <= b.areaMm2 && a.resueltos >= b.resueltos
    && (a.areaMm2 < b.areaMm2 || a.resueltos > b.resueltos);
}
