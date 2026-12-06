import type { Sonda } from '@/contracts/huecos';
import { listarCorridas } from '@/server/runs/almacen';

/** `conectado` cuando hay revisiones reales guardadas con el hash de su placa. */
export const sonda: Sonda = async () => {
  const runs = await listarCorridas();
  if (!runs.length) return { tipo: 'sin_conectar', detalle: 'POST /api/pcbqa/runs listo; todavía no se subió ninguna placa.', ruta: '/pcbqa#subir-revision' };
  const proyectos = new Set(runs.map((r) => r.projectId)).size;
  return { tipo: 'conectado', detalle: `${runs.length} revisiones de ${proyectos} ${proyectos === 1 ? 'proyecto' : 'proyectos'}, cada una con el sha256 de su placa. La última: ${runs[0].projectId}/${runs[0].revisionId}.`, ruta: '/pcbqa' };
};
