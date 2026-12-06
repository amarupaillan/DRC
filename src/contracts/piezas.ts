/**
 * Contrato `piezas.v1`: la placa separada pieza por pieza (Raspberry Pi 4B completa, pi4-boardview, CM4 IO, CM5 IO).
 * Lo usan todos los carriles: inventario (servidor), edición en copia, GLB y fotos, vista 2D/3D, estrés simulado y
 * herramientas MCP del LLM. Plan y reglas en docs/pcbqa/PI4-PIEZAS.md.
 *
 * Convenciones que valen para todo el archivo:
 * - Coordenadas en milímetros, en el marco de la placa KiCad (Y hacia abajo), ya giradas: un pad o un gráfico
 *   se dibuja tal cual, sin aplicar la rotación de su pieza.
 * - Ángulos en grados, sentido de KiCad.
 * - Todo dato que no viene medido de una fuente lleva su `Origen` (ver ORIGEN_DESCRIPCION). Lo rellenado no se
 *   presenta como medido (RU-24, RU-25) y la interfaz lo puede resaltar (`EstadoVista.resaltarRelleno`).
 * - La simulación de estrés es inventada: `simulado: true` e `isSampleData: true` son literales obligatorios.
 *
 * Agregados respecto del encargo mínimo (decisión del carril Contrato): `Pieza.uuid`, `Pieza.origenBloque`,
 * `Bloque.origen`, `Bloque.bbox`, `Pista.medio` (arcos), `Grafico.lleno`, las comprobaciones cruzadas de
 * `Inventario` y los esquemas de consulta de cada ruta.
 */
import { z } from 'zod';

export const PIEZAS_CONTRACT_VERSION = 'piezas.v1' as const;

// ───────────────────────────── Identificadores ─────────────────────────────

/** Placa: minúsculas y dígitos en grupos separados por un `.` o un `-` (nunca `..`, `/`, espacios ni mayúsculas). 2–48. */
export const PLACA_ID_PATTERN = /^(?=.{2,48}$)[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
/**
 * Revisión: `base` (la placa de partida, sin plan) o el id ordenable por fecha que produce `newId()` de
 * src/server/pcbqa/store.ts (`20261206T044300Z-1a2b3c4d`).
 */
export const REVISION_ID_PATTERN = /^(?:base|\d{8}T\d{6}Z-[0-9a-f]{8})$/;
/** Referencia de pieza (`C1`, `U9001`, `TP3`). El inventario renombra las que no cumplen (p. ej. `REF**` de la CM5 IO). */
export const REF_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
/** Número de pad: alfanumérico corto; vacío para pads mecánicos sin número. */
export const PAD_NUMERO_PATTERN = /^[A-Za-z0-9_+-]{0,16}$/;
/** Pad dentro de una red: `REF.numero` (la referencia no lleva punto, así que se parte en el primero). */
export const PAD_REF_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,31}\.[A-Za-z0-9_+-]{0,16}$/;
/** Bloque funcional: slug (`usb3`, `pmic-usbc`, `hdmi-av-camara`). */
export const BLOQUE_ID_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
export const SHA256_PATTERN = /^[0-9a-f]{64}$/;

export const PLACAS_CONOCIDAS = ['pi4-completa', 'pi4-boardview-1.4', 'cm4io', 'cm5io'] as const;
export type PlacaConocida = (typeof PLACAS_CONOCIDAS)[number];
export const esPlacaConocida = (id: string): id is PlacaConocida => (PLACAS_CONOCIDAS as readonly string[]).includes(id);

export const PIEZAS_LIMITES = {
  opsPorPlan: 50,
  motivo: 500,
  valor: 64,
  refsEnVista: 2000,
  /** Coordenada máxima (mm, valor absoluto) que acepta una operación de edición. */
  coordenadaOp: 1000,
} as const;

/** Sin caracteres de control: lo que escribe el LLM o la persona termina en un archivo KiCad. */
const SIN_CONTROL = /^[^\u0000-\u001f\u007f]*$/;
const texto = (max: number) => z.string().max(max).regex(SIN_CONTROL, 'sin caracteres de control');

