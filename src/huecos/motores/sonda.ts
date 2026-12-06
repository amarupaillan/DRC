import type { Sonda } from '@/contracts/huecos';
import { kicadCliStatus } from '@/server/kicad/locate';
import { listarCorridas } from '@/server/runs/almacen';

/** `conectado` cuando kicad-cli responde y ya produjo corridas reales con reporte. */
export const sonda: Sonda = async () => {
  const k = await kicadCliStatus();
  if (!k.available) return { tipo: 'error', detalle: k.error ?? 'kicad-cli no disponible.' };
  const runs = await listarCorridas();
  const conReporte = runs.filter((r) => r.result === 'findings' || r.result === 'no_findings');
  if (!conReporte.length) return { tipo: 'sin_conectar', detalle: `kicad-cli ${k.version} responde; todavía no ejecutó ninguna corrida.` };
  const errores = runs.filter((r) => r.result === 'tool_error').length;
  return { tipo: 'conectado', detalle: `kicad-cli ${k.version}: ${conReporte.length} DRC con reporte${errores ? ` y ${errores} con error del motor` : ''}. Sin shell, límite de 60 s.`, ruta: '/pcbqa' };
};
