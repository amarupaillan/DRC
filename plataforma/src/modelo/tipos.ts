/**
 * Tipos del modelo de diseño y del registro de pruebas.
 *
 * El registro de cada comprobación conserva los nombres de `pcbqa.v1`
 * (`docs/pcbqa/CONTRACT.md`): `result`, `findings`, `coverage.notChecked`, `rulesHash`,
 * `fingerprint`, `verification`. Lo que se agrega (más tipos de prueba, métricas, etiqueta de
 * alcance) pertenece al registro experimental local `drc.v1`.
 */

export type Fuente = {
  titulo: string;
  url: string;
  ubicacion?: string;
  consultado?: string;
};

/**
 * Nivel de confianza de un dato (`08-reglas-de-construccion.md` §2.2).
 * `requisito`: condición de diseño que declara la persona (ambiente, envolvente).
 * `derivado`: calculado a partir de otros datos citados; `nota` dice cómo.
 */
export type Nivel = "normativo" | "fabricante" | "referencia" | "heuristica" | "requisito" | "derivado";

export type Citado = {
  valor: number;
  valor_min?: number;
  valor_max?: number;
  condicion?: string;
  nivel: Nivel;
  fuente: Fuente | null;
  nota?: string;
};

export type Lado = "superior" | "inferior";

export type Envolvente = {
  descripcion: string;
  /** Cavidad interior disponible para el módulo. */
  interior: { largo_mm: number; ancho_mm: number; alto_mm: number };
  /** Separación mínima entre el módulo y cada pared. */
  holgura_min_mm: number;
  pared: { material: string; espesor_mm: number };
  /** Caras exteriores que tocan la piel. */
  caras_contacto_piel: Lado[];
  /** Quién declaró este requisito. */
  fuente: string;
};

export type Ambiente = {
  temperatura_C: Citado;
  /** Coeficiente combinado (convección natural + radiación) de las caras exteriores. */
  h_exterior_W_m2K: Citado | null;
};

export type Placa = {
  largo_mm: number;
  ancho_mm: number;
  espesor_mm: number;
  capas: number;
  material: string;
  cobre_externo_um: number;
  cobre_interno_um: number;
  /** Fracción de cada capa cubierta por cobre continuo. Entra en la conductividad en el plano. */
  cobertura_cobre: { externa: number; interna: number };
  /** Altura de la cara inferior de la placa sobre el interior de la pared inferior. `null`: centrada. */
  z_mm: number | null;
};

export type PatronPads =
  | { patron: "matriz"; filas: number; columnas: number; paso_mm: number; pad_mm: number }
  | { patron: "perimetral"; por_lado: number; paso_mm: number; pad_largo_mm: number; pad_ancho_mm: number }
  | { patron: "dos"; pad_largo_mm: number; pad_ancho_mm: number }
  | { patron: "ninguno" };

export type PuntoConsumo = {
  /** Identificador del punto en la biblioteca (`consumo[].nombre`), o `null` si se declaró a mano. */
  nombre: string | null;
  descripcion: string;
  corriente_mA: Citado | null;
  /** Tensión a la que el fabricante midió la corriente. */
  tension_medida_V: Citado | null;
  /** Potencia declarada directamente (cuando no hay corriente). */
  potencia_mW: Citado | null;
};

export type PuntoOperacion = {
  nombre: string;
  vcore_V: Citado | null;
  f_max_MHz: Citado | null;
};

export type Operacion = {
  activo: PuntoConsumo;
  reposo: PuntoConsumo | null;
  /** Fracción del tiempo en el punto activo, entre 0 y 1. */
  ciclo_trabajo: number;
  /** Fracción de la frecuencia del punto de hoja de datos (1 = sin escalar). */
  escala_frecuencia: number;
  /** Nivel de operación elegido (por ejemplo VOS1), si el componente los publica. */
  punto: PuntoOperacion | null;
  /** Frecuencia de reloj declarada para comparar con `punto.f_max_MHz`. */
  frecuencia_MHz: number | null;
};

