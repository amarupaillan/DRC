// .kicad_pcb → modelo de placa. Solo lo que el chequeo y el visor necesitan.
import { arcPts, bboxOf, rot, type BBox, type Pt, type Shape } from './geom';
import { child, children, head, isList, num, parseSexpr, str, type SNode } from './sexpr';

export interface Track {
  a: Pt;
  b: Pt;
  width: number;
  layer: string;
  net: string;
}
export interface Via {
  at: Pt;
  size: number;
  drill: number;
  layers: string[];
  net: string;
}
export interface Pad {
  ref: string;
  num: string;
  type: string;
  at: Pt;
  w: number;
  h: number;
  drill: number;
  layers: string[];
  net: string;
  shape: Shape;
}
export interface Zone {
  layer: string;
  net: string;
  pts: Pt[];
}
export interface Board {
  file: string;
  version: string;
  generator: string;
  thickness: number;
  copperLayers: string[];
  tracks: Track[];
  vias: Via[];
  pads: Pad[];
  zones: Zone[];
  edges: [Pt, Pt][];
  footprints: number;
  netCount: number;
  bbox: BBox;
  warnings: string[];
}

const layerRank = (name: string): number => {
  if (name === 'F.Cu') return 0;
  if (name === 'B.Cu') return 999;
  const m = /^In(\d+)\.Cu$/.exec(name);
  return m ? parseInt(m[1], 10) : 500;
};

const xy = (n: SNode[] | undefined): Pt => ({ x: num(n, 1), y: num(n, 2) });

/** Segmentos de una primitiva gráfica (gr_* o fp_*), en sus coordenadas locales. */
function graphicSegs(n: SNode[], kind: string): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  const chain = (pts: Pt[], closed: boolean) => {
    for (let i = 0; i + 1 < pts.length; i++) out.push([pts[i], pts[i + 1]]);
    if (closed && pts.length > 2) out.push([pts[pts.length - 1], pts[0]]);
  };
  const s = xy(child(n, 'start'));
  const e = xy(child(n, 'end'));
  if (kind === 'line') out.push([s, e]);
  else if (kind === 'rect') chain([s, { x: e.x, y: s.y }, e, { x: s.x, y: e.y }], true);
  else if (kind === 'arc') {
    const mid = child(n, 'mid');
    chain(mid ? arcPts(s, xy(mid), e) : [s, e], false);
  } else if (kind === 'circle') {
    const c = xy(child(n, 'center'));
    const r = Math.hypot(e.x - c.x, e.y - c.y);
    const pts: Pt[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      pts.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
    }
    chain(pts, true);
  } else if (kind === 'poly') {
    const pts = child(n, 'pts');
    if (pts) chain(children(pts, 'xy').map(xy), true);
  }
  return out;
}

