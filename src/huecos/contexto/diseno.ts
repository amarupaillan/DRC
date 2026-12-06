import { z } from 'zod';
import { FichaDivisor } from './laboratorio';
import { VERSION_CICLO,EstadoCiclo } from './ciclo-producto';
import { ConstruccionDiseno } from './construccion';

export const FamiliasDiseno = z.enum(['gps', 'temperatura', 'divisor', 'raspberry', 'otro']);
export type FamiliaDiseno = z.infer<typeof FamiliasDiseno>;
export const CAMPOS_DISENO = {
  funcion: 'Qué debe hacer', montaje: 'Carcasa y montaje', energia: 'Cómo se alimentará',
  autonomia: 'Tiempo entre cargas', conectores: 'Conectores accesibles', antena: 'Antena y ubicación',
  control: 'Equipo que controlará', interfaz: 'Cómo verás los datos', dimensiones: 'Tamaño disponible',
} as const;
export const CampoDiseno = z.enum(Object.keys(CAMPOS_DISENO) as [keyof typeof CAMPOS_DISENO, ...(keyof typeof CAMPOS_DISENO)[]]);
export type CampoDiseno = z.infer<typeof CampoDiseno>;
const texto = z.string().trim().min(1).max(1200);
export const FuenteDiseno = z.object({ id: z.string(), titulo: z.string(), documento: z.string(), seccion: z.string(),
  sha256: z.string(), extracto: z.string(), enlaces: z.array(z.string()), nivel: z.enum(['documentacion', 'ejemplo', 'fabricante']) });