export const PlacaId = z.string().regex(PLACA_ID_PATTERN, 'id de placa inválido');
export const RevisionId = z.string().regex(REVISION_ID_PATTERN, 'id de revisión inválido');
export const Ref = z.string().regex(REF_PATTERN, 'referencia inválida');
export const PadNumero = z.string().regex(PAD_NUMERO_PATTERN, 'número de pad inválido');
export const PadRef = z.string().regex(PAD_REF_PATTERN, 'pad inválido: se espera REF.numero');
export const BloqueId = z.string().regex(BLOQUE_ID_PATTERN, 'id de bloque inválido');
export const Sha256 = z.string().regex(SHA256_PATTERN, 'sha256 inválido');
export const NombreRed = texto(200).min(1);
export const NombreCapa = texto(32).min(1);

// ───────────────────────────── Origen del dato ─────────────────────────────

export const ORIGENES = [
  'medido_comunidad',
  'oficial',
  'esquema_oficial',
  'dxf_generico',
  'dxf_pads',
  'colocado_heuristico',
  'corregido_dxf',
  'zona',
  'inferido',
  'generico',
] as const;
export const Origen = z.enum(ORIGENES);
export type Origen = z.infer<typeof Origen>;

/** Qué significa cada origen. La interfaz y el LLM usan estos textos; no se redactan otros. */
export const ORIGEN_DESCRIPCION: Record<Origen, string> = {
  medido_comunidad: 'Reconstrucción comunitaria medida a mano (pi4-boardview, CC BY-SA 4.0).',
  oficial: 'Archivo oficial del fabricante (KiCad de la CM4 IO / CM5 IO, DXF mecánico RP-008342).',
  esquema_oficial: 'Esquema reducido oficial de la Pi 4B, transcrito en el .kicad_sch de pi4-boardview.',
  dxf_generico: 'Pieza creada en un contorno del DXF oficial que no tenía huella; encapsulado por tamaño, valor típico.',
  dxf_pads: 'Pads armados con los círculos de pad dibujados en el DXF oficial (SoC, RAM, WiFi).',
  colocado_heuristico: 'Pieza existente movida a un contorno libre del DXF de su tamaño, dentro de la zona de su bloque.',
  corregido_dxf: 'Pieza medida cuya posición o cara se corrigió contra el DXF oficial.',
  zona: 'Asignada a un bloque por la zona de la placa donde está.',
  inferido: 'Deducido por regla (desacoplo a GND y al riel de su bloque, etc.); no está en ninguna fuente.',
  generico: 'Genérico de la biblioteca de KiCad o caja del tamaño del contorno; ilustrativo.',
};

/** Orígenes que vienen de una fuente (medición o archivo oficial). Todo lo demás es relleno. */
export const ORIGENES_FUENTE = ['medido_comunidad', 'oficial', 'esquema_oficial'] as const satisfies readonly Origen[];
export const esRelleno = (origen: Origen): boolean => !(ORIGENES_FUENTE as readonly Origen[]).includes(origen);

/** Rótulos fijos. La interfaz y las respuestas del LLM los citan literalmente. */
export const PIEZAS_ROTULOS = {
  relleno: 'Dato rellenado: no medido en la placa real.',
  simulacion: 'Simulación ilustrativa: corrientes, tensiones y temperaturas inventadas, no medidas en una placa real.',
  drcReconstruccion: 'DRC de la reconstrucción, no de la placa real.',
  corte: 'Apilado genérico, ilustrativo.',
  sinModelo3d: 'sin modelo',
} as const;

// ───────────────────────────── Geometría ─────────────────────────────

export const Punto = z.object({ x: z.number(), y: z.number() });
export type Punto = z.infer<typeof Punto>;

/** `[x0, y0, x1, y1]` en mm, con x0 ≤ x1 e y0 ≤ y1. */
export const Bbox = z
  .tuple([z.number(), z.number(), z.number(), z.number()])
  .refine(([x0, y0, x1, y1]) => x0 <= x1 && y0 <= y1, 'bbox debe cumplir x0 ≤ x1 e y0 ≤ y1');
export type Bbox = z.infer<typeof Bbox>;

export const Cara = z.enum(['F', 'B']);
export type Cara = z.infer<typeof Cara>;

export const FormaPad = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('circulo'), r: z.number().positive() }),
  z.object({ tipo: z.literal('poligono'), pts: z.array(Punto).min(3) }),
]);
export type FormaPad = z.infer<typeof FormaPad>;

