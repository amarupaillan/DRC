import type { PcbQaRun } from '@/contracts/pcbqa';
import type { Origen } from './datos';

type FuenteCad = { tipo: 'servidor'; runId: string } | { tipo: 'fixture'; revisionId: 'A' | 'B'; ref: 'fixture-A' | 'fixture-B' } | { tipo: 'sin_geometria' };

/** isSampleData rotula el contenido; la procedencia determina dónde está su CAD. */
export function fuenteCad(origen: Origen | null, run: Pick<PcbQaRun, 'runId' | 'revisionId'> | null): FuenteCad {
  if (!run) return { tipo: 'sin_geometria' };
  if (origen === 'servidor') return { tipo: 'servidor', runId: run.runId };
  if (origen === 'ejemplo' && (run.revisionId === 'A' || run.revisionId === 'B')) return { tipo: 'fixture', revisionId: run.revisionId, ref: `fixture-${run.revisionId}` };
  return { tipo: 'sin_geometria' };
}