export type FuenteDiseno = z.infer<typeof FuenteDiseno>;
export const RequisitoDiseno = z.object({ campo: CampoDiseno, valor: texto.nullable(), origen: z.enum(['usuario', 'pendiente']), mensajeId: z.string().uuid().nullable() });
export const PreguntaDiseno = z.object({ campo: CampoDiseno, texto, opciones: z.array(texto).max(5), motivo: texto });
export type PreguntaDiseno = z.infer<typeof PreguntaDiseno>;
export const PropuestaDecision = z.object({id:z.string().uuid(),campo:CampoDiseno,valor:texto,motivo:texto,fuentes:z.array(z.string()).min(1).max(8)});
export const PlanDiseno = z.object({ id: z.string().uuid(), hash: z.string(), requisitosHash: z.string(),
  familia: FamiliasDiseno, bloques: z.array(z.object({ id: z.string(), nombre: z.string(), fuentes: z.array(z.string()), construible: z.boolean() })),
  fuentes: z.array(FuenteDiseno), bloqueos: z.array(z.string()), ficha: FichaDivisor.nullable(), cargaEsfuerzo: z.tuple([z.number(), z.number()]).nullable(),
  pruebas: z.array(z.object({ nombre: z.string(), estado: z.enum(['disponible', 'not_executed']), motivo: z.string() })),
  requiresHumanApproval: z.literal(true), creado: z.string(), modelo: z.string(), estado: z.enum(['bloqueado', 'propuesto']),
  automatizacion:z.literal(VERSION_CICLO).optional(),construccion:ConstruccionDiseno.nullable().optional(), limitaciones:z.array(z.string()).optional(),
});
export type PlanDiseno = z.infer<typeof PlanDiseno>;
export const SesionDiseno = z.object({ version: z.literal('pcbqa.diseno-local.v1'), id: z.string().uuid(), creada: z.string(), actualizada: z.string(), revision: z.number().int().nonnegative(),
  idea: texto, familia: FamiliasDiseno,
  estado: z.enum(['aclarando', 'sin_conectar', 'error_agente', 'plan_propuesto', 'bloqueado', 'artefactos']),
  mensajes: z.array(z.object({ id: z.string().uuid(), rol: z.enum(['usuario', 'agente', 'sistema']), texto, fecha: z.string(), origen: z.string() })).max(100),
  requisitos: z.array(RequisitoDiseno), pregunta: PreguntaDiseno.nullable(), plan: PlanDiseno.nullable(),
  revisionCad: z.string().uuid().nullable(), fichaTecnica: FichaDivisor.nullable(), cargaEsfuerzo: z.tuple([z.number().positive(), z.number().positive()]).nullable(),
  fuentes: z.array(FuenteDiseno), error: z.string().nullable(),
  propuestas: z.array(PropuestaDecision).max(9).default([]),
  cicloEstado:EstadoCiclo.shape.estado.optional(),cicloId:z.string().uuid().optional(),productoId:z.string().uuid().nullable().optional(),
  isSampleData:z.boolean().optional(),
  unSoloPrompt:z.boolean().optional(),
  evidenciaProductoId:z.string().uuid().nullable().optional(),
  aprobacion: z.object({ planId: z.string().uuid(), planHash: z.string(), requisitosHash: z.string(), fecha: z.string() }).nullable(),
});
export type SesionDiseno = z.infer<typeof SesionDiseno>;
const id = z.string().uuid(), revision = z.number().int().nonnegative();
export const PeticionDiseno = z.discriminatedUnion('accion', [
  z.object({ accion: z.literal('iniciar'), idea: texto.min(10), unSoloPrompt: z.boolean().optional() }).strict(),
  // Un solo prompt: entrevista de un turno, plan con hipótesis visibles y, si la persona lo autoriza
  // en la misma petición, construcción y medición del plan cuando queda sin bloqueos.
  z.object({ accion: z.literal('crear_desde_prompt'), idea: texto.min(10), autorizarConstruccion: z.boolean() }).strict(),
  z.object({ accion: z.literal('responder'), id, revision, campo: CampoDiseno, respuesta: texto }).strict(),
  z.object({ accion: z.literal('editar'), id, revision, campo: CampoDiseno, respuesta: texto }).strict(),
  z.object({ accion: z.literal('continuar'), id, revision }).strict(),
  z.object({ accion:z.literal('preparar'),id,revision }).strict(),
  z.object({ accion:z.literal('inspeccionar'),id,revision }).strict(),
  z.object({accion:z.literal('reparar_automaticamente'),id,revision,aprobada:z.literal(true),boardHash:z.string().regex(/^[a-f0-9]{64}$/),version:z.literal(VERSION_CICLO)}).strict(),
  z.object({accion:z.literal('detener_ciclo'),id,revision}).strict(),
  z.object({ accion:z.literal('recomprobar'),id,revision }).strict(),
  z.object({ accion:z.literal('proponer_reparacion'),id,revision }).strict(),
  z.object({ accion:z.literal('aplicar_reparacion'),id,revision,propuestaId:id,propuestaHash:z.string().regex(/^[a-f0-9]{64}$/),aprobada:z.literal(true) }).strict(),
  z.object({ accion:z.literal('ejecutar'),id,revision,fase:z.enum(['ruteo','drc','erc','paridad','electrica']) }).strict(),
  z.object({ accion: z.literal('aceptar'), id, revision, propuestaId:id }).strict(),
  z.object({ accion: z.literal('tecnica'), id, revision, ficha: FichaDivisor.nullable(), cargaEsfuerzo: z.tuple([z.number().positive(), z.number().positive()]).refine(([a,b])=>a<=b).nullable() }).strict(),
  z.object({ accion: z.literal('construir'), id, revision, planId: id, planHash: z.string().regex(/^[a-f0-9]{64}$/), aprobada: z.literal(true) }).strict(),
]);