export type Componente = {
  ref: string;
  nombre: string;
  tipo: string;
  biblioteca: { componente: string; encapsulado: string } | null;
  x_mm: number;
  y_mm: number;
  lado: Lado;
  rot: 0 | 90;
  cuerpo: { largo_mm: number; ancho_mm: number; alto_mm: number };
  /** Fuente de las dimensiones del cuerpo. `null` = dimensión declarada sin fuente. */
  cuerpo_fuente: Fuente | null;
  pads: PatronPads;
  /** Nombre de pad → nombre de red. */
  pines: Record<string, string>;
  alimentacion: { red: string } | null;
  operacion: Operacion | null;
  termico: {
    theta_ja_C_W?: Citado;
    theta_jb_C_W?: Citado;
    theta_jc_C_W?: Citado;
    tj_max_C?: Citado;
  };
  limites: { vdd_min_V?: Citado; vdd_max_V?: Citado };
  /** Material del cuerpo para el cálculo de expansión (por ejemplo `silicio` en un WLCSP). */
  material_cuerpo: string | null;
};

export type Red = {
  nombre: string;
  tension_V: number | null;
  /** Corriente declarada. `null`: se deriva de los componentes alimentados por la red. */
  corriente_A: Citado | null;
};

export type Extremo = string | { x_mm: number; y_mm: number };

export type Conexion = {
  id: string;
  red: string;
  de: Extremo;
  a: Extremo;
  ancho_mm: number;
  capa: string;
  /** Puntos intermedios. Sin ruta, se traza un codo horizontal-vertical. */
  ruta: [number, number][] | null;
  codo: "hv" | "vh" | "recta";
};

export type Via = {
  id: string;
  red: string;
  x_mm: number;
  y_mm: number;
  taladro_mm: number;
  diametro_mm: number;
};

export type InterfazTermica = {
  /** Componente cuyo espacio hasta la pared se rellena. */
  ref: string;
  material: string;
};

export type Difusor = {
  id: string;
  material: string;
  espesor_mm: number;
  sobre: "pared_superior" | "pared_inferior" | "placa";
};

export type Diseno = {
  schema: "drc.diseno.v1";
  nombre: string;
  /** Datos de ejemplo: la interfaz los rotula (RU-16). */
  esEjemplo: boolean;
  envolvente: Envolvente;
  ambiente: Ambiente;
  placa: Placa;
  componentes: Componente[];
  redes: Red[];
  conexiones: Conexion[];
  vias: Via[];
  termica: { interfaces: InterfazTermica[]; difusores: Difusor[] };
  bateria: { nombre: string; capacidad_mAh: Citado; tension_nominal_V: Citado } | null;
};

/* ------------------------------------------------------------------ */
/* Registro de pruebas                                                 */
/* ------------------------------------------------------------------ */

export const CONTRATO_VERSION = "drc.v1";

export type TipoPrueba =
  | "pcb_drc"
  | "sch_erc"
  | "encaje"
  | "punto_operacion"
  | "termico_union"
  | "termico_red"
  | "ancho_pista"
  | "caida_tension"
  | "fabricacion"
  | "expansion_termica"
  | "spice";

export type Resultado = "no_findings" | "findings" | "tool_error" | "not_executed";

/** ✅ simulable con motor o cálculo · 🟡 solo pre-compliance · 🔬 requiere laboratorio. */
export type Alcance = "simulable" | "precompliance" | "laboratorio";

export type Severidad = "error" | "warning" | "info";

export type Verificacion = "pending" | "resolved" | "still_present" | "moved" | "excluded" | "not_comparable";

export type ItemHallazgo = {
  /** Identidad estable entre revisiones (uuid de KiCad, o `ref`/red en cálculos propios). */
  identidad: string;
  descripcion: string;
  posicion: { x: number; y: number } | null;
};

