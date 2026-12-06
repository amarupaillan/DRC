/**
 * Hueco 4 · Manos. Pistas, vías y zonas leídas sobre el texto tal cual, con la posición de su
 * bloque, para quitar cobre sin reescribir el resto del archivo. Sirve para KiCad ≤9 (`(net 3 "GND")` + tabla) y 10 (`(net "GND")`).
 */
import { bloquesPlaca, type Bloque } from '@/server/runs/sexpr-texto';
import { arcPts } from '../../../prototipo-vite/src/lib/geom';

export interface Tramo {
  uuid: string | null;
  tipo: 'segment' | 'arc';
  a: { x: number; y: number };
  b: { x: number; y: number };
  /** Polilínea del tramo: dos puntos en un segmento, varios en un arco. */
  puntos: { x: number; y: number }[];
  ancho: number;
  capa: string;
  red: string | null;
  bloque: Bloque;
}

export interface ViaPlaca { uuid: string | null; x: number; y: number; diametro: number; capas: string[]; red: string | null; bloque: Bloque }
export interface ZonaPlaca {
  red: string | null; capas: string[]; puntos: { x: number; y: number }[];
  /** Relleno guardado por KiCad, por capa. Es lo que une de verdad; el contorno solo lo limita. */
  rellenos: { capa: string; puntos: { x: number; y: number }[] }[];
  bloque: Bloque;
}

export interface PlacaLeida {
  tramos: Tramo[];
  vias: ViaPlaca[];
  zonas: ZonaPlaca[];
  /** Número → nombre (KiCad ≤9). Vacío en KiCad 10. */
  tablaRedes: Map<string, string>;
  bloques: Bloque[];
}

const num = (s: string | undefined, d = 0) => (s === undefined ? d : Number(s));

/** Nombre de red de un bloque: primer `(net …)` que aparece en el texto dado. */
export function redDe(texto: string, tabla: Map<string, string>): string | null {
  const m = /\(net\s+(\d+)?\s*(?:"((?:[^"\\]|\\.)*)")?\s*\)/.exec(texto);
  if (!m) return null;
  const nombre = m[2] !== undefined ? m[2] : tabla.get(m[1] ?? '') ?? null;
  return nombre ? nombre : null;
}

const punto = (t: string, cabeza: string) => {
  const m = new RegExp(`\\(${cabeza}\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\)`).exec(t);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 };
};
const capasDe = (t: string) => {
  const l = /\(layers\s+([^)]*)\)/.exec(t);
  if (l) return [...l[1].matchAll(/"([^"]+)"|(\S+)/g)].map((x) => x[1] ?? x[2]);
  const u = /\(layer\s+"?([^"\s)]+)"?\)/.exec(t);
  return u ? [u[1]] : [];
};
const uuidDe = (t: string) => /\(uuid\s+"([^"]+)"\)/.exec(t)?.[1] ?? null;

export function leerPlaca(texto: string): PlacaLeida {
  const { hijos } = bloquesPlaca(texto);
  const tablaRedes = new Map<string, string>();
  for (const h of hijos) if (h.cabeza === 'net') {
    const m = /^\(net\s+(\d+)\s+"((?:[^"\\]|\\.)*)"/.exec(h.texto);
    if (m) tablaRedes.set(m[1], m[2]);
  }
  const tramos: Tramo[] = [], vias: ViaPlaca[] = [], zonas: ZonaPlaca[] = [];
  for (const b of hijos) {
    if (b.cabeza === 'segment' || b.cabeza === 'arc') {
      const a = punto(b.texto, 'start'), e = punto(b.texto, 'end');
      const mid = b.cabeza === 'arc' && /\(mid\s/.test(b.texto) ? punto(b.texto, 'mid') : null;
      tramos.push({ uuid: uuidDe(b.texto), tipo: b.cabeza, a, b: e, puntos: mid ? arcPts(a, mid, e) : [a, e], ancho: num(/\(width\s+([\d.]+)\)/.exec(b.texto)?.[1], 0.2), capa: capasDe(b.texto)[0] ?? '', red: redDe(b.texto, tablaRedes), bloque: b });
    } else if (b.cabeza === 'via') {
      const at = punto(b.texto, 'at');
      vias.push({ uuid: uuidDe(b.texto), x: at.x, y: at.y, diametro: num(/\(size\s+([\d.]+)\)/.exec(b.texto)?.[1], 0.6), capas: capasDe(b.texto), red: redDe(b.texto, tablaRedes), bloque: b });
    } else if (b.cabeza === 'zone') {
      const nombre = /\(net_name\s+"((?:[^"\\]|\\.)*)"\)/.exec(b.texto)?.[1];
      const poly = /\(polygon\s+\(pts([^]*?)\)\s*\)/.exec(b.texto)?.[1] ?? '';
      const xy = (t: string) => [...t.matchAll(/\(xy\s+(-?[\d.]+)\s+(-?[\d.]+)\)/g)].map((p) => ({ x: Number(p[1]), y: Number(p[2]) }));
      const rellenos = [...b.texto.matchAll(/\(filled_polygon\s+\(layer\s+"?([^"\s)]+)"?\)\s*(?:\(island\)\s*)?\(pts([^]*?)\)\s*\)/g)].map((m) => ({ capa: m[1], puntos: xy(m[2]) }));
      zonas.push({ red: nombre || redDe(b.texto, tablaRedes), capas: capasDe(b.texto), puntos: xy(poly), rellenos, bloque: b });
    }
  }
  return { tramos, vias, zonas, tablaRedes, bloques: hijos };
}

/** Quita bloques de primer nivel con su sangría y su salto de línea; el resto queda igual. */
export function quitarBloques(texto: string, bloques: Bloque[]): string {
  let t = texto;
  for (const b of [...bloques].sort((x, y) => y.inicio - x.inicio)) {
    let fin = b.fin;
    while (t[fin] === ' ' || t[fin] === '\t') fin++;
    if (t[fin] === '\n') fin++;
    let ini = b.inicio;
    while (ini > 0 && (t[ini - 1] === ' ' || t[ini - 1] === '\t')) ini--;
    t = t.slice(0, ini) + t.slice(fin);
  }
  return t;
}
