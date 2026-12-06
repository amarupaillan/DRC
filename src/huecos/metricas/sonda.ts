import type { Sonda } from '@/contracts/huecos';
import { leerMetricas, listarCorridas } from '@/server/runs/almacen';

/** `conectado` cuando las corridas reales guardan sus métricas medidas sobre la misma placa. */
export const sonda: Sonda = async () => {
  const runs = await listarCorridas();
  const medidas = (await Promise.all(runs.map(async (r) => ({ r, m: await leerMetricas(r.runId) })))).filter((x) => x.m && x.m.fuente.boardHash === x.r.boardHash);
  if (!medidas.length) return { tipo: 'sin_conectar', detalle: 'Ninguna corrida real medida todavía.' };
  const u = medidas[0];
  return { tipo: 'conectado', detalle: `${medidas.length} revisiones medidas. La última: ${u.m!.areaMm2 ?? 'sin contorno'} mm², ${u.m!.capasCobre ?? 'sin dato de'} capas, ${u.m!.pistas} pistas, ${u.m!.vias} vías; fuente: sha256 de su placa.`, ruta: '/pcbqa#detalles' };
};
