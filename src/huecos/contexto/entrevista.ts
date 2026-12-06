/**
 * Hueco 5 · Contexto. Entrevista que llena la ficha de producto (CONOCIMIENTO-PRACTICO A9).
 *
 * Es un árbol fijo: cada respuesta escribe campos conocidos. No hay modelo de lenguaje en la
 * entrada, así que nada se inventa. «No sé» deja el campo en `null` y lo marca como abierto.
 * Código puro (cliente y servidor): el servidor reconstruye la ficha desde las respuestas y
 * no confía en lo que arme el navegador.
 */
import { z } from 'zod';
import { buscarCredencial, type FichaParaAgente } from './paquete';
export { FichaParaAgente } from './paquete';

export const FICHA_VERSION = 'pcbqa.ficha.v1' as const;

/** Qué puede hacer el sistema hoy con esa opción. Sale de ROADMAP-DISENO y C2; no de una corrida. */
export type Disponibilidad = 'hoy' | 'parcial' | 'aun_no';

export interface Opcion {
  id: string;
  texto: string;
  detalle?: string;
  disponibilidad?: Disponibilidad;
  /** Si existe, la opción no se puede elegir y este es el motivo. */
  bloqueada?: string;
  /** Pide un dato extra antes de aceptar la respuesta. */
  pide?: 'medidas' | 'referencias';
  /** Campos de la ficha que escribe. `null` = no sabe. */
  escribe: Record<string, unknown>;
}

export interface Pregunta {
  id: string;
  texto: string;
  porque: string;
  tipo: 'opciones' | 'texto';
  opciones: Opcion[];
  /** Solo para tipo texto. */
  ejemplo?: string;
  campoTexto?: string;
}

export type Modo = 'idea' | 'placa';

export const Respuesta = z.object({
  opcionId: z.string().max(40).optional(),
  texto: z.string().max(280).optional(),
  medidas: z.object({ largo_mm: z.number().positive().max(2000), ancho_mm: z.number().positive().max(2000) }).strict().optional(),
  referencias: z.array(z.string().regex(/^[A-Za-z]{1,4}[0-9]{1,4}$/)).min(1).max(40).optional(),
}).strict();
export type Respuesta = z.infer<typeof Respuesta>;
export type Respuestas = Record<string, Respuesta>;

const NO_SE = (campos: string[], detalle = 'Queda como pregunta abierta'): Opcion => ({
  id: 'no_se', texto: 'No sé', detalle, escribe: Object.fromEntries(campos.map((c) => [c, null])),
});

const MODO: Pregunta = {
  id: 'modo',
  texto: '¿Con qué empiezas?',
  porque: 'Desde cero, el sistema diseña la placa. Con una placa existente, la mide y la mejora.',
  tipo: 'opciones',
  opciones: [
    { id: 'idea', texto: 'Tengo una idea', detalle: 'El sistema diseña la placa', disponibilidad: 'parcial', escribe: {} },
    { id: 'placa', texto: 'Tengo una placa', detalle: 'Achicarla, cambiar su forma o hacerla más eficiente', disponibilidad: 'hoy', escribe: {} },
  ],
};