export const PREGUNTAS_DISENO: Record<CampoDiseno, PreguntaDiseno> = {
  funcion: { campo: 'funcion', texto: '¿Qué debe hacer el dispositivo en el uso diario?', opciones: [], motivo: 'Esto define las funciones y los bloques necesarios.' },
  montaje: { campo: 'montaje', texto: '¿Dónde se montará? ¿Irá dentro de una carcasa?', opciones: ['En una bicicleta', 'En una pared', 'En una caja sobre una mesa'], motivo: 'El montaje condiciona el espacio y lo que debe quedar accesible.' },
  energia: { campo: 'energia', texto: '¿Cómo quieres alimentarlo?', opciones: ['Por USB', 'Con batería recargable', 'Con una fuente externa', 'No sé, recomiéndame'], motivo: 'La alimentación cambia los bloques necesarios.' },
  autonomia: { campo: 'autonomia', texto: '¿Cuánto tiempo te gustaría usarlo entre cargas?', opciones: ['Una jornada', 'Varios días', 'No sé, recomiéndame'], motivo: 'Para elegir batería y modos de funcionamiento necesitamos este objetivo.' },
  conectores: { campo: 'conectores', texto: '¿Qué conexiones físicas deben quedar accesibles?', opciones: ['USB para alimentación y datos', 'Conectores para sensores externos', 'No sé, recomiéndame'], motivo: 'Los conectores y cables deben encajar en la carcasa y en el equipo.' },
  antena: { campo: 'antena', texto: '¿La antena debe quedar dentro de la carcasa o puede ser externa?', opciones: ['Dentro de la carcasa', 'Puede ser externa', 'No sé, recomiéndame'], motivo: 'La antena y su ubicación son parte del diseño del receptor.' },
  control: { campo: 'control', texto: '¿Qué equipo debe controlar y cómo se conectará a él?', opciones: ['Solo medir y mostrar', 'Controlar un equipo mediante una interfaz externa', 'Todavía no lo sé'], motivo: 'Medir temperatura y actuar sobre un equipo requieren arquitecturas diferentes.' },
  interfaz: { campo: 'interfaz', texto: '¿Cómo quieres consultar los datos?', opciones: ['En una pantalla', 'Desde el teléfono', 'Descargándolos por cable', 'No sé, recomiéndame'], motivo: 'Esto define visualización, comunicación y almacenamiento.' },
  dimensiones: { campo: 'dimensiones', texto: '¿Qué tamaño aproximado puede ocupar? Puedes compararlo con un objeto.', opciones: ['El tamaño todavía es flexible', 'Debe entrar en una carcasa existente'], motivo: 'No fijaremos dimensiones numéricas sin una medida o una propuesta revisable.' },
};

const RECOMIENDAME = 'No sé, recomiéndame';
/**
 * Preguntas propias de una familia. Reemplazan a la genérica del mismo campo.
 * En Raspberry solo se ofrecen opciones con bloque en la referencia CM4 IO
 * (`knowledge/diseno/referencias/cm4io/bloques.json`): entrada-dc (jack de 12 V), ethernet, usb-hub, hdmi y gpio40.
 * Esa referencia no tiene entrada de 5 V por USB-C ni etapa de alimentación PoE (solo las tomas PoE del Ethernet).
 */
export const PREGUNTAS_FAMILIA: Partial<Record<FamiliaDiseno, Partial<Record<CampoDiseno, PreguntaDiseno>>>> = {
  gps: {
    funcion: { ...PREGUNTAS_DISENO.funcion, texto: '¿Quieres guardar recorridos o consultar la ubicación a distancia?', opciones: ['Guardar recorridos y descargarlos después', 'Consultar la ubicación a distancia', 'Las dos cosas', RECOMIENDAME] },
  },
  temperatura: {
    funcion: { ...PREGUNTAS_DISENO.funcion, texto: '¿Quieres medir la temperatura o también controlar un equipo?', opciones: ['Solo medir y mostrar', 'Medir y controlar un equipo', RECOMIENDAME] },
  },
  raspberry: {
    montaje: { campo: 'montaje', texto: '¿Dónde irá la placa? ¿Dentro de una caja?', opciones: ['En una caja de escritorio', 'En un rack o panel', 'Placa abierta sobre separadores', RECOMIENDAME], motivo: 'El montaje condiciona el espacio y los conectores que deben quedar en el borde.' },
    energia: { campo: 'energia', texto: '¿Cómo quieres alimentar la placa?', opciones: ['12 V por jack DC (como la CM4 IO)', RECOMIENDAME], motivo: 'El compositor solo tiene la entrada de 12 V por jack DC de la CM4 IO. No hay bloque para 5 V por USB-C ni para alimentar por PoE: la referencia solo lleva las tomas PoE del Ethernet.' },
    conectores: { campo: 'conectores', texto: '¿Qué conectores deben quedar accesibles?', opciones: ['Ethernet y USB', 'HDMI para un monitor', 'Cabezal GPIO de 40 pines', RECOMIENDAME], motivo: 'Solo se ofrecen conectores con bloque en la referencia CM4 IO. Puedes escribir varios.' },
    interfaz: { campo: 'interfaz', texto: '¿Cómo vas a usar la placa: con monitor o por red?', opciones: ['Con monitor por HDMI', 'Por red, sin pantalla', RECOMIENDAME], motivo: 'Esto define si la placa necesita HDMI o basta con Ethernet.' },
  },
};