export type Hallazgo = {
  findingId: string;
  fingerprint: string;
  checkType: TipoPrueba;
  section: string;
  ruleCode: string;
  severity: Severidad;
  engineSeverity: string;
  /** Mensaje exacto del motor. La explicación de la IA va aparte y debe citarlo. */
  message: string;
  items: ItemHallazgo[];
  location: { x: number; y: number } | null;
  references: string[];
  excluded: boolean;
  evidence: { report: string; pointer: string; excerpt: unknown };
  proposal: null;
  verification: Verificacion;
};

export type EntradaCorrida = { name: string; sha256: string; bytes: number };

export type Corrida = {
  contract: typeof CONTRATO_VERSION;
  runId: string;
  projectId: string;
  revisionId: string;
  checkType: TipoPrueba;
  nombre: string;
  alcance: Alcance;
  result: Resultado;
  toolError: string | null;
  notExecutedReason: string | null;
  engine: {
    name: string;
    version: string | null;
    args: string[];
    exitCode: number | null;
    timedOut: boolean;
    durationMs: number;
  };
  inputs: EntradaCorrida[];
  designHash: string;
  rulesHash: string | null;
  reports: { name: string; sha256: string; bytes: number }[];
  findings: Hallazgo[];
  coverage: {
    ruleCodesReported: string[];
    ignoredChecks: string[];
    includedSeverities: string[];
    /** Lo que esta corrida no establece. La interfaz lo muestra siempre (RU-15). */
    notChecked: string[];
  };
  /** Supuestos del cálculo y fuente de cada dato usado. */
  supuestos: string[];
  fuentes: { dato: string; nivel: Nivel; fuente: Fuente | null }[];
  /** Valores calculados por la prueba que conviene mostrar aunque no haya hallazgo. */
  valores: Metrica[];
  isSampleData: boolean;
  startedAt: string;
};

export type Metrica = {
  id: string;
  nombre: string;
  /** `null` = «no medido». Nunca cero inventado (RU-24). */
  valor: number | null;
  unidad: string;
  /** De dónde sale el número. */
  fuente: string;
  /** Sentido en que la métrica mejora. `null`: informativa. */
  mejor: "menor" | "mayor" | null;
  /** Motivo cuando no se pudo medir. */
  motivo?: string;
};

export type Evaluacion = {
  contract: typeof CONTRATO_VERSION;
  evalId: string;
  projectId: string;
  revisionId: string;
  designHash: string;
  rulesHash: string;
  startedAt: string;
  durationMs: number;
  corridas: Corrida[];
  metricas: Metrica[];
  /** Pruebas que requieren laboratorio: solo se listan (RU-27). */
  laboratorio: { id: string; nombre: string; norma: string }[];
  isSampleData: boolean;
};

export type EstadoItemComparacion = Exclude<Verificacion, "pending"> | "new";

export type ItemComparacion = {
  checkType: TipoPrueba;
  status: EstadoItemComparacion;
  fingerprint: string;
  ruleCode: string;
  message: string;
  baseFindingId: string | null;
  headFindingId: string | null;
};

export type DeltaMetrica = {
  id: string;
  nombre: string;
  unidad: string;
  base: number | null;
  head: number | null;
  delta: number | null;
  /** `mejora`, `empeora`, `igual`, o `no_medido` si falta alguno de los dos valores. */
  tendencia: "mejora" | "empeora" | "igual" | "no_medido" | "informativa";
};

export type Comparacion = {
  contract: typeof CONTRATO_VERSION;
  comparisonId: string;
  projectId: string;
  baseEvalId: string;
  headEvalId: string;
  baseRevisionId: string;
  headRevisionId: string;
  comparable: boolean;
  notComparableReasons: string[];
  items: ItemComparacion[];
  resumen: Record<EstadoItemComparacion, number>;
  metricas: DeltaMetrica[];
  decision: {
    /** Candidata según IT-6. La persona decide; esto solo informa. */
    candidata: boolean;
    motivos: string[];
  };
  createdAt: string;
};