const IDEA: Pregunta[] = [
  {
    id: 'descripcion', texto: 'Cuéntalo en una frase.', porque: 'Se guarda textual, sin editar. De aquí salen las funciones.',
    tipo: 'texto', opciones: [], ejemplo: 'Ej.: un sensor de temperatura con batería que avisa por Wi-Fi', campoTexto: 'producto.descripcion_del_usuario',
  },
  {
    id: 'forma', texto: '¿Dónde va a vivir la placa?', porque: 'La envolvente se define primero: fija el contorno.', tipo: 'opciones',
    opciones: [
      { id: 'caja', texto: 'Dentro de una caja', escribe: { 'envolvente.forma': 'caja' } },
      { id: 'cuerpo', texto: 'En el cuerpo', detalle: 'Pulsera, brazo de lentes', escribe: { 'envolvente.forma': 'pulsera', 'envolvente.montaje': 'cuerpo' } },
      { id: 'panel', texto: 'En una pared o panel', escribe: { 'envolvente.forma': 'panel', 'envolvente.montaje': 'pared' } },
      { id: 'libre', texto: 'Da igual', detalle: 'El sistema propone', escribe: { 'envolvente.forma': 'libre' } },
    ],
  },
  {
    id: 'medidas', texto: '¿Qué tamaño máximo?', porque: 'Si no hay medidas, un objeto de referencia sirve.', tipo: 'opciones',
    opciones: [
      { id: 'mm', texto: 'Lo sé en milímetros', detalle: 'Largo × ancho', pide: 'medidas', escribe: {} },
      { id: 'tarjeta', texto: 'Del tamaño de una tarjeta', detalle: '≈ 85 × 54 mm', escribe: { 'envolvente.objeto_de_referencia': 'tarjeta de crédito (≈ 85 × 54 mm)' } },
      { id: 'fosforos', texto: 'Una caja de fósforos', detalle: '≈ 50 × 35 mm', escribe: { 'envolvente.objeto_de_referencia': 'caja de fósforos (≈ 50 × 35 mm)' } },
      NO_SE(['envolvente.largo_max_mm', 'envolvente.ancho_max_mm']),
    ],
  },
  {
    id: 'energia', texto: '¿Con qué se alimenta?', porque: 'Cambia los bloques de potencia y el riesgo.', tipo: 'opciones',
    opciones: [
      { id: 'usb_c', texto: 'USB-C', disponibilidad: 'hoy', escribe: { 'energia.fuente': 'usb_c' } },
      { id: 'bateria', texto: 'Batería', detalle: 'Con carga por USB-C', disponibilidad: 'hoy', escribe: { 'energia.fuente': 'bateria' } },
      { id: '12_24vdc', texto: '12–24 V DC', disponibilidad: 'parcial', escribe: { 'energia.fuente': '12_24vdc' } },
      { id: 'red_ac', texto: 'Enchufe de 220 V', detalle: 'Solo asiste (C2 · nivel C)', disponibilidad: 'aun_no', escribe: { 'energia.fuente': 'red_ac' } },
    ],
  },
  {
    id: 'conectividad', texto: '¿Cómo se comunica?', porque: 'La radio usa un módulo certificado; la antena queda en «solo asiste».', tipo: 'opciones',
    opciones: [
      { id: 'wifi', texto: 'Wi-Fi', detalle: 'Módulo ESP32', disponibilidad: 'parcial', escribe: { conectividad: ['wifi'] } },
      { id: 'bluetooth', texto: 'Bluetooth', disponibilidad: 'parcial', escribe: { conectividad: ['bluetooth'] } },
      { id: 'cable', texto: 'Por cable', disponibilidad: 'hoy', escribe: { conectividad: ['cable'] } },
      { id: 'ninguna', texto: 'No se comunica', disponibilidad: 'hoy', escribe: { conectividad: [] } },
    ],
  },
  {
    id: 'unidades', texto: '¿Cuántas vas a hacer?', porque: 'Decide módulo o chip y el costo objetivo.', tipo: 'opciones',
    opciones: [
      { id: 'prototipo', texto: 'Un prototipo', detalle: '1 a 10', escribe: { 'negocio.unidades': '1-10' } },
      { id: 'serie', texto: 'Una serie chica', detalle: '100 a 1000', escribe: { 'negocio.unidades': '100-1000' } },
      { id: 'produccion', texto: 'Producción', detalle: 'Más de 1000', escribe: { 'negocio.unidades': '1000+' } },
      NO_SE(['negocio.unidades']),
    ],
  },
];

