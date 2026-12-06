import type { KicadCliStatus } from '@/server/kicad/locate';
import { SKILLS_AGENTE } from './skills';

export const AGENTE_CAPACIDADES_VERSION = 'pcbqa.agent-capabilities.v1' as const;

export type EstadoConexion = 'detectada' | 'sin_conectar';
export type EstadoHabilidad = 'conectado' | 'ejemplo' | 'sin_conectar';

export interface AgenteCapacidades {
  version: typeof AGENTE_CAPACIDADES_VERSION;
  habilidades: {
    id: string;
    nombre: string;
    estado: EstadoHabilidad;
    detalle: string;
    requiereAprobacionHumana: true;
  }[];
  conexiones: {
    id: string;
    nombre: string;
    estado: EstadoConexion;
    version: string | null;
    detalle: string;
  }[];
}

/**
 * Manifiesto honesto de habilidades y conexiones del agente.
 * `kicad-cli` detectado no equivale a que una herramienta lo ejecute desde el agente.
 */
export function construirCapacidades(kicad: KicadCliStatus, agenteValidadoEnPlacaReal = false): AgenteCapacidades {
  return {
    version: AGENTE_CAPACIDADES_VERSION,
    habilidades: [
      {
        id: SKILLS_AGENTE.explicarHallazgo.id,
        nombre: SKILLS_AGENTE.explicarHallazgo.nombre,
        estado: agenteValidadoEnPlacaReal ? 'conectado' : 'ejemplo',
        detalle: agenteValidadoEnPlacaReal
          ? 'Hay decisiones humanas registradas sobre respuestas de un modelo real y corridas reales; solo explica hallazgos, no modifica placas.'
          : 'La validación disponible usa el modelo falso y datos de ejemplo; no propone una edición ejecutable.',
        requiereAprobacionHumana: true,
      },
      {
        id: SKILLS_AGENTE.planificarEdicion.id,
        nombre: SKILLS_AGENTE.planificarEdicion.nombre,
        estado: 'sin_conectar',
        detalle: 'Falta el paquete de opciones geométricas verificadas y el adaptador Manos sobre una copia.',
        requiereAprobacionHumana: true,
      },
      {
        id: SKILLS_AGENTE.verificarVariante.id,
        nombre: SKILLS_AGENTE.verificarVariante.nombre,
        estado: 'sin_conectar',
        detalle: 'Falta ejecutar DRC y comparación sobre la revisión producida por Manos.',
        requiereAprobacionHumana: true,
      },
    ],
    conexiones: [
      {
        id: 'kicad-cli',
        nombre: 'KiCad CLI local',
        estado: kicad.available ? 'detectada' : 'sin_conectar',
        version: kicad.version,
        detalle: kicad.available
          ? 'Se detectó el ejecutable. El agente todavía no invoca herramientas de edición ni de test por esta conexión.'
          : kicad.error ?? 'No se encontró kicad-cli.',
      },
      {
        id: 'kicad-ipc',
        nombre: 'KiCad IPC local',
        estado: 'sin_conectar',
        version: null,
        detalle: 'No hay puente IPC registrado. La primera integración apunta a una copia de trabajo, nunca al original abierto.',
      },
      {
        id: 'manos',
        nombre: 'Manos · editor de placas',
        estado: 'sin_conectar',
        version: null,
        detalle: 'El hueco de edición no tiene adaptador conectado en esta rama.',
      },
      {
        id: 'freerouting',
        nombre: 'FreeRouting',
        estado: 'sin_conectar',
        version: null,
        detalle: 'Candidato para ruteo DSN/SES; no está instalado ni habilitado como herramienta.',
      },
    ],
  };
}
