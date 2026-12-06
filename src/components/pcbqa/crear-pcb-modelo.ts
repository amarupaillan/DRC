/**
 * Funciones puras de la hoja «Crear PCB» del panel Estudio. Sin React ni red: se prueban solas.
 * El motor decide. Nada de lo que se calcula aquí dice que una placa está aprobada.
 */

export const API_DISENO = '/api/agente/diseno';
/** crear_desde_prompt es una sola petición que puede durar varios minutos. */
export const TIEMPO_CREAR_MS = 1_200_000;
export const IDEA_MIN = 10;
export const IDEA_MAX = 1200;
/** Prompts que las recetas actuales (gps-usb, temperatura-usb) pueden construir de una vez. */
export const EJEMPLOS_CREAR = [
  'Un termómetro USB de 80 x 55 mm para mi bodega, que muestre la temperatura en el computador',
  'Un GPS USB para registrar recorridos de mi bicicleta, en una placa de 90 x 60 mm',
] as const;

// ---- Conexión -----------------------------------------------------------------

export interface AgenteDiseno { disponible: boolean; modelo?: string; etiqueta?: string; detalle?: string }
export type Conexion =
  | { tipo: 'local'; agente: AgenteDiseno }
  | { tipo: 'solo_local'; detalle: string }
  | { tipo: 'origen'; detalle: string }
  | { tipo: 'error'; detalle: string };

/**
 * Lee la respuesta de GET /api/agente/diseno. La ruta responde 404 en producción (también 404 en HTML
 * si no existe) y 403 fuera de localhost. Solo un 200 con el estado del agente cuenta como conectado.
 */
export function leerConexion(status: number, cuerpo: unknown): Conexion {
  if (status === 404) return { tipo: 'solo_local', detalle: 'Crear PCB solo funciona en el servidor local con KiCad. Este despliegue no lo tiene.' };
  if (status === 403) return { tipo: 'origen', detalle: 'Crear PCB solo funciona en el servidor local con KiCad. Abre el panel en localhost o 127.0.0.1.' };
  if (status !== 200) return { tipo: 'error', detalle: `GET ${API_DISENO} respondió ${status}.` };
  const agente = (cuerpo as { agente?: unknown } | null)?.agente;
  if (!agente || typeof agente !== 'object' || typeof (agente as AgenteDiseno).disponible !== 'boolean') {
    return { tipo: 'error', detalle: `GET ${API_DISENO} respondió sin el estado del agente.` };
  }
  return { tipo: 'local', agente: agente as AgenteDiseno };
}

// ---- Progreso -------------------------------------------------------------------

export interface ResumenSesion { id: string; idea: string; estado: string; actualizada: string }

/**
 * La sesión que creó esta petición. El id llega recién con la respuesta, así que se busca en la lista:
 * misma idea, actualizada desde el inicio y que no existía antes de pulsar el botón.
 */
export function sesionDeEstaCorrida(lista: readonly ResumenSesion[], idea: string, inicioMs: number, previas: readonly string[], toleranciaMs = 3000): string | null {
  const buscada = idea.trim();
  const hallada = lista.find((s) => !previas.includes(s.id) && s.idea.trim() === buscada && Date.parse(s.actualizada) >= inicioMs - toleranciaMs);
  return hallada?.id ?? null;
}

export function formatoDuracion(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

/** Una cifra sin fuente no se presenta como cero. */
export const cifra = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? 'no medido' : n.toLocaleString('es-CL'));

// ---- Pasos ----------------------------------------------------------------------

export const FASES_CREAR = [
  { id: 'construccion', nombre: 'CAD', origen: 'KICAD' },
  { id: 'ruteo', nombre: 'Ruteo', origen: 'FREEROUTING' },
  { id: 'drc', nombre: 'DRC', origen: 'MOTOR' },
  { id: 'erc', nombre: 'ERC', origen: 'MOTOR' },
  { id: 'paridad', nombre: 'Paridad', origen: 'MOTOR' },
  { id: 'electrica', nombre: 'Eléctrica', origen: 'MOTOR' },
] as const;
export type FaseCrear = typeof FASES_CREAR[number]['id'];
export type EstadoFaseMotor = 'not_executed' | 'completed' | 'findings' | 'tool_error';
export type EstadoPaso = 'hecho' | 'sin_agente' | 'hallazgos' | 'error_motor' | 'bloqueado' | 'fallo' | 'en_curso' | 'pendiente' | 'no_ejecutado';

