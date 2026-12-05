import type { Sonda } from '@/contracts/huecos';
import { kicadCliStatus } from '@/server/kicad/locate';
import { listRuns } from '@/server/pcbqa/store';

/** `conectado` solo si el motor terminó al menos una corrida real (`findings` o `no_findings`). */
export const sonda: Sonda = async () => {
  const k = await kicadCliStatus();
  if (!k.available) return { tipo: 'error', detalle: k.error ?? 'kicad-cli no disponible.' };
  const runs = (await listRuns()).filter((r) => !r.isSampleData);
  const done = runs.filter((r) => r.result === 'findings' || r.result === 'no_findings');
  const errors = runs.filter((r) => r.result === 'tool_error').length;
  if (done.length === 0) {
    return {
      tipo: 'sin_conectar',
      detalle: `kicad-cli ${k.version} responde. Ninguna corrida real completada${errors ? ` (${errors} con tool_error)` : ''}. Solo DRC; ERC no conectado.`,
    };
  }
  const last = runs[0];
  return {
    tipo: 'conectado',
    detalle: `kicad-cli ${k.version} · DRC: ${done.length} corridas completadas, ${errors} con tool_error. Última: ${last.result}. ERC no conectado.`,
  };
};