export const Pad = z.object({
  numero: PadNumero,
  red: NombreRed.nullable(),
  centro: Punto,
  forma: FormaPad,
  capas: z.array(NombreCapa),
});
export type Pad = z.infer<typeof Pad>;

/**
 * Serigrafía, fabricación, courtyard o contorno. `linea`: 2+ puntos (polilínea); `poligono`: 3+ puntos (cerrado);
 * `circulo`: exactamente 2 puntos, centro y un punto del borde (como KiCad). Los textos llegan ya convertidos a trazos.
 */
export const Grafico = z
  .object({
    capa: NombreCapa,
    tipo: z.enum(['linea', 'poligono', 'circulo']),
    pts: z.array(Punto),
    ancho: z.number().nonnegative(),
    lleno: z.boolean().optional(),
  })
  .superRefine((g, ctx) => {
    const min = g.tipo === 'linea' ? 2 : g.tipo === 'poligono' ? 3 : 2;
    if (g.pts.length < min || (g.tipo === 'circulo' && g.pts.length !== 2)) {
      ctx.addIssue({ code: 'custom', path: ['pts'], message: `un gráfico «${g.tipo}» no puede tener ${g.pts.length} puntos` });
    }
  });
export type Grafico = z.infer<typeof Grafico>;

// ───────────────────────────── Piezas, pistas, redes, bloques ─────────────────────────────

export const TipoPieza = z.enum([
  'pasivo', 'ic', 'conector', 'cristal', 'inductor', 'diodo', 'transistor', 'testpoint', 'mecanico', 'otro',
]);
export type TipoPieza = z.infer<typeof TipoPieza>;

export const Modelo3d = z.object({
  /** Ruta tal como está en la huella (p. ej. `${KICAD10_3DMODEL_DIR}/…/C_0402_1005Metric.step`). */
  archivo: texto(400).min(1),
  /** Si el archivo existe en la instalación de KiCad encontrada. `false` se muestra como «sin modelo». */
  existe: z.boolean(),
});
export type Modelo3d = z.infer<typeof Modelo3d>;

export const Pieza = z.object({
  ref: Ref,
  /** UUID de la huella en el .kicad_pcb: la edición en copia la busca por aquí, no solo por referencia. */
  uuid: z.string().min(1).max(64),
  valor: texto(120),
  huella: texto(200),
  cara: Cara,
  x: z.number(),
  y: z.number(),
  rot: z.number(),
  bbox: Bbox,
  bloque: BloqueId.nullable(),
  origen: Origen,
  /** De dónde salen las redes de sus pads; `null` si ningún pad tiene red. */
  origenRedes: Origen.nullable(),
  /** De dónde sale su bloque; `null` si `bloque` es `null`. */
  origenBloque: Origen.nullable(),
  modelo3d: Modelo3d.nullable(),
  campos: z.record(z.string(), z.string()),
  pads: z.array(Pad),
  graficos: z.array(Grafico),
  tipo: TipoPieza,
});
export type Pieza = z.infer<typeof Pieza>;

export const Pista = z.object({
  uuid: z.string().min(1).max(64),
  red: NombreRed.nullable(),
  capa: NombreCapa,
  ancho: z.number().positive(),
  a: Punto,
  b: Punto,
  /** Solo en arcos: punto medio del arco. */
  medio: Punto.optional(),
});
export type Pista = z.infer<typeof Pista>;

export const Via = z.object({
  uuid: z.string().min(1).max(64),
  red: NombreRed.nullable(),
  at: Punto,
  diametro: z.number().positive(),
  taladro: z.number().positive(),
});
export type Via = z.infer<typeof Via>;

/** Toda red de la placa, aunque no tenga pads. `pads` son exactamente los pads cuya `red` es `nombre`. */
export const Red = z.object({
  nombre: NombreRed,
  origen: Origen,
  pads: z.array(PadRef),
});
export type Red = z.infer<typeof Red>;

export const Bloque = z.object({
  id: BloqueId,
  nombre: texto(80).min(1),
  piezas: z.array(Ref),
  origen: Origen,
  /** Zona aproximada del bloque en la placa; `null` si no se dibujó. */
  bbox: Bbox.nullable(),
});
export type Bloque = z.infer<typeof Bloque>;

