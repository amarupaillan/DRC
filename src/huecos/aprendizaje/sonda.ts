import type { Sonda } from '@/contracts/huecos';
import { listarDecisiones } from './almacen';

/** Cuenta lo guardado. `conectado` solo con decisiones sobre corridas reales. */
export const sonda: Sonda = async () => {
  const { decisiones, ilegibles } = await listarDecisiones();
  const reales = decisiones.filter((d) => !d.isSampleData && !d.respuesta.modelo.startsWith('falso')).length;
  const extra = ilegibles.length ? ` ${ilegibles.length} archivos ilegibles.` : '';
  if (reales > 0) return { tipo: 'conectado', detalle: `${reales} decisiones sobre corridas reales (${decisiones.length} en total).${extra}`, ruta: '/pcbqa' };
  return {
    tipo: 'ejemplo',
    detalle: `Guarda decisión, motivo, paquete y respuesta en stateDir; ${decisiones.length} guardadas, solo con datos de ejemplo o modelo falso.${extra}`,
    ruta: '/pcbqa',
  };
};