/** Pregunta que corresponde a un campo en una familia. */
export function preguntaDiseno(familia: FamiliaDiseno, campo: CampoDiseno): PreguntaDiseno {
  return PREGUNTAS_FAMILIA[familia]?.[campo] ?? PREGUNTAS_DISENO[campo];
}

/** Nombre de una decisión en una familia, cuando el genérico no se entiende. */
const ETIQUETAS_FAMILIA: Partial<Record<FamiliaDiseno, Partial<Record<CampoDiseno, string>>>> = {
  raspberry: { interfaz: 'Cómo usarás la placa' },
};
export function etiquetaCampo(familia: FamiliaDiseno, campo: CampoDiseno): string {
  return ETIQUETAS_FAMILIA[familia]?.[campo] ?? CAMPOS_DISENO[campo];
}

const SIN_USO: Partial<Record<FamiliaDiseno, CampoDiseno[]>> = { raspberry: ['autonomia', 'antena', 'control'] };
/**
 * Decisiones que no aplican a la familia. Nunca incluye un campo que `camposPendientes`
 * exige ni uno que ya tenga dato: la persona siempre puede responder lo que el servidor pide.
 */
export function camposNoAplican(s: SesionDiseno): CampoDiseno[] {
  const pendientes = camposPendientes(s);
  return (SIN_USO[s.familia] ?? []).filter(c => !pendientes.includes(c) && !s.requisitos.some(r => r.campo === c));
}

export function detectarFamilia(idea: string): FamiliaDiseno {
  const t = idea.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const candidatas: FamiliaDiseno[] = [];
  if (/\b(gps|gnss|localizador|rastreador)\b/.test(t)) candidatas.push('gps');
  if (/\b(termostato|termometro|temperatura)\b/.test(t)) candidatas.push('temperatura');
  if (/\bdivisor\b/.test(t)) candidatas.push('divisor');
  if (/\b(raspberry|cm4|cm5|compute module)\b/.test(t)) candidatas.push('raspberry');
  return candidatas.length === 1 ? candidatas[0] : 'otro';
}

export function camposPendientes(s: SesionDiseno): CampoDiseno[] {
  const respondidos = new Set(s.requisitos.filter(r=>r.mensajeId !== null && (r.campo!=='funcion'||!['gps','temperatura'].includes(s.familia)||/recorrido|registr|guard|distancia|robo|medir|control|temperatura.*(?:mostrar|pantalla|telefono)/i.test(r.valor??''))).map(r=>r.campo));
  const campos: CampoDiseno[] = ['funcion', 'montaje', 'dimensiones', 'energia', 'conectores', 'interfaz'];
  if (s.familia === 'gps') campos.push('antena');
  if (s.familia === 'temperatura') campos.push('control');
  if (s.requisitos.some(r=>r.campo === 'energia' && /bater[ií]a/i.test(r.valor ?? ''))) campos.push('autonomia');
  return campos.filter(c=>!respondidos.has(c));
}