export const Foto = z.object({ cara: Cara, url: texto(400).min(1), bbox: Bbox });
export type Foto = z.infer<typeof Foto>;

// ───────────────────────────── Inventario ─────────────────────────────

export const Inventario = z
  .object({
    contractVersion: z.literal(PIEZAS_CONTRACT_VERSION),
    placaId: PlacaId,
    revisionId: RevisionId,
    /** sha256 del .kicad_pcb de esta revisión, calculado por el servidor. */
    sha256: Sha256,
    /** Edge.Cuts: contorno y agujeros. */
    contorno: z.array(Grafico),
    bbox: Bbox,
    /** Nombres de las capas de cobre (`F.Cu`, `In1.Cu`…, `B.Cu`). */
    capasCobre: z.array(NombreCapa).min(1),
    piezas: z.array(Pieza),
    pistas: z.array(Pista),
    vias: z.array(Via),
    redes: z.array(Red),
    bloques: z.array(Bloque),
    fotos: z.array(Foto),
    /** Cuántas piezas hay de cada origen. Las diez claves son obligatorias (0 si no hay). */
    resumenOrigen: z.record(Origen, z.number().int().nonnegative()),
    isSampleData: z.boolean(),
    nota: z.string(),
  })
  .superRefine((inv, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });

    const piezas = new Map<string, Pieza>();
    inv.piezas.forEach((p, i) => {
      if (piezas.has(p.ref)) issue(['piezas', i, 'ref'], `referencia repetida: ${p.ref}`);
      piezas.set(p.ref, p);
    });

    const bloques = new Map<string, Bloque>();
    inv.bloques.forEach((b, i) => {
      if (bloques.has(b.id)) issue(['bloques', i, 'id'], `bloque repetido: ${b.id}`);
      bloques.set(b.id, b);
      b.piezas.forEach((ref, j) => {
        const p = piezas.get(ref);
        if (!p) issue(['bloques', i, 'piezas', j], `el bloque ${b.id} nombra una pieza que no existe: ${ref}`);
        else if (p.bloque !== b.id) issue(['bloques', i, 'piezas', j], `${ref} está en el bloque ${b.id} pero dice bloque ${String(p.bloque)}`);
      });
    });

    const redes = new Map<string, Red>();
    inv.redes.forEach((r, i) => {
      if (redes.has(r.nombre)) issue(['redes', i, 'nombre'], `red repetida: ${r.nombre}`);
      redes.set(r.nombre, r);
    });

    const padsPorRed = new Map<string, Set<string>>();
    inv.piezas.forEach((p, i) => {
      if (p.bloque !== null) {
        const b = bloques.get(p.bloque);
        if (!b) issue(['piezas', i, 'bloque'], `${p.ref} dice bloque ${p.bloque}, que no existe`);
        else if (!b.piezas.includes(p.ref)) issue(['piezas', i, 'bloque'], `${p.ref} dice bloque ${p.bloque} pero el bloque no la lista`);
      }
      if ((p.bloque === null) !== (p.origenBloque === null)) {
        issue(['piezas', i, 'origenBloque'], `${p.ref}: origenBloque es null si y solo si bloque es null`);
      }
      // Pads repetidos con el mismo número son legales en KiCad (blindajes, pads térmicos): no se reportan.
      p.pads.forEach((pad, j) => {
        if (pad.red === null) return;
        if (!redes.has(pad.red)) issue(['piezas', i, 'pads', j, 'red'], `${p.ref}.${pad.numero} usa la red ${pad.red}, que no está en redes`);
        const set = padsPorRed.get(pad.red) ?? new Set<string>();
        set.add(`${p.ref}.${pad.numero}`);
        padsPorRed.set(pad.red, set);
      });
      if (p.pads.some((pad) => pad.red !== null) && p.origenRedes === null) {
        issue(['piezas', i, 'origenRedes'], `${p.ref} tiene pads con red: origenRedes no puede ser null`);
      }
    });

    inv.redes.forEach((r, i) => {
      const esperados = padsPorRed.get(r.nombre) ?? new Set<string>();
      const listados = new Set(r.pads);
      r.pads.forEach((padRef, j) => {
        const corte = padRef.indexOf('.');
        const ref = padRef.slice(0, corte);
        if (!piezas.has(ref)) issue(['redes', i, 'pads', j], `la red ${r.nombre} nombra una pieza que no existe: ${ref}`);
        else if (!esperados.has(padRef)) issue(['redes', i, 'pads', j], `la red ${r.nombre} lista ${padRef}, que no está en esa red`);
      });
      for (const padRef of esperados) {
        if (!listados.has(padRef)) issue(['redes', i, 'pads'], `la red ${r.nombre} no lista ${padRef}`);
      }
    });

    inv.pistas.forEach((t, i) => {
      if (t.red !== null && !redes.has(t.red)) issue(['pistas', i, 'red'], `pista en la red ${t.red}, que no está en redes`);
    });
    inv.vias.forEach((v, i) => {
      if (v.red !== null && !redes.has(v.red)) issue(['vias', i, 'red'], `vía en la red ${v.red}, que no está en redes`);
    });

    const caras = new Set<string>();
    inv.fotos.forEach((f, i) => {
      if (caras.has(f.cara)) issue(['fotos', i, 'cara'], `dos fotos de la cara ${f.cara}`);
      caras.add(f.cara);
    });

    for (const o of ORIGENES) {
      const real = inv.piezas.filter((p) => p.origen === o).length;
      if (inv.resumenOrigen[o] !== real) issue(['resumenOrigen', o], `resumenOrigen.${o} = ${inv.resumenOrigen[o]}, pero hay ${real} piezas con ese origen`);
    }
  });
