import type { Sonda } from '@/contracts/huecos';
import { leerCorridasReales } from '@/huecos/panel/corridasReales';
import { loadExamples } from '@/server/examples';
import { armarPaquete } from './paquete';

/** Prueba la función de verdad: arma un paquete con un hallazgo y dice con qué datos lo hizo. */
export const sonda: Sonda = async () => {
  const reales = await leerCorridasReales();
  const real = reales.find((r) => r.findings.length > 0);
  const run = real ?? (await loadExamples()).runs.find((r) => r.findings.length > 0);
  if (!run) return { tipo: 'error', detalle: 'No hay un hallazgo de ejemplo con el que probar el paquete.' };
  const p = armarPaquete(run, run.findings[0], { tipoPlaca: 'sin_especificar', fabricante: '', notas: '' });
  if (!p.ok) return { tipo: 'error', detalle: `No arma el paquete de ejemplo: ${p.motivo}` };
  if (real) return { tipo: 'conectado', detalle: `Arma el paquete de un hallazgo real de ${real.runId} (${p.bytes} B).`, ruta: '/pcbqa' };
  return { tipo: 'ejemplo', detalle: `Arma el paquete de un hallazgo y la persona lo ve antes de enviarlo (${p.bytes} B); solo con hallazgos de ejemplo.`, ruta: '/pcbqa' };
};
