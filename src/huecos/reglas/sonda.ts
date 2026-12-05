import type { Sonda } from '@/contracts/huecos';
import { listRuns } from '@/server/pcbqa/store';

/** `conectado` solo si alguna corrida real congeló reglas propias (`rulesHash` no nulo). */
export const sonda: Sonda = async () => {
  const runs = (await listRuns()).filter((r) => !r.isSampleData);
  const withRules = runs.filter((r) => r.rulesHash !== null);
  if (withRules.length === 0) {
    return {
      tipo: 'sin_conectar',
      detalle: runs.length
        ? `rulesHash implementado; las ${runs.length} corridas usaron las reglas por defecto del motor (sin .kicad_pro ni .kicad_dru).`
        : 'rulesHash implementado; ninguna corrida real con .kicad_pro o .kicad_dru todavía.',
    };
  }
  const last = withRules[0];
  return {
    tipo: 'conectado',
    detalle: `${withRules.length} corridas con reglas congeladas. Última: ${last.projectId}/${last.revisionId}, rulesHash ${last.rulesHash!.slice(0, 12)}. Solo reglas de KiCad; fabricante y normas no conectados.`,
  };
};