export type Inventario = z.infer<typeof Inventario>;

/** Cuenta piezas por origen con las diez claves. Para armar `Inventario.resumenOrigen`. */
export function contarOrigenes(piezas: readonly Pick<Pieza, 'origen'>[]): Record<Origen, number> {
  const out = Object.fromEntries(ORIGENES.map((o) => [o, 0])) as Record<Origen, number>;
  for (const p of piezas) out[p.origen] += 1;
  return out;
}

// ───────────────────────────── Edición en copia ─────────────────────────────

const Coord = z.number().min(-PIEZAS_LIMITES.coordenadaOp).max(PIEZAS_LIMITES.coordenadaOp);
const Rot = z.number().min(-360).max(360);

export const OpEdicion = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('borrar'), ref: Ref }),
  z.strictObject({ op: z.literal('mover'), ref: Ref, x: Coord, y: Coord, rot: Rot.optional() }),
  z.strictObject({ op: z.literal('rotar'), ref: Ref, rot: Rot }),
  z.strictObject({ op: z.literal('cambiar_valor'), ref: Ref, valor: texto(PIEZAS_LIMITES.valor).min(1) }),
]);
export type OpEdicion = z.infer<typeof OpEdicion>;

/** Un plan se aplica entero o nada, en una copia. Ninguna operación puede tocar una pieza que el mismo plan ya borró. */
export const PlanEdicion = z
  .strictObject({
    ops: z.array(OpEdicion).min(1).max(PIEZAS_LIMITES.opsPorPlan),
    motivo: texto(PIEZAS_LIMITES.motivo).optional(),
    autor: z.enum(['usuario', 'llm']),
  })
  .superRefine((plan, ctx) => {
    const borradas = new Set<string>();
    plan.ops.forEach((op, i) => {
      if (borradas.has(op.ref)) {
        ctx.addIssue({ code: 'custom', path: ['ops', i, 'ref'], message: `${op.ref} ya se borró en una operación anterior del plan` });
      }
      if (op.op === 'borrar') borradas.add(op.ref);
    });
  });
export type PlanEdicion = z.infer<typeof PlanEdicion>;

export const Revision = z.object({
  id: RevisionId,
  placaId: PlacaId,
  padre: RevisionId.nullable(),
  sha256: Sha256,
  creada: z.iso.datetime({ offset: true }),
  /** `null` solo en la revisión `base`. */
  plan: PlanEdicion.nullable(),
});
export type Revision = z.infer<typeof Revision>;

export const ConexionRota = z.object({ ref: Ref, pad: PadNumero, red: NombreRed });
export type ConexionRota = z.infer<typeof ConexionRota>;

