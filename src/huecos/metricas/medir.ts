/**
 * Hueco 11 · Métricas de una revisión: área del contorno, capas, pistas, vías y pads.
 * Se miden sobre el mismo archivo `.kicad_pcb` que recibió el motor; la fuente es su sha256.
 * El área es el lazo exterior menos los calados interiores. Si alguna cadena del contorno no cierra,
 * el área sale de la caja del contorno y lo dice (`metodoArea`). Pistas y capas se cuentan en el archivo,
 * no en la geometría teselada; una tabla de capas ausente es «no medido», no se infiere.
 */
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { parseBoard, type Board } from '../../../prototipo-vite/src/lib/kicad';

export interface Metricas {
  areaMm2: number | null;
  /** `poligono`: contorno cerrado en Edge.Cuts. `caja`: el contorno no cierra; se usa su caja. `sin_contorno`: no hay Edge.Cuts. */
  metodoArea: 'poligono' | 'caja' | 'sin_contorno';
  anchoMm: number | null;
  altoMm: number | null;
  /** `null`: el archivo no declara su tabla de capas; no se infiere. */
  capasCobre: number | null;
  pistas: number;
  largoPistasMm: number;
  vias: number;
  pads: number;
  huellas: number;
  fuente: { boardHash: string; lector: string };
}

type Pt = { x: number; y: number };
const TOL = 1e-3;
const igual = (a: Pt, b: Pt) => Math.abs(a.x - b.x) < TOL && Math.abs(a.y - b.y) < TOL;

/** Encadena segmentos en lazos. Devuelve los lazos cerrados y cuántas cadenas quedaron abiertas. */
function lazos(edges: [Pt, Pt][]): { cerrados: Pt[][]; abiertas: number } {
  const libres = edges.slice();
  const cerrados: Pt[][] = [];
  let abiertas = 0;
  while (libres.length) {
    const [a, b] = libres.shift()!;
    const lazo: Pt[] = [a, b];
    let cerrado = igual(a, b);
    for (let guarda = 0; !cerrado && guarda < 100_000 && libres.length; guarda++) {
      const ultimo = lazo[lazo.length - 1];
      const i = libres.findIndex(([p, q]) => igual(p, ultimo) || igual(q, ultimo));
      if (i < 0) break;
      const [p, q] = libres.splice(i, 1)[0];
      lazo.push(igual(p, ultimo) ? q : p);
      if (igual(lazo[lazo.length - 1], lazo[0])) cerrado = true;
    }
    if (cerrado) cerrados.push(lazo); else abiertas++;
  }
  return { cerrados, abiertas };
}

const areaPoligono = (l: Pt[]) => {
  let s = 0;
  for (let k = 0; k + 1 < l.length; k++) s += l[k].x * l[k + 1].y - l[k + 1].x * l[k].y;
  return Math.abs(s) / 2;
};
const dentro = (p: Pt, l: Pt[]) => {
  let c = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    if ((l[i].y > p.y) !== (l[j].y > p.y) && p.x < ((l[j].x - l[i].x) * (p.y - l[i].y)) / (l[j].y - l[i].y) + l[i].x) c = !c;
  }
  return c;
};

/** Área del contorno: el lazo exterior menos los calados que quedan dentro. `null` si alguna cadena no cierra. */
function areaContorno(edges: [Pt, Pt][]): number | null {
  const { cerrados, abiertas } = lazos(edges);
  if (abiertas > 0 || !cerrados.length) return null;
  const orden = cerrados.map((l) => ({ l, a: areaPoligono(l) })).sort((x, y) => y.a - x.a);
  const exterior = orden[0];
  const calados = orden.slice(1).filter((x) => dentro(x.l[0], exterior.l)).reduce((s, x) => s + x.a, 0);
  return exterior.a - calados;
}

/** `fisico`: lo que dice el archivo antes de teselar (pistas reales, si declara sus capas). */
export function medirBoard(board: Board, boardHash: string, fisico: { pistas?: number; capasDeclaradas?: boolean } = {}): Metricas {
  let metodoArea: Metricas['metodoArea'] = 'sin_contorno';
  let areaMm2: number | null = null, anchoMm: number | null = null, altoMm: number | null = null;
  if (board.edges.length) {
    const xs = board.edges.flatMap(([a, b]) => [a.x, b.x]);
    const ys = board.edges.flatMap(([a, b]) => [a.y, b.y]);
    anchoMm = Math.max(...xs) - Math.min(...xs);
    altoMm = Math.max(...ys) - Math.min(...ys);
    const poligono = areaContorno(board.edges);
    if (poligono !== null) { areaMm2 = poligono; metodoArea = 'poligono'; } else { areaMm2 = anchoMm * altoMm; metodoArea = 'caja'; }
  }
  const r = (n: number | null) => (n === null ? null : Math.round(n * 1000) / 1000);
  return {
    areaMm2: r(areaMm2), metodoArea, anchoMm: r(anchoMm), altoMm: r(altoMm),
    capasCobre: fisico.capasDeclaradas === false ? null : board.copperLayers.length,
    pistas: fisico.pistas ?? board.tracks.length,
    largoPistasMm: r(board.tracks.reduce((s, t) => s + Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y), 0)) ?? 0,
    vias: board.vias.length,
    pads: board.pads.length,
    huellas: board.footprints,
    fuente: { boardHash, lector: 'prototipo-vite/src/lib/kicad.ts sobre el .kicad_pcb de la corrida' },
  };
}

export function medirTexto(texto: string, boardHash: string): Metricas {
  const hijos = bloquesPlaca(texto).hijos;
  return medirBoard(parseBoard(texto, 'board.kicad_pcb'), boardHash, {
    pistas: hijos.filter((b) => b.cabeza === 'segment' || b.cabeza === 'arc').length,
    capasDeclaradas: hijos.some((b) => b.cabeza === 'layers'),
  });
}
