/**
 * Los huecos del marco. Cada pieza del sistema enchufa en uno.
 * Regla: un hueco vacío lo dice. Nunca muestra un resultado que no tiene.
 * Solo la sesión base edita este archivo.
 */
export const HUECO_IDS = [
  'placa', 'reglas', 'motores', 'edicion', 'contexto', 'agente', 'aprendizaje', 'datos-test', 'panel',
  'conocimiento', 'metricas',
] as const;
export type HuecoId = (typeof HUECO_IDS)[number];

/** `equipo`: el enchufe lo construyen los agentes de los colegas (docs/PLAN-EQUIPO.md). */
export type Sesion = 'base' | 'motores' | 'panel' | 'equipo';

export interface HuecoDef {
  id: HuecoId;
  n: number;
  nombre: string;
  entra: string;
  sale: string;
  /** Sesión que puede escribir en `src/huecos/<id>/`. */
  sesion: Sesion;
}

/**
 * `sin_conectar`: no hay nada enchufado.
 * `ejemplo`: funciona solo con datos de ejemplo, rotulados (RU-16).
 * `conectado`: funciona con datos reales.
 * `error`: está enchufado y falló; `detalle` dice el motivo.
 */
export type HuecoEstadoTipo = 'sin_conectar' | 'ejemplo' | 'conectado' | 'error';

export interface HuecoEstado {
  tipo: HuecoEstadoTipo;
  /** Una línea, literal: qué hay, qué falta o por qué falló. */
  detalle: string;
  /** Ruta de la vista de este hueco dentro de la app, si existe. */
  ruta?: string;
}

/** Cada `src/huecos/<id>/sonda.ts` exporta una función con esta firma. Enchufar un hueco es implementarla. */
export type Sonda = () => Promise<HuecoEstado>;

export const HUECOS: readonly HuecoDef[] = [
  { id: 'placa', n: 1, nombre: 'Placa', entra: '.kicad_pcb · .kicad_pro · .kicad_dru', sale: 'Revisión con hash', sesion: 'motores' },
  { id: 'reglas', n: 2, nombre: 'Reglas', entra: 'Reglas de KiCad, fabricante, normas', sale: 'Reglas congeladas (rulesHash)', sesion: 'motores' },
  { id: 'motores', n: 3, nombre: 'Motores', entra: 'Una revisión', sale: 'PcbQaRun con hallazgos y notChecked', sesion: 'motores' },
  { id: 'edicion', n: 4, nombre: 'Manos (edición)', entra: 'Revisión + un cambio', sale: 'Revisión nueva; el original no cambia', sesion: 'equipo' },
  { id: 'contexto', n: 5, nombre: 'Contexto', entra: 'Hallazgos, evidencia, datos del usuario', sale: 'Paquete legible antes de enviarlo', sesion: 'panel' },
  { id: 'agente', n: 6, nombre: 'Agente (LLM)', entra: 'Solo el paquete del hueco 5', sale: 'Explicación y propuesta con evidencia', sesion: 'panel' },
  { id: 'aprendizaje', n: 7, nombre: 'Aprendizaje', entra: 'Decisión de la persona', sale: 'Ejemplos guardados', sesion: 'panel' },
  { id: 'datos-test', n: 8, nombre: 'Datos de test', entra: 'Placas con infracciones conocidas', sale: 'Aciertos sobre el total', sesion: 'motores' },
  { id: 'panel', n: 9, nombre: 'Panel', entra: 'Estado de todos los huecos', sale: 'Lo que ve la persona', sesion: 'panel' },
  { id: 'conocimiento', n: 10, nombre: 'Conocimiento', entra: 'Fichas técnicas con fuente', sale: 'Fichas que aplican a un hallazgo', sesion: 'equipo' },
  { id: 'metricas', n: 11, nombre: 'Métricas', entra: 'Una revisión', sale: 'Área, capas, pistas y vías, con fuente', sesion: 'equipo' },
] as const;
