/**
 * Hueco 4 · Manos. Anatomía de una placa para simplificarla: sobre el inventario canónico y la
 * clasificación del explorador (#18, #21), agrega qué arriesga quitar cada pieza, qué medición
 * revelaría que hacía falta y qué piezas conviene proteger por defecto.
 *
 * Es la lectura del paso 1 del algoritmo (definir qué debe sobrevivir) y del paso 2 (intentar
 * quitar). Rol y riesgo son hipótesis por huella, valor, pines y redes: no miden la función
 * eléctrica. El DRC y, cuando existe, el ensayo funcional deciden.
 */
import { clasificarInventario, NOMBRE_ROL, type ConfianzaClasificacion, type RolComponente } from '../../../plataforma/src/kicad/clasificacion';
import { construirInventario, type InventarioPlaca } from '../../../plataforma/src/kicad/inventario';

/** bajo: mecánico · medio: indicador o acceso de prueba · alto: función eléctrica · esencial: la placa existe por ella. */
export type Riesgo = 'bajo' | 'medio' | 'alto' | 'esencial';

export interface Pieza {
  id: string;
  referencia: string;
  valor: string;
  huella: string;
  x: number; y: number; giro: number; capa: string | null;
  rol: RolComponente;
  nombreRol: string;
  confianza: ConfianzaClasificacion;
  riesgo: Riesgo;
  /** Qué medición o síntoma revelaría que hacía falta si se quita (paso 2 del algoritmo). */
  siFalta: string;
  redes: string[];
  pads: number;
}

export interface Anatomia {
  piezas: Pieza[];
  totales: { piezas: number; redes: number; pistas: number; vias: number; zonas: number; porRiesgo: Record<Riesgo, number> };
  /** Referencias que se protegen por defecto (riesgo alto o esencial). La persona decide. */
  protegidasPorDefecto: string[];
  notas: string[];
}

const RIESGO: Record<RolComponente, Riesgo> = {
  alimentacion: 'esencial', interfaz: 'esencial', circuito_integrado: 'esencial',
  desacoplo: 'alto', proteccion: 'alto', temporizacion: 'alto', pasivo: 'alto', desconocido: 'alto',
  indicacion: 'medio', prueba: 'medio',
  mecanico: 'bajo',
};

const SI_FALTA: Record<RolComponente, string> = {
  alimentacion: 'La placa o un bloque se queda sin energía: se ve midiendo los rieles con la carga máxima.',
  interfaz: 'Se pierde la conexión con el exterior: falla la prueba de extremo a extremo por esa interfaz.',
  circuito_integrado: 'Se pierde la función del bloque: falla cualquier prueba funcional de ese bloque.',
  desacoplo: 'Más ruido o caídas en el riel: se ve con osciloscopio en el pin durante un transitorio de carga.',
  proteccion: 'Se pierde la protección: se ve con una descarga, sobretensión o polaridad invertida.',
  temporizacion: 'El reloj no arranca o deriva: se ve midiendo la frecuencia.',
  pasivo: 'Cambian tensiones, corrientes o filtrado del nodo: se ve midiendo el nodo con las cargas extremas.',
  indicacion: 'Desaparece la indicación visual. El resto del circuito no cambia.',
  prueba: 'Se pierde el acceso para medir en banco o en producción.',
  mecanico: 'Se pierde una fijación o referencia de montaje: se ve en el encaje con la carcasa o en el montaje automático.',
  desconocido: 'No se sabe qué hace: hay que identificarlo antes de quitarlo.',
};

const MASA = /^(?:A|D|P|CHASSIS)?GND(?:$|[_-])/i;
const ALIM = /^(?:V(?:CC|DD|BUS|IN|BAT|EE|SYS)(?:$|[_-])|[+−-]?\d+(?:[.V]\d+)?V\d*$|\d+V\d*($|[_-]))/i;
/** Redes de alimentación por nombre, o las que tocan muchos pads (unen todo y no definen un camino de señal). */
export const esRedDeAlimentacion = (red: string, pads = 0) => {
  const h = red.split('/').pop() ?? red;
  return pads >= 12 || MASA.test(h) || ALIM.test(h);
};

