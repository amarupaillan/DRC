import type { Sonda } from '@/contracts/huecos';
import { loadExamples } from '@/server/examples';

export const sonda: Sonda = async () => {
  try {
    const ex = await loadExamples();
    return { tipo: 'ejemplo', detalle: `${ex.runs.length} corridas y ${ex.comparisons.length} comparación de ejemplo, escritas a mano. Sin fixtures reales.` };
  } catch (e) {
    return { tipo: 'error', detalle: `Los ejemplos no cumplen el contrato: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}` };
  }
};
