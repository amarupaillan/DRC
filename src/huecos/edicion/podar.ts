/**
 * Hueco 4 · Manos. Quitar una pieza sin dejar cobre suelto.
 *
 * Al borrar una huella, las pistas que llegaban a sus pads quedan con un extremo al aire y el DRC
 * las marca (track_dangling, via_dangling). Esta poda quita, solo en las redes que tocaba la pieza:
 * - todo el cobre de una red que se queda sin pads (y sus zonas) o con un único pad;
 * - de forma iterativa, los tramos con un extremo que no llega a nada y las vías que no unen capas.
 * Las demás redes y el resto del archivo quedan byte a byte igual. El DRC decide si quedó bien.
 */
import { parseBoard, type Pad } from '../../../prototipo-vite/src/lib/kicad';
import { pointInPoly, type Pt } from '../../../prototipo-vite/src/lib/geom';
import { leerPlaca, quitarBloques, type Tramo, type ViaPlaca } from './placa';
import type { Bloque } from '@/server/runs/sexpr-texto';

const TOL = 0.005;
/** Hueco típico del alivio térmico alrededor de una vía en una zona de su red. */
const ALIVIO_MM = 0.6;

function distSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function distPoli(p: Pt, pts: Pt[]): number {
  let d = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) d = Math.min(d, distSeg(p, pts[i], pts[i + 1]));
  return pts.length === 1 ? Math.hypot(p.x - pts[0].x, p.y - pts[0].y) : d;
}

function cercaDePoligono(p: Pt, poly: Pt[], margen: number): boolean {
  if (poly.length < 3) return false;
  if (pointInPoly(p, poly)) return true;
  for (let i = 0; i < poly.length; i++) if (distSeg(p, poly[i], poly[(i + 1) % poly.length]) <= margen) return true;
  return false;
}

function enPad(p: Pt, pad: Pad, margen: number): boolean {
  const s = pad.shape;
  if (s.r > 0) return distSeg(p, s.pts[0], s.pts[1] ?? s.pts[0]) <= s.r + margen;
  if (s.pts.length >= 3 && pointInPoly(p, s.pts)) return true;
  for (let i = 0; i < s.pts.length; i++) if (distSeg(p, s.pts[i], s.pts[(i + 1) % s.pts.length]) <= margen) return true;
  return false;
}

const enCapa = (capas: string[], capa: string) => capas.includes(capa) || capas.includes('*.Cu') || (capas.includes('F.Cu') && capas.includes('B.Cu') && capa.endsWith('.Cu'));

export interface ResultadoPoda { texto: string; tramos: number; vias: number; zonas: number; redesSinCobre: string[] }

/** Poda el cobre suelto de `redes` en `texto` (que ya no tiene la pieza quitada). */
export function podarRedes(texto: string, redes: Set<string>): ResultadoPoda {
  if (!redes.size) return { texto, tramos: 0, vias: 0, zonas: 0, redesSinCobre: [] };
  const placa = leerPlaca(texto);
  const board = parseBoard(texto, 'poda.kicad_pcb');
  const padsPorRed = new Map<string, Pad[]>();
  for (const p of board.pads) if (p.net && redes.has(p.net)) padsPorRed.set(p.net, [...(padsPorRed.get(p.net) ?? []), p]);

  const quitar: Bloque[] = [];
  const redesSinCobre: string[] = [];
  let nTramos = 0, nVias = 0, nZonas = 0;

  for (const red of redes) {
    const pads = padsPorRed.get(red) ?? [];
    let tramos = placa.tramos.filter((t) => t.red === red);
    let vias = placa.vias.filter((v) => v.red === red);
    const zonas = placa.zonas.filter((z) => z.red === red);
    if (pads.length <= 1) {
      // Una red con un pad o ninguno no une nada: su cobre sobra.
      quitar.push(...tramos.map((t) => t.bloque), ...vias.map((v) => v.bloque));
      nTramos += tramos.length; nVias += vias.length;
      // Una zona que ya no une dos pads queda como cobre aislado.
      quitar.push(...zonas.map((z) => z.bloque)); nZonas += zonas.length;
      if (tramos.length || vias.length) redesSinCobre.push(red);
      continue;
    }
    // Une el relleno guardado (o el contorno si la zona no está llena). `margen` cubre el ancho de la
    // pista o, en una vía, el anillo de alivio térmico que deja el relleno a su alrededor.
    const enZona = (p: Pt, capa: string | null, margen: number) => zonas.some((z) => z.rellenos.length
      ? z.rellenos.some((r) => (capa === null || r.capa === capa) && cercaDePoligono(p, r.puntos, margen))
      : (capa === null || enCapa(z.capas, capa)) && cercaDePoligono(p, z.puntos, margen));
    for (let vuelta = 0; vuelta < 400; vuelta++) {
      const anclado = (p: Pt, propio: Tramo): boolean => {
        const m = propio.ancho / 2;
        if (pads.some((pad) => enCapa(pad.layers, propio.capa) && enPad(p, pad, m))) return true;
        if (vias.some((v) => Math.hypot(p.x - v.x, p.y - v.y) <= v.diametro / 2 + TOL)) return true;
        if (enZona(p, propio.capa, m)) return true;
        // KiCad une un extremo a otra pista sobre su eje, no por solaparse con su ancho.
        return tramos.some((o) => o !== propio && o.capa === propio.capa && distPoli(p, o.puntos) <= TOL);
      };
      const sueltos = tramos.filter((t) => !anclado(t.a, t) || !anclado(t.b, t));
      const viaSuelta = (v: ViaPlaca) => {
        const c = { x: v.x, y: v.y };
        if (enZona(c, null, v.diametro / 2 + ALIVIO_MM)) return false;
        if (pads.some((pad) => enPad(c, pad, v.diametro / 2))) return false;
        const capas = new Set(tramos.filter((t) => distPoli(c, t.puntos) <= v.diametro / 2 + t.ancho / 2).map((t) => t.capa));
        return capas.size < 2;
      };
      const viasSueltas = vias.filter(viaSuelta);
      if (!sueltos.length && !viasSueltas.length) break;
      quitar.push(...sueltos.map((t) => t.bloque), ...viasSueltas.map((v) => v.bloque));
      nTramos += sueltos.length; nVias += viasSueltas.length;
      tramos = tramos.filter((t) => !sueltos.includes(t));
      vias = vias.filter((v) => !viasSueltas.includes(v));
    }
  }
  return { texto: quitarBloques(texto, quitar), tramos: nTramos, vias: nVias, zonas: nZonas, redesSinCobre };
}