export interface Paso { n: string; nombre: string; origen: string; estado: EstadoPaso; detalle: string }

export interface SesionParaPasos {
  mensajes: readonly { rol: 'usuario' | 'agente' | 'sistema' }[];
  plan: { estado: 'bloqueado' | 'propuesto'; bloqueos: readonly string[]; bloques: readonly unknown[] } | null;
  error: string | null;
  productoId?: string | null;
}

const MOTOR_A_PASO: Record<EstadoFaseMotor, EstadoPaso> = { completed: 'hecho', findings: 'hallazgos', tool_error: 'error_motor', not_executed: 'pendiente' };

/**
 * Los ocho pasos de un solo prompt: prompt, plan y las seis fases del producto.
 * Los dos primeros salen de la sesión; los demás, de revision.fases cuando ya existe el producto.
 * `parcial`: la petición se cortó sin respuesta y el servidor puede seguir. Lo que no tiene resultado
 * queda pendiente, no «no ejecutado».
 */
export function pasosCrear({ enCurso, sesion, fases, parcial = false }: {
  enCurso: boolean;
  parcial?: boolean;
  sesion: SesionParaPasos | null;
  fases: Partial<Record<FaseCrear, { estado: EstadoFaseMotor; detalle: string }>> | null;
}): Paso[] {
  const pasos: Paso[] = [];
  const agente = sesion?.mensajes.some((m) => m.rol === 'agente') ?? false;
  const plan = sesion?.plan ?? null;
  pasos.push({
    n: '01', nombre: 'Prompt leído', origen: 'AGENTE',
    estado: !sesion ? 'pendiente' : agente ? 'hecho' : plan ? 'sin_agente' : sesion.error && !enCurso ? 'fallo' : 'pendiente',
    detalle: !sesion ? 'Esperando la sesión.' : agente ? 'El agente leyó el prompt.'
      : plan ? 'El agente no respondió. El plan sale del catálogo y del texto del prompt.'
      : sesion.error ?? 'Leyendo el prompt.',
  });
  const bloqueado = !!plan && (plan.estado === 'bloqueado' || plan.bloqueos.length > 0);
  pasos.push({
    n: '02', nombre: 'Plan', origen: 'PLAN',
    estado: !plan ? 'pendiente' : bloqueado ? 'bloqueado' : 'hecho',
    detalle: !plan ? 'Sin plan todavía.' : bloqueado ? `Bloqueado por ${plan.bloqueos.length} ${plan.bloqueos.length === 1 ? 'motivo' : 'motivos'}. No se construye nada.` : `${plan.bloques.length} bloques del catálogo. Aprobado al pulsar «Crear la PCB».`,
  });
  FASES_CREAR.forEach((f, i) => {
    const fase = fases?.[f.id];
    pasos.push({
      n: String(i + 3).padStart(2, '0'), nombre: f.nombre, origen: f.origen,
      estado: bloqueado ? 'no_ejecutado' : fase ? MOTOR_A_PASO[fase.estado] : 'pendiente',
      detalle: bloqueado ? 'No se construyó: el plan quedó bloqueado.' : fase?.detalle ?? 'Sin resultado todavía.',
    });
  });
  // Mientras corre, el primer paso sin resultado es el que está en curso. Al terminar, lo que quedó sin
  // resultado no se ejecutó, salvo que la petición se haya cortado y el servidor pueda seguir.
  if (enCurso) {
    const k = pasos.findIndex((p) => p.estado === 'pendiente');
    if (k >= 0) pasos[k] = { ...pasos[k], estado: 'en_curso' };
  } else if (sesion && !parcial) {
    for (const p of pasos) if (p.estado === 'pendiente') p.estado = 'no_ejecutado';
  }
  return pasos;
}

