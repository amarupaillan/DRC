import type { Sonda } from '@/contracts/huecos';
import { contarCorridasReales } from './corridasReales';

/** `conectado` solo cuando hay corridas reales en el servidor; si no, el panel muestra ejemplos. */
export const sonda: Sonda = async () => {
  const reales = await contarCorridasReales();
  if (reales > 0) return { tipo: 'conectado', detalle: `${reales} corridas reales en el servidor; lista, detalle, subida y comparación.`, ruta: '/pcbqa' };
  return {
    tipo: 'ejemplo',
    detalle: 'Lista, detalle, subida y comparación hechos; solo con corridas de ejemplo: el servidor de corridas aún no entrega ninguna.',
    ruta: '/pcbqa',
  };
};
