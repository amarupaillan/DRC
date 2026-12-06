/**
 * Acciones rápidas: de un hallazgo del DRC a cambios concretos del catálogo de Manos.
 *
 * Es un planificador determinista: lee el mensaje del motor (margen exigido y real), la geometría
 * de las pistas implicadas y la posición de las huellas, y arma cambios con sus cifras. No decide
 * si el cambio sirve: eso lo dice el DRC sobre una copia. Nunca propone relajar, excluir ni cambiar
 * una regla (RU). Lo que el catálogo no puede arreglar (rutear, borrar, rotular) se dice literal.
 */
import type { PcbQaFinding, PcbQaRun } from '@/contracts/pcbqa';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { aplicarCambio, Cambio, describirCambio } from '@/huecos/edicion/cambios';

export type Confianza = 'alta' | 'media' | 'baja';

export interface AccionRapida {
  id: string;
  findingId: string | null;
  titulo: string;
  detalle: string;
  riesgo: string;
  confianza: Confianza;
  cambio: Cambio;
}

export interface PlanHallazgo {
  findingId: string;
  ruleCode: string;
  acciones: AccionRapida[];
  /** Si no hay acciones: por qué el catálogo no lo resuelve y qué haría falta. */
  sinArreglo: string | null;
}

export interface ProblemaGeneral {
  ruleCode: string;
  titulo: string;
  hallazgos: number;
  arreglables: number;
  /** Lo que el agente autónomo recibe como alcance. */
  alcance: Alcance;
  nota: string;
}

export type Alcance =
  | { tipo: 'todos' }
  | { tipo: 'errores' }
  | { tipo: 'regla'; ruleCode: string }
  | { tipo: 'hallazgo'; findingId: string };

export interface Pista { uuid: string; x1: number; y1: number; x2: number; y2: number; ancho: number; capa: string | null }

/** Holgura extra sobre lo que pide la regla, para no quedar justo en el límite por redondeo. */
export const HOLGURA_MM = 0.05;
/** Ancho mínimo al que el planificador está dispuesto a afinar una pista. */
export const ANCHO_MIN_MM = 0.1;
const ORDEN: Record<Confianza, number> = { alta: 0, media: 1, baja: 2 };
const r3 = (n: number) => Math.round(n * 1000) / 1000;

const SIN_ARREGLO: Record<string, string> = {
  unconnected_items: 'Falta una conexión: hay que rutear la pista en KiCad. El catálogo mueve y ajusta, no rutea.',
  track_dangling: 'La pista tiene un extremo suelto: hay que completarla o borrar el tramo en KiCad. El catálogo no borra ni rutea.',
  via_dangling: 'La vía no conecta nada: hay que borrarla o conectarla en KiCad. El catálogo no borra.',
  isolated_copper: 'Cobre aislado: se corrige en la zona (relleno) en KiCad. El catálogo no edita zonas.',
  starved_thermal: 'Alivio térmico con pocos rayos: se ajusta en la zona o el pad en KiCad.',
  lib_footprint_issues: 'El motor informa un problema al localizar o cargar la biblioteca de la huella. Conserva el mensaje del reporte y recupera la biblioteca de origen para contrastarla. No demuestra una huella física incorrecta ni autoriza actualizarla.',
  lib_footprint_mismatch: 'La huella difiere de su copia en la biblioteca. Compara ambas versiones y su procedencia antes de proponer una actualización; ninguna se sustituye automáticamente.',
  silk_overlap: 'Serigrafía superpuesta: se mueve el texto en KiCad. El catálogo no mueve textos.',
  silk_over_copper: 'Serigrafía sobre cobre: se mueve o recorta el texto en KiCad.',
  silk_edge_clearance: 'Serigrafía cerca del borde: se mueve el texto en KiCad.',
  text_height: 'Altura de texto: se cambia el texto en KiCad.',
  text_thickness: 'Grosor de texto: se cambia el texto en KiCad.',
  missing_courtyard: 'La huella no trae patio (courtyard): se corrige en la biblioteca.',
  malformed_courtyard: 'Patio mal formado: se corrige en la biblioteca.',
  duplicate_footprints: 'Huellas duplicadas: hay que borrar una en KiCad.',
  extra_footprint: 'Huella sin símbolo: se resuelve sincronizando con el esquemático.',
  missing_footprint: 'Falta una huella del esquemático: se actualiza la placa desde el esquemático.',
  net_conflict: 'Conflicto de red con el esquemático: se actualiza la placa desde el esquemático.',
  shorting_items: 'KiCad detectó contacto entre objetos declarados con redes distintas o sin red. Revisa los objetos, sus redes y la intención de esa unión antes de proponer un cambio. Puede requerir corregir una representación de huella o el circuito; el catálogo no decide la causa ni rerutea automáticamente.',
};

