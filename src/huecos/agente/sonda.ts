import type { Sonda } from '@/contracts/huecos';
import { listarDecisiones } from '@/huecos/aprendizaje/almacen';
import { configServicio } from './modelos';

/** `conectado` solo si un modelo que no es el falso respondió sobre datos reales y la persona decidió. */
export const sonda: Sonda = async () => {
  const { decisiones } = await listarDecisiones();
  const reales = decisiones.filter((d) => !d.isSampleData && !d.respuesta.modelo.startsWith('falso'));
  if (reales.length) return { tipo: 'conectado', detalle: `${reales.length} propuestas de un modelo real sobre corridas reales, validadas y decididas.`, ruta: '/pcbqa' };
  const servicio = configServicio()
    ? 'servicio configurado en el servidor, sin respuestas sobre datos reales todavía'
    : 'servicio real sin configurar (PCBQA_AGENTE_URL)';
  return { tipo: 'ejemplo', detalle: `Valida cada respuesta (cita, cifras, reglas, aprobación humana); solo con el modelo falso; ${servicio}.`, ruta: '/pcbqa' };
};
