import type { Sonda } from '@/contracts/huecos';
import { leerReglas, listarCorridas } from '@/server/runs/almacen';

/** `conectado` cuando las corridas reales guardan sus reglas congeladas y su `rulesHash`. */
export const sonda: Sonda = async () => {
  const runs = await listarCorridas();
  const conReglas = (await Promise.all(runs.map(async (r) => ({ r, g: await leerReglas(r.runId) })))).filter((x) => x.g && x.r.rulesHash === x.g.rulesHash);
  if (!conReglas.length) return { tipo: 'sin_conectar', detalle: 'Ninguna corrida real con reglas congeladas todavía.' };
  const hashes = new Set(conReglas.map((x) => x.g!.rulesHash)).size;
  const porDefecto = conReglas.filter((x) => x.g!.reglasPorDefectoDelMotor).length;
  return {
    tipo: 'conectado',
    detalle: `${conReglas.length} corridas con reglas congeladas (${hashes} rulesHash distintos). ${porDefecto} usan las reglas de la placa sin .kicad_pro ni .kicad_dru; las reglas del fabricante no se cargan todavía.`,
    ruta: '/pcbqa#detalles',
  };
};