/** Cifras del mensaje del motor, en orden: en «margen 0.2000 mm; real 0.1000 mm» → [0.2, 0.1]. */
export function cifrasMensaje(msg: string): number[] {
  return [...msg.matchAll(/(-?\d+(?:[.,]\d+)?)\s*mm/g)].map((m) => Number(m[1].replace(',', '.'))).filter(Number.isFinite);
}

/** Exigido y real según el mensaje: la primera cifra es la regla y la última lo medido. */
export function exigidoYReal(msg: string): { exigido: number; real: number } | null {
  const c = cifrasMensaje(msg);
  return c.length >= 2 ? { exigido: c[0], real: c[c.length - 1] } : null;
}

const num = (re: RegExp, t: string) => { const m = re.exec(t); return m ? [Number(m[1]), Number(m[2])] as const : null; };

/** Pistas (segment y arc) de la placa por uuid, con su geometría. */
export function pistasPorUuid(placa: string): Map<string, Pista> {
  const out = new Map<string, Pista>();
  for (const b of bloquesPlaca(placa).hijos) {
    if (b.cabeza !== 'segment' && b.cabeza !== 'arc') continue;
    const uuid = /\(uuid\s+"?([0-9a-fA-F-]{8,40})"?\)/.exec(b.texto)?.[1];
    const s = num(/\(start\s+(-?[\d.]+)\s+(-?[\d.]+)\)/, b.texto);
    const e = num(/\(end\s+(-?[\d.]+)\s+(-?[\d.]+)\)/, b.texto);
    const w = /\(width\s+([\d.]+)\)/.exec(b.texto);
    if (!uuid || !s || !e) continue;
    out.set(uuid, { uuid, x1: s[0], y1: s[1], x2: e[0], y2: e[1], ancho: w ? Number(w[1]) : NaN, capa: /\(layer\s+"([^"]+)"\)/.exec(b.texto)?.[1] ?? null });
  }
  return out;
}

/** Normal unitaria de una pista. Una pista de largo cero no tiene normal. */
function normal(p: Pista): { nx: number; ny: number } | null {
  const dx = p.x2 - p.x1, dy = p.y2 - p.y1, l = Math.hypot(dx, dy);
  return l < 1e-9 ? null : { nx: -dy / l, ny: dx / l };
}

/** Desplazamiento de `p` en `d` mm, alejándose del punto (ox, oy) por la normal de la pista. */
function alejar(p: Pista, ox: number, oy: number, d: number): { dxMm: number; dyMm: number } | null {
  const n = normal(p);
  if (!n) return null;
  const mx = (p.x1 + p.x2) / 2, my = (p.y1 + p.y2) / 2;
  const lado = Math.sign((mx - ox) * n.nx + (my - oy) * n.ny) || 1;
  const dxMm = r3(lado * n.nx * d), dyMm = r3(lado * n.ny * d);
  return dxMm === 0 && dyMm === 0 ? null : { dxMm, dyMm };
}

/** Referencia de una huella en la descripción de un ítem: «Footprint U3», «Huella R12 …». */
export function referenciaItem(desc: string): string | null {
  return /\b(?:footprint|huella)\s+([A-Za-z][A-Za-z0-9_.-]{0,31})/i.exec(desc)?.[1] ?? null;
}

function accion(f: PcbQaFinding | null, cambio: Cambio, titulo: string, detalle: string, riesgo: string, confianza: Confianza, n: number): AccionRapida | null {
  const ok = Cambio.safeParse(cambio);
  if (!ok.success) return null;
  return { id: `${f?.findingId ?? 'general'}#${n}`, findingId: f?.findingId ?? null, titulo, detalle: `${detalle} ${describirCambio(ok.data)}.`, riesgo, confianza, cambio: ok.data };
}

/** Acciones del catálogo para un hallazgo. Ordenadas de más a menos confianza. */
/**
 * Prueba en seco, con memoria: dice por qué un cambio no se puede aplicar a la placa, o `null` si se puede.
 * Las pistas salen de la propia placa; lo que puede fallar es el contorno (sin cobre, borde dentro de una
 * huella) o una huella sin posición. Se prueba una vez por tipo y huella, no por hallazgo.
 */
export function comprobador(placa: string): (c: Cambio) => string | null {
  const memoria = new Map<string, string | null>();
  return (c) => {
    const clave = c.tipo === 'mover_huella' || c.tipo === 'quitar_huella' ? `${c.tipo}:${c.referencia}` : c.tipo === 'recortar_contorno' ? 'recortar' : null;
    if (clave === null) return null;
    if (!memoria.has(clave)) {
      try {
        memoria.set(clave, aplicarCambio(placa, c).texto === placa ? 'El cambio no modifica la placa: la revisión sería idéntica a la base.' : null);
      } catch (e) { memoria.set(clave, e instanceof Error ? e.message : String(e)); }
    }
    return memoria.get(clave) ?? null;
  };
}

export function planearHallazgo(f: PcbQaFinding, placa: string, pistas = pistasPorUuid(placa), aplicable = comprobador(placa)): PlanHallazgo {
  const acciones: (AccionRapida | null)[] = [];
  const add = (c: Cambio, t: string, d: string, r: string, conf: Confianza) => acciones.push(accion(f, c, t, d, r, conf, acciones.length));
  const medida = exigidoYReal(f.message);
  const itemsPista = f.items.map((it) => ({ it, p: it.uuid ? pistas.get(it.uuid) ?? null : null }));
  const conPista = itemsPista.filter((x) => x.p) as { it: PcbQaFinding['items'][number]; p: Pista }[];

  if (f.excluded) return { findingId: f.findingId, ruleCode: f.ruleCode, acciones: [], sinArreglo: 'Excluido en KiCad: no se toca.' };

  switch (f.ruleCode) {
    case 'clearance':
    case 'hole_clearance':
    case 'copper_edge_clearance':
    case 'edge_clearance': {
      if (!medida || medida.exigido <= medida.real) break;
      const falta = r3(medida.exigido - medida.real + HOLGURA_MM);
      // Cada pista implicada se aleja del otro ítem por su normal.
      for (const { it, p } of conPista) {
        const otro = f.items.find((x) => x !== it)?.position ?? null;
        const ox = otro?.x ?? (f.location?.x ?? p.x1), oy = otro?.y ?? (f.location?.y ?? p.y1);
        const mov = alejar(p, ox, oy, falta);
        if (mov) add({ tipo: 'mover_pista', uuid: p.uuid, ...mov },
          `Separar ${etiqueta(it.description)} ${falta} mm`,
          `Falta ${r3(medida.exigido - medida.real)} mm para el margen de ${medida.exigido} mm; se mueve ${falta} mm con ${HOLGURA_MM} mm de holgura.`,
          'Mover la pista entera puede soltar sus extremos de pads o vías: el DRC lo dirá como hallazgo nuevo.',
          conPista.length === 2 ? 'alta' : 'media');
      }
      // Afinar una pista abre el hueco por ambos lados: la mitad del adelgazamiento por lado.
      for (const { it, p } of conPista) {
        if (!Number.isFinite(p.ancho)) continue;
        const nuevo = r3(p.ancho - 2 * falta);
        if (nuevo >= ANCHO_MIN_MM) add({ tipo: 'ancho_pista', uuid: p.uuid, anchoMm: nuevo },
          `Afinar ${etiqueta(it.description)} a ${nuevo} mm`,
          `Gana ${falta} mm de separación por lado sin mover la pista.`,
          'Una pista más angosta conduce menos corriente; si su clase de red pide más ancho, el DRC lo marcará.',
          'media');
      }
      if (f.ruleCode !== 'clearance' && f.ruleCode !== 'hole_clearance') {
        add({ tipo: 'recortar_contorno', margenMm: r3(Math.max(1, medida.exigido + 0.5)) },
          'Ajustar el borde al cobre', 'Rehace el contorno como un rectángulo alrededor del cobre con margen suficiente.',
          'Cambia el tamaño de la placa: revisa que siga cabiendo en su carcasa.', 'baja');
      }
      break;
    }
    case 'track_width': {
      if (!medida) break;
      // Si la pista ya tiene ese ancho, el cambio sería nulo (#41).
      for (const { it, p } of conPista.filter(({ p }) => r3(p.ancho) !== r3(medida.exigido))) add({ tipo: 'ancho_pista', uuid: p.uuid, anchoMm: r3(medida.exigido) },
        `Ancho de ${etiqueta(it.description)} a ${r3(medida.exigido)} mm`,
        `La regla pide ${medida.exigido} mm y la pista mide ${medida.real} mm.`,
        'Una pista más ancha puede quedar a menos margen de sus vecinas: el DRC lo dirá.', 'alta');
      break;
    }
    case 'courtyards_overlap':
    case 'footprint': {
      const huellas = f.items.map((it) => ({ ref: referenciaItem(it.description), pos: it.position })).filter((h) => h.ref && h.pos) as { ref: string; pos: NonNullable<PcbQaFinding['location']> }[];
      if (huellas.length < 2) break;
      const [a, b] = huellas;
      let vx = b.pos.x - a.pos.x, vy = b.pos.y - a.pos.y;
      const l = Math.hypot(vx, vy);
      if (l < 1e-6) { vx = 1; vy = 0; } else { vx /= l; vy /= l; }
      for (const d of [0.5, 1, 2]) {
        add({ tipo: 'mover_huella', referencia: b.ref, dxMm: r3(vx * d), dyMm: r3(vy * d) },
          `Alejar ${b.ref} de ${a.ref} ${d} mm`, `Los patios de ${a.ref} y ${b.ref} se pisan; se aleja ${b.ref} en la dirección que los separa.`,
          'Las pistas conectadas a la huella no la siguen: pueden quedar extremos sueltos.', d === 1 ? 'media' : 'baja');
      }
      break;
    }
    default: break;
  }

  // Empujones de 0,2 mm para pistas de reglas de cercanía que el planificador no conoce por nombre.
  const real = acciones.filter((a): a is AccionRapida => a !== null);
  if (!real.length && !SIN_ARREGLO[f.ruleCode] && /clearance|bridge|annular|hole|via/.test(f.ruleCode)) {
    for (const { it, p } of conPista.slice(0, 2)) {
      const mov = alejar(p, f.location?.x ?? p.x1, f.location?.y ?? p.y1, 0.2);
      if (mov) real.push(accion(f, { tipo: 'mover_pista', uuid: p.uuid, ...mov }, `Empujar ${etiqueta(it.description)} 0,2 mm`,
        'Intento genérico: aleja la pista del punto del hallazgo.', 'Sin cifra de la regla en el mensaje: puede no alcanzar o crear otro hallazgo.', 'baja', real.length)!);
    }
  }
  // Solo se ofrece lo que se puede aplicar: aceptar una acción que después falla no sirve (#30).
  const motivosNoAplica: string[] = [];
  for (let i = real.length - 1; i >= 0; i--) {
    const motivo = aplicable(real[i].cambio);
    if (motivo) { motivosNoAplica.push(motivo); real.splice(i, 1); }
  }
  real.sort((x, y) => ORDEN[x.confianza] - ORDEN[y.confianza]);
  const sinArreglo = real.length ? null
    : motivosNoAplica.length ? `El cambio del catálogo no se puede aplicar a esta placa: ${[...new Set(motivosNoAplica)].join(' ')}`
    : SIN_ARREGLO[f.ruleCode]
      ?? (f.ruleCode === 'clearance' && !conPista.length ? 'Los ítems no son pistas (pads, zonas o textos): el catálogo solo mueve pistas y huellas. Se corrige en KiCad.'
      : medida === null && ['clearance', 'track_width', 'copper_edge_clearance'].includes(f.ruleCode) ? 'El mensaje del motor no trae las cifras de la regla: no se puede calcular el cambio.'
      : 'El catálogo de Manos no tiene un cambio para esta regla. Prepara una propuesta o corrígelo en KiCad.');
  return { findingId: f.findingId, ruleCode: f.ruleCode, acciones: real, sinArreglo };
}

/** «Pista [SIG_A] en (F.Cu), longitud 20 mm» → «SIG_A». */
export function etiqueta(desc: string): string {
  return /\[([^\]]+)\]/.exec(desc)?.[1] ?? referenciaItem(desc) ?? 'la pista';
}

