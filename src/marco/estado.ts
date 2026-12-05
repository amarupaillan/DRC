import { HUECOS, type HuecoDef, type HuecoEstado, type HuecoId, type Sonda } from '@/contracts/huecos';
import { sonda as placa } from '@/huecos/placa/sonda';
import { sonda as reglas } from '@/huecos/reglas/sonda';
import { sonda as motores } from '@/huecos/motores/sonda';
import { sonda as edicion } from '@/huecos/edicion/sonda';
import { sonda as contexto } from '@/huecos/contexto/sonda';
import { sonda as agente } from '@/huecos/agente/sonda';
import { sonda as aprendizaje } from '@/huecos/aprendizaje/sonda';
import { sonda as datosTest } from '@/huecos/datos-test/sonda';
import { sonda as panel } from '@/huecos/panel/sonda';
import { sonda as conocimiento } from '@/huecos/conocimiento/sonda';
import { sonda as metricas } from '@/huecos/metricas/sonda';

const SONDAS: Record<HuecoId, Sonda> = {
  placa, reglas, motores, edicion, contexto, agente, aprendizaje, 'datos-test': datosTest, panel, conocimiento, metricas,
};

export interface HuecoConEstado extends HuecoDef {
  estado: HuecoEstado;
}

/** Una sonda que lanza no tumba el marco: ese hueco queda en `error` con el motivo. */
export async function estadoDelMarco(): Promise<HuecoConEstado[]> {
  return Promise.all(HUECOS.map(async (h) => {
    try {
      return { ...h, estado: await SONDAS[h.id]() };
    } catch (e) {
      return { ...h, estado: { tipo: 'error' as const, detalle: `La sonda falló: ${e instanceof Error ? e.message : String(e)}` } };
    }
  }));
}
