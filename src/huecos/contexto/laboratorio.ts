import { z } from 'zod';

const positivo = z.number().finite().positive().max(10_000_000);
const intervalo = z.tuple([positivo, positivo]).refine(([a, b]) => a <= b, 'El mínimo supera al máximo.');
export const FichaDivisor = z.object({
  superiores_ohm: z.array(positivo).min(1).max(6), inferior_ohm: positivo,
  valores_permitidos_ohm: z.array(positivo).min(1).max(40),
  vin_V: intervalo.refine((v) => v[1] <= 12, 'Esta familia admite hasta 12 V.'),
  carga_ohm: intervalo, salida_V: intervalo,
  tolerancia_rel: z.number().finite().min(0).max(.2),
  potencia_max_W: positivo, tension_max_resistor_V: positivo,
}).strict().refine((f) => [...f.superiores_ohm, f.inferior_ohm].every((r) => f.valores_permitidos_ohm.includes(r)), 'Hay resistores fuera del catálogo declarado.');
export type FichaDivisor = z.infer<typeof FichaDivisor>;

/** Supuestos del generador existente, visibles y confirmados antes de crear. */
export const EJEMPLO_LAB = {
  modo: 'ejemplo_divisor' as const,
  idea: 'Adaptar una señal de 3,3 V a aproximadamente 1,6 V con una placa de divisor resistivo para estudiar el efecto de la carga.',
  ficha: { superiores_ohm: [1000, 1000, 2000], inferior_ohm: 4000,
    valores_permitidos_ohm: [100, 200, 400, 1000, 2000, 4000],
    vin_V: [3.2, 3.4], carga_ohm: [100000, 1000000], salida_V: [1.52, 1.73],
    tolerancia_rel: .01, potencia_max_W: .05, tension_max_resistor_V: 5 },
  cargaEsfuerzo: [10000, 20000],
};

export const FASES_LAB = ['requisitos', 'tecnica', 'electrica', 'esfuerzo', 'propuesta', 'comparacion', 'retroalimentacion'] as const;
export type FaseLabId = typeof FASES_LAB[number];
export type EstadoLab = 'not_executed' | 'completed' | 'findings' | 'tool_error' | 'pending_approval';
export interface FaseLab {
  estado: EstadoLab; detalle: string; datos: Record<string, unknown>; fecha: string | null;
}
export interface PropuestaLab {
  id: string; origen: 'receta_determinista'; texto: string; ficha: FichaDivisor;
  boardHash: string; rulesHash: string; requiresHumanApproval: true;
  paquete: Record<string, unknown>;
}
export interface RevisionLab {
  version: 'pcbqa.laboratorio.v1'; id: string; padre: string | null; creada: string;
  idea: string; isSampleData: true; ficha: FichaDivisor; cargaEsfuerzo: [number, number];
  boardHash: string | null; fases: Record<FaseLabId, FaseLab>;
  propuesta: PropuestaLab | null;
  actividad: { fecha: string; origen: string; texto: string; estado: EstadoLab }[];
  aprobacion: { propuestaId: string; fecha: string; boardHash: string; origen: 'usuario' | 'test_integracion' } | null;
  diseno?: { sesionId: string; planId: string; planHash: string; requisitosHash: string; aprobacion: string };
}

export const PeticionLab = z.discriminatedUnion('accion', [
  z.object({ accion: z.literal('crear'), modo: z.literal('ejemplo_divisor'), idea: z.literal(EJEMPLO_LAB.idea), ficha: FichaDivisor,
    cargaEsfuerzo: intervalo, confirmarSupuestos: z.literal(true) }).strict(),
  z.object({ accion: z.enum(['tecnica', 'electrica', 'esfuerzo', 'propuesta', 'comparacion']), id: z.string().uuid() }).strict(),
  z.object({ accion: z.literal('aplicar'), id: z.string().uuid(), propuestaId: z.string().uuid(), aprobada: z.literal(true) }).strict(),
]);

/**
 * La variante que ya salió de aceptar esta propuesta, si existe (#33). Aplicar la misma aceptación dos
 * veces (otra pestaña, otra sesión, un doble clic) devuelve la misma variante en vez de crear otra.
 */
export function varianteDeAceptacion(revisiones: Pick<RevisionLab, 'id' | 'padre' | 'aprobacion' | 'creada'>[], padreId: string, propuestaId: string) {
  return revisiones.filter((r) => r.padre === padreId && r.aprobacion?.propuestaId === propuestaId)
    .sort((a, b) => a.creada.localeCompare(b.creada))[0] ?? null;
}

/** Una propuesta que deja la ficha igual crearía una variante idéntica a la base (#41). */
export function propuestaSinCambios(r: Pick<RevisionLab, 'ficha'>, propuesta: Pick<PropuestaLab, 'ficha'>) {
  return JSON.stringify(r.ficha) === JSON.stringify(propuesta.ficha);
}

/** Hueco 5: solo requisitos, resultados normalizados y una opción revisable. Sin CAD ni reportes crudos. */
export function prepararContextoDiseno(r: RevisionLab) {
  const opciones: { id: string; ficha: FichaDivisor; motivo: string }[] = [];
  const ficha = { ...r.ficha, superiores_ohm: r.ficha.superiores_ohm.map((x) => x / 10), inferior_ohm: r.ficha.inferior_ohm / 10 };
  if (r.fases.esfuerzo.estado === 'findings' && FichaDivisor.safeParse(ficha).success) {
    opciones.push({ id: 'reducir-impedancia-10', ficha, motivo: 'Ensayar menor impedancia del divisor bajo carga. La disipación debe volver a comprobarse.' });
  }
  return { version: 'pcbqa.contexto-diseno.v1', revisionId: r.id, boardHash: r.boardHash,
    rulesHash: r.fases.tecnica.datos.rulesHash, isSampleData: true,
    objetivo: r.idea, requisitos: r.ficha, cargaEsfuerzo: r.cargaEsfuerzo,
    evidencia: { electrica: r.fases.electrica.datos.modelo, esfuerzo: r.fases.esfuerzo.datos.resumen,
      fuente: 'esfuerzo/resumen.json' }, opciones,
    instrucciones: ['Elegir solo una opción preparada. No cambiar límites, catálogos ni reglas.',
      'No declarar mejora antes de medir. Toda edición requiere aprobación humana.'] };
}

export function puedeRegistrarMejora(comparable: boolean, base: RevisionLab, variante: RevisionLab) {
  const limites = (r: RevisionLab) => JSON.stringify([{ ...r.ficha, superiores_ohm: undefined, inferior_ohm: undefined }, r.cargaEsfuerzo]);
  return comparable && !!base.fases.tecnica.datos.rulesHash
    && base.fases.tecnica.datos.rulesHash === variante.fases.tecnica.datos.rulesHash
    && base.fases.tecnica.estado === 'completed' && base.fases.electrica.estado === 'completed'
    && limites(base) === limites(variante)
    && base.fases.esfuerzo.estado === 'findings'
    && ['tecnica', 'electrica', 'esfuerzo'].every((id) => variante.fases[id as FaseLabId].estado === 'completed');
}