const PLACA_ORIGEN: Pregunta = {
  id: 'placa', texto: '¿Qué placa?', porque: 'Se trabaja siempre en una copia: el original no cambia.', tipo: 'opciones',
  opciones: [
    { id: 'revision', texto: 'Una revisión que subí al panel', detalle: '.kicad_pcb ya medido con el DRC', disponibilidad: 'hoy', escribe: { 'mejora.placa': 'revision_del_panel' } },
    { id: 'modulo_stm32', texto: 'Módulo STM32 de ejemplo', detalle: 'pcb modulo-ejemplo', disponibilidad: 'hoy', escribe: { 'mejora.placa': 'modulo_stm32_ejemplo' } },
    { id: 'raspberry', texto: 'Raspberry Pi CM4 / CM5 IO', detalle: 'Referencia de solo lectura', disponibilidad: 'aun_no', bloqueada: 'Solo vista: achicarla exige autorruteo y confirmar la licencia del diseño.', escribe: {} },
  ],
};

const PLACA_OBJETIVO: Pregunta = {
  id: 'objetivo', texto: '¿Qué quieres cambiar?', porque: 'Una meta por vez. Se mide antes y después.', tipo: 'opciones',
  opciones: [
    { id: 'achicar', texto: 'Achicarla', detalle: 'Menor área de contorno', disponibilidad: 'parcial', escribe: { 'mejora.objetivo': 'achicar' } },
    { id: 'forma', texto: 'Cambiar su forma', detalle: 'Redonda, esquinas, otra medida', disponibilidad: 'aun_no', escribe: { 'mejora.objetivo': 'forma' } },
    { id: 'eficiente', texto: 'Hacerla más eficiente', detalle: 'Piezas, ruteo, capas', disponibilidad: 'hoy', escribe: { 'mejora.objetivo': 'eficiente' } },
  ],
};

const PLACA_META: Record<string, Pregunta> = {
  achicar: {
    id: 'meta', texto: '¿Cuánto más chica?', porque: 'Sin autorruteador, mover piezas deja pistas sueltas: el margen es chico.', tipo: 'opciones',
    opciones: [
      { id: 'max', texto: 'Lo más que se pueda', detalle: 'Sin hallazgos nuevos', escribe: { 'mejora.meta': { tipo: 'area_minima' } } },
      { id: 'menos10', texto: '10 % menos', escribe: { 'mejora.meta': { tipo: 'reducir_area', porcentaje: 10 } } },
      { id: 'menos25', texto: '25 % menos', detalle: 'Probablemente exige rutear de nuevo', escribe: { 'mejora.meta': { tipo: 'reducir_area', porcentaje: 25 } } },
      { id: 'mm', texto: 'Medida exacta', detalle: 'Largo × ancho', pide: 'medidas', escribe: {} },
    ],
  },
  forma: {
    id: 'meta', texto: '¿Qué forma?', porque: 'Generar el contorno desde medidas es el paso 8 del roadmap: se registra, aún no se construye.', tipo: 'opciones',
    opciones: [
      { id: 'mm', texto: 'Rectángulo de otra medida', pide: 'medidas', disponibilidad: 'aun_no', escribe: {} },
      { id: 'redonda', texto: 'Redonda', disponibilidad: 'aun_no', escribe: { 'mejora.meta': { tipo: 'forma', forma: 'redonda' } } },
      { id: 'esquinas', texto: 'Esquinas redondeadas', disponibilidad: 'aun_no', escribe: { 'mejora.meta': { tipo: 'forma', forma: 'esquinas_redondeadas' } } },
    ],
  },
  eficiente: {
    id: 'meta', texto: '¿Eficiente en qué?', porque: 'Solo se ofrece lo que el sistema mide. Lo que empeora se declara.', tipo: 'opciones',
    opciones: [
      { id: 'piezas', texto: 'Menos piezas', detalle: 'Fusionar pasivos equivalentes', disponibilidad: 'hoy', escribe: { 'mejora.meta': { tipo: 'menos_piezas' } } },
      { id: 'ruteo', texto: 'Ruteo más simple', detalle: 'En una red lenta', disponibilidad: 'hoy', escribe: { 'mejora.meta': { tipo: 'ruteo_simple' } } },
      { id: 'capas', texto: 'Menos capas', detalle: 'Solo asiste (C2 · nivel C)', disponibilidad: 'aun_no', escribe: { 'mejora.meta': { tipo: 'menos_capas' } } },
      { id: 'termico', texto: 'Mejor temperatura', detalle: 'No se mide todavía', disponibilidad: 'aun_no', bloqueada: 'El sistema no mide temperatura: no hay cómo comprobar la mejora.', escribe: {} },
    ],
  },
};

