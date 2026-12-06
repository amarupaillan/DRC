import type { Sonda } from '@/contracts/huecos';
import { listRuns } from '@/server/pcbqa/store';

/** `conectado` solo si alguna placa real se subió y quedó registrada con su hash. */
export const sonda: Sonda = async () => {
  const runs = (await listRuns()).filter((r) => !r.isSampleData);
  if (runs.length === 0) return { tipo: 'sin_conectar', detalle: 'POST /api/pcbqa/runs disponible; ninguna placa subida todavía.' };
  const last = runs[0];
  const projects = new Set(runs.map((r) => r.projectId)).size;
  return {
    tipo: 'conectado',
    detalle: `${runs.length} revisiones en ${projects} proyecto(s). Última: ${last.projectId}/${last.revisionId}, boardHash ${last.boardHash.slice(0, 12)}.`,
  };
};