export const ResultadoEdicion = z.object({
  revision: Revision,
  /** Una línea legible por operación aplicada (`C1: valor 100nF → 1uF`). */
  cambios: z.array(z.string()),
  /** Pads con red que quedaron separados de sus pistas al mover o borrar (no se rutea de nuevo). */
  conexionesRotas: z.array(ConexionRota),
  /** DRC del motor sobre la revisión nueva; `null` si no se corrió. Rotular con PIEZAS_ROTULOS.drcReconstruccion. */
  drc: z
    .object({
      total: z.number().int().nonnegative(),
      porTipo: z.record(z.string(), z.number().int().nonnegative()),
      nota: z.string(),
    })
    .nullable(),
});
export type ResultadoEdicion = z.infer<typeof ResultadoEdicion>;

export const PlacaResumen = z.object({
  id: PlacaId,
  nombre: z.string().min(1),
  /** De dónde sale (URL o repo y commit). */
  fuente: z.string().min(1),
  licencia: z.string().min(1),
  nota: z.string(),
  revisiones: z.array(Revision),
});
export type PlacaResumen = z.infer<typeof PlacaResumen>;

// ───────────────────────────── Vista compartida (persona ↔ LLM) ─────────────────────────────

export const EscenarioEstres = z.enum(['apagado', 'reposo', 'video', 'cpu', 'usb', 'maximo']);
export type EscenarioEstres = z.infer<typeof EscenarioEstres>;

const ListaRefs = z.array(Ref).max(PIEZAS_LIMITES.refsEnVista);

/** Lo que se ve en pantalla. La persona y el LLM la cambian por la misma ruta; `version` sube en cada cambio. */
export const EstadoVista = z.object({
  placaId: PlacaId,
  revisionId: RevisionId.nullable(),
  version: z.number().int().nonnegative(),
  /** Quién hizo el último cambio. */
  origen: z.enum(['usuario', 'llm']),
  seleccion: ListaRefs,
  aislar: z.boolean(),
  bloque: BloqueId.nullable(),
  ocultos: ListaRefs,
  modo: z.enum(['2d', '3d']),
  explosion: z.number().min(0).max(1),
  corte: z.object({ eje: z.enum(['x', 'y']).nullable(), pos: z.number() }),
  estres: z.object({ escenario: EscenarioEstres }),
  resaltarRelleno: z.boolean(),
});
export type EstadoVista = z.infer<typeof EstadoVista>;

/** Cuerpo de POST /api/pcbqa/vista: cualquier subconjunto de la vista, más la placa y quién cambia. */
export const CambioVista = EstadoVista.omit({ placaId: true, version: true, origen: true })
  .partial()
  .extend({ placa: PlacaId, origen: z.enum(['usuario', 'llm']) })
  .strict();
export type CambioVista = z.infer<typeof CambioVista>;

export function estadoVistaInicial(placaId: string, revisionId: string | null = null): EstadoVista {
  return EstadoVista.parse({
    placaId,
    revisionId,
    version: 0,
    origen: 'usuario',
    seleccion: [],
    aislar: false,
    bloque: null,
    ocultos: [],
    modo: '2d',
    explosion: 0,
    corte: { eje: null, pos: 0 },
    estres: { escenario: 'apagado' },
    resaltarRelleno: false,
  });
}

// ───────────────────────────── Estrés simulado ─────────────────────────────

const Medida = z.number().nonnegative();

/** Resultado del test de estrés. Todo es inventado: se rotula con PIEZAS_ROTULOS.simulacion. */
export const ResultadoSimulacion = z
  .object({
    simulado: z.literal(true),
    isSampleData: z.literal(true),
    escenario: EscenarioEstres.exclude(['apagado']),
    piezas: z.array(z.object({ ref: Ref, mA: Medida, V: Medida, W: Medida, tempC: z.number() })),
    rieles: z.array(z.object({ nombre: NombreRed, V: Medida, mA: Medida })),
    redes: z.array(z.object({ nombre: NombreRed, V: Medida, mA: Medida })),
    campoTermico: z.object({
      nx: z.number().int().positive(),
      ny: z.number().int().positive(),
      bbox: Bbox,
      /** Temperaturas en °C, fila a fila (y), `nx * ny` valores. */
      valores: z.array(z.number()),
    }),
    totales: z.object({ mA5V: Medida, W: Medida, tempMaxC: z.number(), refMasCaliente: Ref.nullable() }),
    nota: z.string().min(1),
  })
  .superRefine((s, ctx) => {
    const { nx, ny, valores } = s.campoTermico;
    if (valores.length !== nx * ny) {
      ctx.addIssue({ code: 'custom', path: ['campoTermico', 'valores'], message: `se esperan ${nx * ny} valores (nx·ny) y hay ${valores.length}` });
    }
  });
