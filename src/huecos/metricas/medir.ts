/**
 * Hueco 11 · Métricas de una revisión: área del contorno, capas, pistas, vías y pads.
 * Se miden sobre el mismo archivo `.kicad_pcb` que recibió el motor; la fuente es su sha256.
 * Si el contorno no cierra, el área sale de la caja del contorno y lo dice (`metodo`).
 */
import { parseBoard, type Board } from '../../../prototipo-vite/src/lib/kicad';

export interface Metricas {
  areaMm2: number | null;
  /** `poligono`: contorno cerrado en Edge.Cuts. `caja`: el contorno no cierra; se usa su caja. `sin_contorno`: no hay Edge.Cuts. */
  metodoArea: 'poligono' | 'caja' | 'sin_contorno';
  anchoMm: number | null;
  altoMm: number | null;
  capasCobre: number;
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

/** Encadena segmentos en lazos cerrados; devuelve el área del mayor (fórmula del polígono). */
function areaContorno(edges: [Pt, Pt][]): number | null {
  const libres = edges.slice();
  let mayor: number | null = null;
  while (libres.length) {
    const [a, b] = libres.shift()!;
    const lazo: Pt[] = [a, b];
    let cerrado = false;
    for (let guarda = 0; guarda < 100_000 && libres.length; guarda++) {
      const ultimo = lazo[lazo.length - 1];
      const i = libres.findIndex(([p, q]) => igual(p, ultimo) || igual(q, ultimo));
      if (i < 0) break;
      const [p, q] = libres.splice(i, 1)[0];
      lazo.push(igual(p, ultimo) ? q : p);
      if (igual(lazo[lazo.length - 1], lazo[0])) { cerrado = true; break; }
    }
    if (!cerrado) continue;
    let s = 0;
    for (let k = 0; k + 1 < lazo.length; k++) s += lazo[k].x * lazo[k + 1].y - lazo[k + 1].x * lazo[k].y;
    const area = Math.abs(s) / 2;
    if (mayor === null || area > mayor) mayor = area;
  }
  return mayor;
}

export function medirBoard(board: Board, boardHash: string): Metricas {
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
    capasCobre: board.copperLayers.length,
    pistas: board.tracks.length,
    largoPistasMm: r(board.tracks.reduce((s, t) => s + Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y), 0)) ?? 0,
    vias: board.vias.length,
    pads: board.pads.length,
    huellas: board.footprints,
    fuente: { boardHash, lector: 'prototipo-vite/src/lib/kicad.ts sobre el .kicad_pcb de la corrida' },
  };
}

export function medirTexto(texto: string, boardHash: string): Metricas {
  return medirBoard(parseBoard(texto, 'board.kicad_pcb'), boardHash);
}