const PLACA_FIJAS: Pregunta = {
  id: 'fijas', texto: '¿Qué no se puede mover?', porque: 'Lo fijo se respeta aunque achicar lo pida.', tipo: 'opciones',
  opciones: [
    { id: 'nada', texto: 'Nada es fijo', escribe: { 'envolvente.posiciones_fijas': [] } },
    { id: 'borde', texto: 'Los conectores del borde', detalle: 'Se detectan en la placa', escribe: { 'envolvente.posiciones_fijas': [{ elemento: 'conectores', ubicacion: 'borde' }] } },
    { id: 'elegir', texto: 'Elijo piezas', detalle: 'Referencias, p. ej. J1, U3', pide: 'referencias', escribe: {} },
  ],
};

/** Las preguntas en orden, según lo que ya se respondió. */
export function secuencia(r: Respuestas): Pregunta[] {
  const modo = r.modo?.opcionId;
  if (modo === 'idea') return [MODO, ...IDEA];
  if (modo === 'placa') {
    const meta = PLACA_META[r.objetivo?.opcionId ?? ''];
    return [MODO, PLACA_ORIGEN, PLACA_OBJETIVO, ...(meta ? [meta] : []), PLACA_FIJAS];
  }
  return [MODO];
}

export function opcionDe(p: Pregunta, r: Respuesta | undefined): Opcion | undefined {
  return r?.opcionId ? p.opciones.find((o) => o.id === r.opcionId) : undefined;
}

/** null si la respuesta vale para esa pregunta; si no, el motivo en palabras de la persona. */
export function revisarRespuesta(p: Pregunta, r: Respuesta): string | null {
  const ok = Respuesta.safeParse(r);
  if (!ok.success) return 'La respuesta no tiene el formato esperado.';
  if (p.tipo === 'texto') {
    const t = r.texto?.trim() ?? '';
    if (!t) return 'Escribe una frase.';
    const cred = buscarCredencial(t);
    if (cred) return `Parece incluir ${cred}. Quítalo: la ficha no guarda credenciales.`;
    return null;
  }
  const o = opcionDe(p, r);
  if (!o) return 'Esa opción no existe para esta pregunta.';
  if (o.bloqueada) return o.bloqueada;
  if (o.pide === 'medidas' && !r.medidas) return 'Faltan el largo y el ancho en milímetros.';
  if (o.pide === 'referencias' && !r.referencias?.length) return 'Escribe al menos una referencia, p. ej. J1.';
  return null;
}

/** Quita las respuestas que dejaron de aplicar (por ejemplo, la meta de otro objetivo). */
export function podar(r: Respuestas): Respuestas {
  const out: Respuestas = {};
  for (const p of secuencia(r)) if (r[p.id]) out[p.id] = r[p.id];
  // La meta depende del objetivo: si cambió, la meta guardada era de otra pregunta.
  if (out.meta && !opcionDe(secuencia(out).find((p) => p.id === 'meta') ?? MODO, out.meta)) delete out.meta;
  return out;
}

export interface CampoFicha { campo: string; valor: unknown; origen: 'usuario' | 'no_sabe'; pregunta: string }

