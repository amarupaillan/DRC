// Geometría en milímetros. Toda forma de cobre se reduce a un "trazo inflado":
// 1 punto + radio = círculo (vía, pad redondo) · 2 puntos + radio = cápsula (pista, pad oval)
// 3+ puntos = polígono cerrado (pad rectangular), radio 0.

export interface Pt {
  x: number;
  y: number;
}
export interface Shape {
  pts: Pt[];
  r: number;
}
export type BBox = [number, number, number, number];

export const EPS = 1e-6;

// KiCad: eje Y hacia abajo, ángulo positivo = antihorario en pantalla.
export function rot(p: Pt, deg: number): Pt {
  if (!deg) return p;
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x * c + p.y * s, y: -p.x * s + p.y * c };
}

export function bboxOf(s: Shape): BBox {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of s.pts) {
    if (p.x < a) a = p.x;
    if (p.y < b) b = p.y;
    if (p.x > c) c = p.x;
    if (p.y > d) d = p.y;
  }
  return [a - s.r, b - s.r, c + s.r, d + s.r];
}

function pointSeg(p: Pt, a: Pt, b: Pt): { d: number; q: Pt } {
  const vx = b.x - a.x, vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const q = { x: a.x + t * vx, y: a.y + t * vy };
  return { d: Math.hypot(p.x - q.x, p.y - q.y), q };
}

const orient = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function segsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

/** Distancia entre dos segmentos y el punto medio del tramo más corto que los une. */
export function segSeg(a: Pt, b: Pt, c: Pt, d: Pt): { d: number; at: Pt } {
  if (segsCross(a, b, c, d)) return { d: 0, at: { x: (a.x + b.x + c.x + d.x) / 4, y: (a.y + b.y + c.y + d.y) / 4 } };
  let best = Infinity;
  let at = a;
  const tryIt = (p: Pt, s: Pt, e: Pt) => {
    const r = pointSeg(p, s, e);
    if (r.d < best) {
      best = r.d;
      at = { x: (p.x + r.q.x) / 2, y: (p.y + r.q.y) / 2 };
    }
  };
  tryIt(a, c, d);
  tryIt(b, c, d);
  tryIt(c, a, b);
  tryIt(d, a, b);
  return { d: best, at };
}

export function pointInPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function edgeCount(s: Shape): number {
  return s.pts.length >= 3 ? s.pts.length : 1;
}
function edge(s: Shape, i: number): [Pt, Pt] {
  const n = s.pts.length;
  if (n === 1) return [s.pts[0], s.pts[0]];
  return [s.pts[i], s.pts[(i + 1) % n]];
}

/** Separación entre los bordes de dos formas (0 si se tocan o solapan). */
export function shapeDist(a: Shape, b: Shape): { d: number; at: Pt } {
  let best = Infinity;
  let at = a.pts[0];
  const na = edgeCount(a), nb = edgeCount(b);
  for (let i = 0; i < na; i++) {
    const [p1, p2] = edge(a, i);
    for (let j = 0; j < nb; j++) {
      const [p3, p4] = edge(b, j);
      const r = segSeg(p1, p2, p3, p4);
      if (r.d < best) {
        best = r.d;
        at = r.at;
      }
    }
  }
  if (a.pts.length >= 3 && pointInPoly(b.pts[0], a.pts)) return { d: 0, at: b.pts[0] };
  if (b.pts.length >= 3 && pointInPoly(a.pts[0], b.pts)) return { d: 0, at: a.pts[0] };
  return { d: Math.max(0, best - a.r - b.r), at };
}

/** Arco definido por inicio, punto medio y fin → polilínea. */
export function arcPts(s: Pt, m: Pt, e: Pt): Pt[] {
  const d = 2 * (s.x * (m.y - e.y) + m.x * (e.y - s.y) + e.x * (s.y - m.y));
  if (Math.abs(d) < 1e-9) return [s, e];
  const ss = s.x * s.x + s.y * s.y, mm = m.x * m.x + m.y * m.y, ee = e.x * e.x + e.y * e.y;
  const cx = (ss * (m.y - e.y) + mm * (e.y - s.y) + ee * (s.y - m.y)) / d;
  const cy = (ss * (e.x - m.x) + mm * (s.x - e.x) + ee * (m.x - s.x)) / d;
  const r = Math.hypot(s.x - cx, s.y - cy);
  const TAU = Math.PI * 2;
  const norm = (a: number) => ((a % TAU) + TAU) % TAU;
  const a0 = Math.atan2(s.y - cy, s.x - cx);
  const total = norm(Math.atan2(e.y - cy, e.x - cx) - a0);
  const mid = norm(Math.atan2(m.y - cy, m.x - cx) - a0);
  const sweep = mid <= total ? total : total - TAU;
  const steps = Math.max(4, Math.ceil(Math.abs(sweep) / (Math.PI / 16)));
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (sweep * i) / steps;
    out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return out;
}

/**
 * Recorre los pares de elementos cuyas cajas quedan a menos de `reach`.
 * Rejilla espacial: cada par se visita una sola vez (en la celda que contiene
 * la esquina mínima del solape de sus cajas infladas).
 */
export function nearPairs<T extends { bb: BBox }>(items: T[], reach: number, cb: (a: T, b: T) => void): void {
  const cell = Math.max(reach * 2, 1);
  const h = reach / 2 + EPS;
  const grid = new Map<number, number[]>();
  const key = (cx: number, cy: number) => (cx + 0x8000) * 0x10000 + (cy + 0x8000);
  const lo = (v: number) => Math.floor((v - h) / cell);
  const hi = (v: number) => Math.floor((v + h) / cell);
  items.forEach((it, idx) => {
    for (let cx = lo(it.bb[0]); cx <= hi(it.bb[2]); cx++) {
      for (let cy = lo(it.bb[1]); cy <= hi(it.bb[3]); cy++) {
        const k = key(cx, cy);
        const bucket = grid.get(k);
        if (bucket) bucket.push(idx);
        else grid.set(k, [idx]);
      }
    }
  });
  for (const [k, bucket] of grid) {
    if (bucket.length < 2) continue;
    for (let i = 0; i < bucket.length; i++) {
      const a = items[bucket[i]];
      for (let j = i + 1; j < bucket.length; j++) {
        const b = items[bucket[j]];
        const ox = Math.max(a.bb[0], b.bb[0]) - h;
        const oy = Math.max(a.bb[1], b.bb[1]) - h;
        if (Math.min(a.bb[2], b.bb[2]) + h < ox || Math.min(a.bb[3], b.bb[3]) + h < oy) continue;
        if (key(Math.floor(ox / cell), Math.floor(oy / cell)) !== k) continue;
        cb(a, b);
      }
    }
  }
}
