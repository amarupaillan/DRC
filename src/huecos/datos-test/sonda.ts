import type { Sonda } from '@/contracts/huecos';
import { kicadCliStatus } from '@/server/kicad/locate';
import { ejecutarControles, ultimoControl } from './controles';

/** Aciertos del motor real sobre placas con infracciones conocidas. Corre los controles si nunca se corrieron. */
export const sonda: Sonda = async () => {
  let r = await ultimoControl();
  if (!r) {
    if (!(await kicadCliStatus()).available) return { tipo: 'sin_conectar', detalle: 'Sin kicad-cli no se pueden correr las placas de control.' };
    try { r = await ejecutarControles(); } catch (e) { return { tipo: 'error', detalle: `Los controles no corrieron: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}` }; }
  }
  const fallos = r.casos.filter((c) => !c.acierto).map((c) => c.id);
  const detalle = `${r.aciertos} de ${r.total} placas de control con el resultado esperado (${r.motor}, ${new Date(r.fecha).toLocaleString('es-CL')}).`;
  if (fallos.length) return { tipo: 'error', detalle: `${detalle} Fallan: ${fallos.join(', ')}.`, ruta: '/pcbqa#detalles' };
  return { tipo: 'conectado', detalle, ruta: '/pcbqa#detalles' };
};
