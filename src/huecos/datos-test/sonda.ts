import type { Sonda } from '@/contracts/huecos';
import { evaluarDatosTest } from '@/server/pcbqa/datosTest';

/**
 * Corre los casos de `pcbqa/fixtures/esperado.json` con el motor real (o reutiliza la última evaluación si nada cambió)
 * y dice aciertos sobre el total. `conectado` solo con todos los casos evaluados por kicad-cli.
 */
export const sonda: Sonda = async () => {
  try {
    const ev = await evaluarDatosTest();
    const fallos = ev.casos.filter((c) => !c.acierto).map((c) => c.id);
    return {
      tipo: fallos.length ? 'error' : 'conectado',
      detalle: `${ev.aciertos}/${ev.total} aciertos con kicad-cli ${ev.engineVersion}${fallos.length ? `; fallan: ${fallos.join(', ')}` : ''}. Casos: sonda mínima A/B/inválido; falta la fixture de la demo (PCBQA-F2).`,
    };
  } catch (e) {
    return { tipo: 'error', detalle: `No se pudieron evaluar los datos de test: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}` };
  }
};