export const pasoActual = (pasos: readonly Paso[]) => pasos.find((p) => p.estado === 'en_curso') ?? null;

/** Forma, tono y texto de cada estado. Reutiliza los de las etiquetas del panel; nunca dice «aprobada». */
export const ETIQUETA_PASO: Record<EstadoPaso, { tono: 'ok' | 'warn' | 'bad' | 'neutral' | 'accent'; forma: 'lleno' | 'medio' | 'hueco' | 'rombo' | 'triangulo'; texto: string }> = {
  hecho: { tono: 'ok', forma: 'lleno', texto: 'COMPLETADA' },
  sin_agente: { tono: 'warn', forma: 'triangulo', texto: 'SIN AGENTE' },
  hallazgos: { tono: 'bad', forma: 'rombo', texto: 'CON HALLAZGOS' },
  error_motor: { tono: 'warn', forma: 'triangulo', texto: 'ERROR DEL MOTOR' },
  bloqueado: { tono: 'bad', forma: 'rombo', texto: 'BLOQUEADO' },
  fallo: { tono: 'bad', forma: 'rombo', texto: 'FALLÓ' },
  en_curso: { tono: 'accent', forma: 'medio', texto: 'EN CURSO' },
  pendiente: { tono: 'neutral', forma: 'hueco', texto: 'PENDIENTE' },
  no_ejecutado: { tono: 'neutral', forma: 'hueco', texto: 'NO EJECUTADA' },
};

// ---- Resultado ------------------------------------------------------------------

/** Una frase literal sobre lo que midieron los motores. Nunca «aprobada». */
export function fraseResultado({ boardHash, pistas, drc }: {
  boardHash: string | null;
  pistas: number | null;
  /** errores y total cuentan solo lo vigente; excluidos, lo que el reporte marca como excluido. */
  drc: { result: 'no_findings' | 'findings' | 'tool_error' | 'not_executed'; errores: number; total: number; excluidos?: number } | null;
}): string {
  if (!boardHash) return 'No se pudo generar el CAD.';
  if (drc && drc.errores > 0) return `KiCad informa ${drc.errores} ${drc.errores === 1 ? 'error' : 'errores'} en el DRC.`;
  if (pistas === 0) return 'Componentes colocados. Todavía no hay pistas.';
  if (!drc || (drc.result !== 'findings' && drc.result !== 'no_findings')) return 'PCB con pistas. DRC pendiente o incompleto.';
  if (drc.total > 0) return `DRC terminó con ${drc.total} ${drc.total === 1 ? 'aviso' : 'avisos'} por revisar.`;
  const excluidos = drc.excluidos ?? 0;
  if (excluidos > 0) return `DRC terminó solo con ${excluidos} ${excluidos === 1 ? 'entrada excluida' : 'entradas excluidas'}. Falta la revisión funcional.`;
  return 'DRC terminó sin entradas. Falta la revisión funcional.';
}

export interface MensajeSesion { id: string; rol: 'usuario' | 'agente' | 'sistema'; texto: string; origen: string; fecha: string }

/** Junta repeticiones seguidas y deja el prompt más los últimos mensajes. */
export function resumirMensajes<M extends MensajeSesion>(mensajes: readonly M[], max = 10): { items: { mensaje: M; repeticiones: number }[]; omitidos: number } {
  const grupos: { mensaje: M; repeticiones: number }[] = [];
  for (const m of mensajes) {
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.mensaje.rol === m.rol && ultimo.mensaje.texto === m.texto && ultimo.mensaje.origen === m.origen) ultimo.repeticiones++;
    else grupos.push({ mensaje: m, repeticiones: 1 });
  }
  if (grupos.length <= max) return { items: grupos, omitidos: 0 };
  const cola = grupos.slice(-(max - 1));
  return { items: [grupos[0], ...cola], omitidos: grupos.length - cola.length - 1 };
}

/** Une las listas de «qué no se comprobó» sin repetir. */
export const sinRepetir = (...listas: readonly (readonly string[] | undefined)[]) => [...new Set(listas.flatMap((l) => l ?? []).map((s) => s.trim()).filter(Boolean))];