function escribe(p: Pregunta, r: Respuesta): Record<string, unknown> {
  if (p.tipo === 'texto') return { [p.campoTexto!]: r.texto!.trim() };
  const o = opcionDe(p, r)!;
  if (o.pide === 'medidas') {
    const m = r.medidas!;
    return p.id === 'medidas'
      ? { 'envolvente.largo_max_mm': m.largo_mm, 'envolvente.ancho_max_mm': m.ancho_mm }
      : { 'mejora.meta': { tipo: p === PLACA_META.forma ? 'forma' : 'medida_exacta', forma: 'rectangular', largo_mm: m.largo_mm, ancho_mm: m.ancho_mm } };
  }
  if (o.pide === 'referencias') return { 'envolvente.posiciones_fijas': r.referencias!.map((ref) => ({ elemento: ref.toUpperCase(), ubicacion: 'actual' })) };
  return o.escribe;
}

/** Campos de A9 que la rama «idea» deja para la etapa 2 (se proponen con motivo o se preguntan). */
export const CAMPOS_ETAPA_2 = ['funciones', 'uso.interior_exterior', 'procesamiento.ia', 'usuario.interfaz', 'negocio.costo_objetivo_unidad'] as const;

export type EstadoEntrevista =
  | { completa: false; siguiente: Pregunta; campos: CampoFicha[] }
  | { completa: true; modo: Modo; campos: CampoFicha[]; abiertas: string[] };

/** Recorre el árbol con las respuestas dadas. Se detiene en la primera pregunta sin respuesta válida. */
export function recorrer(r: Respuestas): EstadoEntrevista {
  const campos: CampoFicha[] = [];
  for (const p of secuencia(r)) {
    const resp = r[p.id];
    if (!resp || revisarRespuesta(p, resp)) return { completa: false, siguiente: p, campos };
    if (p.id === 'modo') continue;
    for (const [campo, valor] of Object.entries(escribe(p, resp))) {
      campos.push({ campo, valor, origen: valor === null ? 'no_sabe' : 'usuario', pregunta: p.id });
    }
  }
  const modo = r.modo!.opcionId as Modo;
  const abiertas = [...campos.filter((c) => c.origen === 'no_sabe').map((c) => c.campo), ...(modo === 'idea' ? CAMPOS_ETAPA_2 : [])];
  return { completa: true, modo, campos, abiertas };
}

export const FichaGuardada = z.object({
  version: z.literal(FICHA_VERSION),
  id: z.string(),
  guardadoEn: z.string(),
  modo: z.enum(['idea', 'placa']),
  respuestas: z.record(z.string(), Respuesta),
  campos: z.array(z.object({ campo: z.string(), valor: z.unknown(), origen: z.enum(['usuario', 'no_sabe']), pregunta: z.string() }).strict()),
  abiertas: z.array(z.string()),
}).strict();
export type FichaGuardada = z.infer<typeof FichaGuardada>;

export function paraAgente(f: FichaGuardada): FichaParaAgente {
  return { fichaId: f.id, modo: f.modo, campos: f.campos.map(({ campo, valor, origen }) => ({ campo, valor, origen })), abiertas: f.abiertas };
}

/** Ficha como YAML legible, agrupada por bloque de A9. Solo para mostrar. */
export function fichaYaml(campos: CampoFicha[], abiertas: string[] = []): string {
  const grupos = new Map<string, string[]>();
  const linea = (campo: string, texto: string) => {
    const [g, ...resto] = campo.split('.');
    const k = resto.length ? g : '';
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k)!.push(resto.length ? `  ${resto.join('.')}: ${texto}` : `${g}: ${texto}`);
  };
  for (const c of campos) linea(c.campo, c.origen === 'no_sabe' ? 'null  # no sabe' : `${JSON.stringify(c.valor)}  # usuario`);
  for (const a of abiertas) if (!campos.some((c) => c.campo === a)) linea(a, 'null  # etapa 2');
  return [...grupos.entries()].map(([g, ls]) => (g ? `${g}:\n${ls.join('\n')}` : ls.join('\n'))).join('\n');
}