const NOMBRES: Record<string, string> = {
  clearance: 'separación entre cobre', track_width: 'ancho de pista', courtyards_overlap: 'patios superpuestos',
  copper_edge_clearance: 'cobre cerca del borde', hole_clearance: 'separación a agujeros', unconnected_items: 'conexiones faltantes',
  track_dangling: 'pistas con extremo suelto', silk_overlap: 'serigrafía superpuesta', silk_over_copper: 'serigrafía sobre cobre',
};
export const nombreRegla = (code: string) => NOMBRES[code] ?? code.replace(/_/g, ' ');

/** Plan de todos los hallazgos y problemas generales agrupados por regla. */
export function planearCorrida(run: PcbQaRun, placa: string): { planes: PlanHallazgo[]; generales: ProblemaGeneral[] } {
  const pistas = pistasPorUuid(placa);
  const aplicable = comprobador(placa);
  const planes = run.findings.map((f) => planearHallazgo(f, placa, pistas, aplicable));
  const porRegla = new Map<string, PlanHallazgo[]>();
  for (const p of planes) porRegla.set(p.ruleCode, [...(porRegla.get(p.ruleCode) ?? []), p]);
  const generales = [...porRegla.entries()].map(([ruleCode, ps]): ProblemaGeneral => {
    const arreglables = ps.filter((p) => p.acciones.length).length;
    return {
      ruleCode, titulo: nombreRegla(ruleCode), hallazgos: ps.length, arreglables, alcance: { tipo: 'regla', ruleCode },
      nota: arreglables ? `${arreglables} de ${ps.length} con cambios del catálogo` : (ps[0].sinArreglo ?? 'Sin cambio en el catálogo'),
    };
  }).sort((a, b) => b.arreglables - a.arreglables || b.hallazgos - a.hallazgos);
  return { planes, generales };
}

/** Hallazgos que entran en un alcance. */
export function enAlcance(run: PcbQaRun, a: Alcance): PcbQaFinding[] {
  const vivos = run.findings.filter((f) => !f.excluded);
  switch (a.tipo) {
    case 'todos': return vivos;
    case 'errores': return vivos.filter((f) => f.severity === 'error');
    case 'regla': return vivos.filter((f) => f.ruleCode === a.ruleCode);
    case 'hallazgo': return vivos.filter((f) => f.findingId === a.findingId);
  }
}