function piezasDe(inv: InventarioPlaca): Pieza[] {
  const clas = clasificarInventario(inv);
  const piezas = inv.componentes.map((c) => {
    const k = clas.get(c.id)!;
    const redes = [...new Set(c.pads.flatMap((p) => (p.red ? [p.red] : [])))];
    let riesgo = RIESGO[k.rol];
    if (c.pads.length && !redes.length && riesgo !== 'esencial') riesgo = 'bajo';
    if (!c.pads.length) riesgo = 'bajo';
    return {
      id: c.id, referencia: c.referencia ?? c.huella, valor: c.valor ?? '', huella: c.huella, x: c.x, y: c.y, giro: c.giro, capa: c.capa,
      rol: k.rol, nombreRol: NOMBRE_ROL[k.rol], confianza: k.confianza, riesgo, siFalta: SI_FALTA[k.rol], redes, pads: c.pads.length,
    };
  });
  // Un resistor que solo comparte red de señal con un LED es parte del indicador.
  const leds = piezas.filter((p) => p.rol === 'indicacion');
  for (const p of piezas) if (p.rol === 'pasivo' && /resistor/i.test(p.huella) && p.redes.some((r) => leds.some((l) => l.redes.includes(r) && !esRedDeAlimentacion(r)))) {
    p.riesgo = 'medio';
    p.siFalta = 'Se apaga el LED que alimenta. El resto del circuito no cambia.';
  }
  return piezas;
}

export function leerAnatomia(texto: string): Anatomia {
  const inv = construirInventario(texto);
  const piezas = piezasDe(inv);
  const porRiesgo: Record<Riesgo, number> = { bajo: 0, medio: 0, alto: 0, esencial: 0 };
  for (const p of piezas) porRiesgo[p.riesgo]++;
  const notas = ['Rol y riesgo son hipótesis por huella, valor, pines y redes: no miden la función eléctrica.'];
  const dup = piezas.length - new Set(piezas.map((p) => p.referencia)).size;
  if (dup) notas.push(`${dup} referencias repetidas en la placa.`);
  return {
    piezas,
    totales: { piezas: piezas.length, redes: inv.redes.length, pistas: inv.pistas.length, vias: inv.vias.length, zonas: inv.zonas.length, porRiesgo },
    protegidasPorDefecto: piezas.filter((p) => p.riesgo === 'alto' || p.riesgo === 'esencial').map((p) => p.referencia),
    notas,
  };
}

/**
 * Grupo de señal de cada pieza protegida: dos protegidas comparten grupo si hay un camino por redes
 * de señal entre ellas (a través de cualquier pieza). Las redes de alimentación no cuentan: unen todo.
 */
export function particionProtegidas(piezas: Pick<Pieza, 'referencia' | 'redes'>[], protegidas: Set<string>): Map<string, number> {
  const pads = new Map<string, number>();
  for (const p of piezas) for (const r of p.redes) pads.set(r, (pads.get(r) ?? 0) + 1);
  const padre = piezas.map((_, i) => i);
  const raiz = (i: number): number => (padre[i] === i ? i : (padre[i] = raiz(padre[i])));
  const primera = new Map<string, number>();
  for (const [i, p] of piezas.entries()) for (const r of p.redes) {
    if (esRedDeAlimentacion(r, pads.get(r))) continue;
    const j = primera.get(r);
    if (j === undefined) primera.set(r, i); else padre[raiz(i)] = raiz(j);
  }
  const out = new Map<string, number>();
  for (const [i, p] of piezas.entries()) if (protegidas.has(p.referencia)) out.set(p.referencia, raiz(i));
  return out;
}

/** Pares de protegidas que estaban unidas por señal y dejan de estarlo. */
export function caminosCortados(antes: Map<string, number>, despues: Map<string, number>): [string, string][] {
  const refs = [...antes.keys()].filter((r) => despues.has(r));
  const cortes: [string, string][] = [];
  const visto = new Set<string>();
  for (const x of refs) for (const y of refs) {
    if (x >= y || antes.get(x) !== antes.get(y) || despues.get(x) === despues.get(y)) continue;
    const k = [despues.get(x), despues.get(y)].sort().join('|');
    if (!visto.has(k)) { visto.add(k); cortes.push([x, y]); }
  }
  return cortes;
}
