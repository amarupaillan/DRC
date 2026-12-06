import type { Sonda } from '@/contracts/huecos';
import { leerCorrida, leerOrigen, listarCorridas } from '@/server/runs/almacen';

/** `conectado` cuando existe una revisión creada por un cambio y su revisión de origen sigue intacta. */
export const sonda: Sonda = async () => {
  const runs = await listarCorridas();
  const editadas = (await Promise.all(runs.map(async (r) => ({ r, o: await leerOrigen(r.runId) })))).filter((x) => x.o);
  if (!editadas.length) return { tipo: 'sin_conectar', detalle: 'POST /api/pcbqa/edicion listo (recortar contorno); todavía no se editó ninguna revisión.' };
  const { r, o } = editadas[0];
  const padre = await leerCorrida(o!.padreRunId);
  if (!padre || padre.boardHash !== o!.padreBoardHash) return { tipo: 'error', detalle: `La revisión de origen de ${r.runId} no está o cambió su hash.` };
  return { tipo: 'conectado', detalle: `${editadas.length} revisiones creadas en copias; el original no cambió. La última: ${o!.descripcion}`, ruta: '/pcbqa#editar' };
};
