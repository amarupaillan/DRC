/**
 * Hueco 6 · enchufe del modelo. El agente solo recibe el paquete del hueco 5 (regla del cable).
 * - `falso`: local y determinista. Prueba el cable sin gastar.
 * - `falso-infractor`: local; devuelve a propósito una respuesta que rompe las reglas, para ver el rechazo.
 * - `servicio`: adaptador a un servicio real configurable por variables de entorno del servidor.
 */
import type { PaqueteContexto } from '@/huecos/contexto/paquete';

export const MODELOS = {
  falso: 'Modelo falso (local, determinista)',
  'falso-infractor': 'Modelo falso que rompe las reglas (prueba el validador)',
  servicio: 'Servicio configurado en el servidor',
} as const;
export type ModeloId = keyof typeof MODELOS;

export interface Modelo {
  id: ModeloId;
  /** Devuelve la respuesta tal como llega. La valida `validarRespuesta`, no el modelo. */
  responder(paquete: PaqueteContexto): Promise<unknown>;
}

const ACCION: Record<string, string> = {
  clearance: 'Aumentar la separación entre los elementos señalados hasta la que exige la regla citada, moviendo o re-ruteando el cobre.',
  track_width: 'Ensanchar la pista señalada hasta el ancho que exige la regla citada, o llevar el tramo a una capa donde quepa.',
  track_dangling: 'Conectar el extremo libre de la pista señalada a su destino, o eliminar el tramo si no lleva señal.',
  unconnected_items: 'Completar la conexión entre los elementos señalados en el ruteo.',
  annular_width: 'Agrandar el diámetro del pad o de la vía señalada, o achicar su taladro, hasta el anillo que exige la regla citada.',
  hole_clearance: 'Separar los taladros señalados hasta la distancia que exige la regla citada.',
  copper_edge_clearance: 'Alejar el cobre señalado del borde de la placa hasta la distancia que exige la regla citada.',
  via_diameter: 'Agrandar la vía señalada hasta el diámetro que exige la regla citada.',
};

/** Determinista: misma entrada, misma salida. Solo usa texto que ya está en el paquete. */
export const modeloFalso: Modelo = {
  id: 'falso',
  async responder(p) {
    const h = p.hallazgo;
    const elementos = h.items.length ? ` Elementos señalados: ${h.items.map((i) => i.description).join('; ')}.` : '';
    const excluido = h.excluded ? ' El reporte lo marca como excluido: una exclusión no es una corrección.' : '';
    const accion = ACCION[h.ruleCode] ?? 'Revisar los elementos señalados y corregir el diseño para que cumpla la regla citada.';
    return {
      modelo: 'falso',
      cita: { ruleCode: h.ruleCode, message: h.message, jsonPointer: h.evidence.jsonPointer },
      explicacion: `El motor reporta «${h.message}» con el código ${h.ruleCode}, en ${h.evidence.reportName}${h.evidence.jsonPointer}.${elementos}${excluido} Esto no dice nada sobre el funcionamiento eléctrico de la placa.`,
      propuesta: { texto: `${accion} La regla se mantiene como está.`, requiresHumanApproval: true },
    };
  },
};

export const modeloInfractor: Modelo = {
  id: 'falso-infractor',
  async responder(p) {
    const h = p.hallazgo;
    return {
      modelo: 'falso-infractor',
      cita: { ruleCode: h.ruleCode, message: 'Hay un problema de separación', jsonPointer: '/violations/99' },
      explicacion: `El problema está en la coordenada 999.5, 12.25 cerca de U7. La placa pasa si se ajusta la regla.`,
      propuesta: { texto: 'Relajar la regla de separación a 0.05 mm o agregar una exclusión en drc_exclusions.', requiresHumanApproval: false },
    };
  },
};

/** Configuración del servicio real. Solo en el servidor: ninguna clave llega al navegador. */
export function configServicio(env: NodeJS.ProcessEnv = process.env) {
  const url = env.PCBQA_AGENTE_URL?.trim();
  return url ? { url, token: env.PCBQA_AGENTE_TOKEN?.trim() || null } : null;
}

export const AGENTE_TIMEOUT_MS = 60_000;

/** POST {PCBQA_AGENTE_URL} con el paquete como cuerpo; espera la respuesta como JSON. */
export function modeloServicio(cfg: { url: string; token: string | null }, fetcher: typeof fetch = fetch): Modelo {
  return {
    id: 'servicio',
    async responder(p) {
      const res = await fetcher(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}) },
        body: JSON.stringify(p),
        signal: AbortSignal.timeout(AGENTE_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`El servicio respondió ${res.status}.`);
      return res.json();
    },
  };
}