export function parseBoard(text: string, file: string): Board {
  const root = parseSexpr(text).find((n) => head(n) === 'kicad_pcb') as SNode[] | undefined;
  if (!root) throw new Error('No es un archivo .kicad_pcb: falta el bloque (kicad_pcb …).');

  const warnings: string[] = [];
  const nets = new Map<string, string>();
  const netNames = new Set<string>();
  // KiCad ≤9 guarda (net 3) y una tabla (net 3 "GND"); versiones nuevas guardan (net "GND").
  const netOf = (n: SNode[]): string => {
    const node = child(n, 'net');
    if (!node) return '';
    const name = node.length > 2 ? str(node, 2) : nets.get(str(node, 1)) ?? str(node, 1);
    const clean = /^\d+$/.test(name) ? '' : name;
    if (clean) netNames.add(clean);
    return clean;
  };

  let copperLayers: string[] = [];
  const layersNode = child(root, 'layers');
  if (layersNode) {
    copperLayers = layersNode
      .filter(isList)
      .map((l) => str(l, 1))
      .filter((l) => l.endsWith('.Cu'))
      .sort((a, b) => layerRank(a) - layerRank(b));
  }
  if (!copperLayers.length) {
    copperLayers = ['F.Cu', 'B.Cu'];
    warnings.push('El archivo no declara capas; se asumen F.Cu y B.Cu.');
  }
  const expandLayers = (names: string[]): string[] => {
    const out = new Set<string>();
    for (const n of names) {
      if (n === '*.Cu') copperLayers.forEach((l) => out.add(l));
      else if (n === 'F&B.Cu') ['F.Cu', 'B.Cu'].forEach((l) => out.add(l));
      else if (n.endsWith('.Cu')) out.add(n);
    }
    return [...out];
  };
  const layerNames = (n: SNode[]): string[] => {
    const l = child(n, 'layers');
    if (l) return l.slice(1).filter((v): v is string => typeof v === 'string');
    const one = child(n, 'layer');
    return one ? [str(one, 1)] : [];
  };

  const board: Board = {
    file,
    version: str(child(root, 'version'), 1),
    generator: str(child(root, 'generator'), 1),
    thickness: num(child(child(root, 'general') ?? [], 'thickness'), 1, 1.6),
    copperLayers,
    tracks: [],
    vias: [],
    pads: [],
    zones: [],
    edges: [],
    footprints: 0,
    netCount: 0,
    bbox: [0, 0, 0, 0],
    warnings,
  };

  for (const n of children(root, 'net')) nets.set(str(n, 1), str(n, 2));

  let arcsWithoutMid = 0;
  for (let i = 1; i < root.length; i++) {
    const n = root[i];
    if (!isList(n)) continue;
    const tag = n[0];
    if (tag === 'segment') {
      board.tracks.push({
        a: xy(child(n, 'start')),
        b: xy(child(n, 'end')),
        width: num(child(n, 'width'), 1),
        layer: str(child(n, 'layer'), 1),
        net: netOf(n),
      });
    } else if (tag === 'arc') {
      const mid = child(n, 'mid');
      const s = xy(child(n, 'start'));
      const e = xy(child(n, 'end'));
      const pts = mid ? arcPts(s, xy(mid), e) : [s, e];
      if (!mid) arcsWithoutMid++;
      const base = { width: num(child(n, 'width'), 1), layer: str(child(n, 'layer'), 1), net: netOf(n) };
      for (let k = 0; k + 1 < pts.length; k++) board.tracks.push({ a: pts[k], b: pts[k + 1], ...base });
    } else if (tag === 'via') {
      const span = layerNames(n);
      const from = copperLayers.indexOf(span[0]);
      const to = copperLayers.indexOf(span[span.length - 1]);
      const layers = from >= 0 && to >= 0 ? copperLayers.slice(Math.min(from, to), Math.max(from, to) + 1) : copperLayers;
      board.vias.push({ at: xy(child(n, 'at')), size: num(child(n, 'size'), 1), drill: num(child(n, 'drill'), 1), layers, net: netOf(n) });
    } else if (tag === 'footprint' || tag === 'module') {
      board.footprints++;
      const at = child(n, 'at');
      const origin = xy(at);
      const angle = num(at, 3);
      let ref = '';
      for (const p of children(n, 'property')) if (str(p, 1) === 'Reference') ref = str(p, 2);
      if (!ref) for (const t of children(n, 'fp_text')) if (str(t, 1) === 'reference') ref = str(t, 2);
      const toBoard = (p: Pt): Pt => {
        const r = rot(p, angle);
        return { x: origin.x + r.x, y: origin.y + r.y };
      };
      for (const p of children(n, 'pad')) {
        const pat = child(p, 'at');
        const center = toBoard(xy(pat));
        // El ángulo guardado en el pad ya incluye la rotación de la huella.
        const padAngle = num(pat, 3);
        const size = child(p, 'size');
        const w = num(size, 1), h = num(size, 2, num(size, 1));
        const kind = str(p, 3);
        const place = (q: Pt): Pt => {
          const r = rot(q, padAngle);
          return { x: center.x + r.x, y: center.y + r.y };
        };
        let shape: Shape;
        if (kind === 'circle') shape = { pts: [center], r: w / 2 };
        else if (kind === 'oval') {
          const half = Math.abs(w - h) / 2;
          const axis = w >= h ? { x: half, y: 0 } : { x: 0, y: half };
          shape = { pts: [place({ x: -axis.x, y: -axis.y }), place(axis)], r: Math.min(w, h) / 2 };
        } else {
          // rect, roundrect, trapezoid, custom: caja exterior. Conservador en las esquinas redondeadas.
          shape = { pts: [place({ x: -w / 2, y: -h / 2 }), place({ x: w / 2, y: -h / 2 }), place({ x: w / 2, y: h / 2 }), place({ x: -w / 2, y: h / 2 })], r: 0 };
        }
        const drillNode = child(p, 'drill');
        const drills = drillNode ? drillNode.slice(1).filter((v): v is string => typeof v === 'string').map(parseFloat).filter(Number.isFinite) : [];
        board.pads.push({
          ref,
          num: str(p, 1),
          type: str(p, 2),
          at: center,
          w,
          h,
          drill: drills.length ? Math.min(...drills) : 0,
          layers: expandLayers(layerNames(p)),
          net: netOf(p),
          shape,
        });
      }
      for (const c of n) {
        if (!isList(c) || typeof c[0] !== 'string' || !c[0].startsWith('fp_')) continue;
        if (str(child(c, 'layer'), 1) !== 'Edge.Cuts') continue;
        for (const [a, b] of graphicSegs(c, c[0].slice(3))) board.edges.push([toBoard(a), toBoard(b)]);
      }
    } else if (typeof tag === 'string' && tag.startsWith('gr_')) {
      if (str(child(n, 'layer'), 1) === 'Edge.Cuts') board.edges.push(...graphicSegs(n, tag.slice(3)));
    } else if (tag === 'zone') {
      const poly = child(n, 'polygon');
      const pts = poly && child(poly, 'pts');
      const name = str(child(n, 'net_name'), 1);
      if (name) netNames.add(name);
      if (pts) for (const layer of expandLayers(layerNames(n))) board.zones.push({ layer, net: name, pts: children(pts, 'xy').map(xy) });
    }
  }

  board.netCount = netNames.size;
  if (arcsWithoutMid) warnings.push(`${arcsWithoutMid} arcos en formato antiguo (sin punto medio) se trataron como rectas.`);
  if (board.zones.length) warnings.push(`${board.zones.length} zonas de cobre se dibujan pero no entran en el chequeo de separación.`);
  if (!board.edges.length) warnings.push('Sin contorno en Edge.Cuts: las reglas de distancia al borde se omiten.');

  const box: BBox = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (p: Pt, m = 0) => {
    if (p.x - m < box[0]) box[0] = p.x - m;
    if (p.y - m < box[1]) box[1] = p.y - m;
    if (p.x + m > box[2]) box[2] = p.x + m;
    if (p.y + m > box[3]) box[3] = p.y + m;
  };
  if (board.edges.length) board.edges.forEach(([a, b]) => (grow(a), grow(b)));
  else {
    board.tracks.forEach((t) => (grow(t.a, t.width), grow(t.b, t.width)));
    board.vias.forEach((v) => grow(v.at, v.size));
    board.pads.forEach((p) => {
      const b = bboxOf(p.shape);
      grow({ x: b[0], y: b[1] });
      grow({ x: b[2], y: b[3] });
    });
  }
  if (!Number.isFinite(box[0])) throw new Error('La placa está vacía: no hay contorno, pistas, vías ni pads.');
  board.bbox = box;
  return board;
}

export interface BoardSummary {
  file: string;
  kicad_version: string;
  size_mm: [number, number];
  thickness_mm: number;
  copper_layers: string[];
  tracks: number;
  vias: number;
  pads: number;
  footprints: number;
  nets: number;
  zones: number;
  min_track_width_mm: number | null;
  min_via_drill_mm: number | null;
}

export function summarize(b: Board): BoardSummary {
  const min = (xs: number[]) => (xs.length ? xs.reduce((m, v) => (v < m ? v : m), Infinity) : null);
  return {
    file: b.file,
    kicad_version: b.version,
    size_mm: [+(b.bbox[2] - b.bbox[0]).toFixed(3), +(b.bbox[3] - b.bbox[1]).toFixed(3)],
    thickness_mm: b.thickness,
    copper_layers: b.copperLayers,
    tracks: b.tracks.length,
    vias: b.vias.length,
    pads: b.pads.length,
    footprints: b.footprints,
    nets: b.netCount,
    zones: b.zones.length,
    min_track_width_mm: min(b.tracks.map((t) => t.width)),
    min_via_drill_mm: min(b.vias.map((v) => v.drill)),
  };
}