export type ResultadoSimulacion = z.infer<typeof ResultadoSimulacion>;

// ───────────────────────────── Rutas HTTP ─────────────────────────────

export const PIEZAS_ROUTES = {
  placas: '/api/pcbqa/placas',
  inventario: '/api/pcbqa/placas/inventario',
  revisiones: '/api/pcbqa/placas/revisiones',
  glb: '/api/pcbqa/placas/glb',
  foto: '/api/pcbqa/placas/foto',
  vista: '/api/pcbqa/vista',
} as const;

export const PIEZAS_CONTENT_TYPES = { glb: 'model/gltf-binary', foto: 'image/png', json: 'application/json' } as const;

/** Qué hace cada ruta. Sin `rev` se usa la revisión `base`. Errores: `{ error }` con 400/404/422/500. */
export const PIEZAS_API = [
  { metodo: 'GET', ruta: PIEZAS_ROUTES.placas, consulta: null, cuerpo: null, ok: 200, respuesta: 'PlacaResumen[]' },
  { metodo: 'GET', ruta: PIEZAS_ROUTES.inventario, consulta: 'placa, rev?', cuerpo: null, ok: 200, respuesta: 'Inventario' },
  { metodo: 'POST', ruta: PIEZAS_ROUTES.revisiones, consulta: null, cuerpo: 'CrearRevision', ok: 201, respuesta: 'ResultadoEdicion' },
  { metodo: 'GET', ruta: PIEZAS_ROUTES.glb, consulta: 'placa, rev?', cuerpo: null, ok: 200, respuesta: PIEZAS_CONTENT_TYPES.glb },
  { metodo: 'GET', ruta: PIEZAS_ROUTES.foto, consulta: 'placa, rev?, cara', cuerpo: null, ok: 200, respuesta: PIEZAS_CONTENT_TYPES.foto },
  { metodo: 'GET', ruta: PIEZAS_ROUTES.vista, consulta: 'placa, desde?', cuerpo: null, ok: 200, respuesta: 'EstadoVista (204 si version ≤ desde)' },
  { metodo: 'POST', ruta: PIEZAS_ROUTES.vista, consulta: null, cuerpo: 'CambioVista', ok: 200, respuesta: 'EstadoVista' },
] as const;

/** Consultas: se validan con `Object.fromEntries(url.searchParams)`. */
export const ConsultaPlaca = z.object({ placa: PlacaId, rev: RevisionId.optional() });
export const ConsultaFoto = ConsultaPlaca.extend({ cara: Cara });
export const ConsultaVista = z.object({ placa: PlacaId, desde: z.coerce.number().int().nonnegative().optional() });
export const CrearRevision = z.strictObject({ placa: PlacaId, base: RevisionId, plan: PlanEdicion });
export const ErrorRespuesta = z.object({ error: z.string().min(1) });
export type ConsultaPlaca = z.infer<typeof ConsultaPlaca>;
export type ConsultaFoto = z.infer<typeof ConsultaFoto>;
export type ConsultaVista = z.infer<typeof ConsultaVista>;
export type CrearRevision = z.infer<typeof CrearRevision>;
export type ErrorRespuesta = z.infer<typeof ErrorRespuesta>;

function conConsulta(ruta: string, consulta: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(consulta)) if (v !== null && v !== undefined) q.set(k, String(v));
  const s = q.toString();
  return s ? `${ruta}?${s}` : ruta;
}

export const urlInventario = (placa: string, rev?: string | null) => conConsulta(PIEZAS_ROUTES.inventario, { placa, rev });
export const urlGlb = (placa: string, rev?: string | null) => conConsulta(PIEZAS_ROUTES.glb, { placa, rev });
export const urlFoto = (placa: string, cara: Cara, rev?: string | null) => conConsulta(PIEZAS_ROUTES.foto, { placa, rev, cara });
export const urlVista = (placa: string, desde?: number | null) => conConsulta(PIEZAS_ROUTES.vista, { placa, desde });
