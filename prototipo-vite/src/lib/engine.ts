// Motor determinista: una regla = un paso. El modelo interpreta y explica; medir es trabajo de este archivo.
import { bboxOf, EPS, nearPairs, shapeDist, type BBox, type Pt, type Shape } from './geom';
import type { Board } from './kicad';
import type { Check, Rule, Severity } from './rules';

export interface Finding {
  id: string;
  ruleId: string;
  severity: Severity;
  message: string;
  at: Pt;
  layer: string;
  net: string;
  measured: number;
  required: number;
  /** 'min' = lo medido quedó por debajo; 'max' = por encima. */
  bound: 'min' | 'max';
  subject: string;
}

export type StepStatus = 'pasa' | 'falla' | 'omitida' | 'sin_interprete';

export interface StepResult {
  ruleId: string;
  status: StepStatus;
  checked: number;
  unit: string;
  findings: Finding[];
  /** Total real de hallazgos; `findings` se corta en MAX_FINDINGS. */
  total: number;
  ms: number;
  detail: string;
}

export const MAX_FINDINGS = 400;

interface CuItem {
  label: string;
  net: string;
  layers: string[];
  shape: Shape;
  bb: BBox;
  ref: string;
}
interface Hole {
  at: Pt;
  r: number;
  bb: BBox;
  label: string;
  net: string;
}

const cache = new WeakMap<Board, { items: CuItem[]; holes: Hole[] }>();

function prepared(board: Board) {
  let c = cache.get(board);
  if (c) return c;
  const items: CuItem[] = [];
  const holes: Hole[] = [];
  const hole = (at: Pt, d: number, label: string, net: string) => holes.push({ at, r: d / 2, bb: [at.x - d / 2, at.y - d / 2, at.x + d / 2, at.y + d / 2], label, net });
  for (const t of board.tracks) {
    const shape = { pts: [t.a, t.b], r: t.width / 2 };
    items.push({ label: `pista ${fmt(t.width)}`, net: t.net, layers: [t.layer], shape, bb: bboxOf(shape), ref: '' });
  }
  for (const v of board.vias) {
    const shape = { pts: [v.at], r: v.size / 2 };
    items.push({ label: 'vía', net: v.net, layers: v.layers, shape, bb: bboxOf(shape), ref: '' });
    if (v.drill > 0) hole(v.at, v.drill, 'vía', v.net);
  }
  for (const p of board.pads) {
    const label = `pad ${p.ref || '?'}.${p.num}`;
    if (p.layers.length) items.push({ label, net: p.net, layers: p.layers, shape: p.shape, bb: bboxOf(p.shape), ref: p.ref });
    if (p.drill > 0) hole(p.at, p.drill, label, p.net);
  }
  c = { items, holes };
  cache.set(board, c);
  return c;
}

export const fmt = (v: number) => `${v.toFixed(3)} mm`;

function netMatcher(pattern?: string): (net: string) => boolean {
  if (!pattern) return () => true;
  const alts = pattern.split('|').map((p) => p.trim().replace(/\.+$/, '')).filter(Boolean);
  const re = new RegExp(`^/?(?:${alts.map((a) => a.replace(/[.+?^${}()[\]\\/]/g, '\\$&').replace(/\*/g, '.*')).join('|')})$`, 'i');
  return (net) => re.test(net);
}

const center = (s: Shape): Pt => (s.pts.length === 1 ? s.pts[0] : { x: (s.pts[0].x + s.pts[s.pts.length > 2 ? 2 : 1].x) / 2, y: (s.pts[0].y + s.pts[s.pts.length > 2 ? 2 : 1].y) / 2 });

export function runRule(board: Board, rule: Rule): StepResult {
  const t0 = performance.now();
  const base = { ruleId: rule.id, findings: [] as Finding[], total: 0, checked: 0, unit: '', ms: 0, detail: '' };
  if (!rule.check) return { ...base, status: 'sin_interprete', detail: rule.note ?? 'Regla sin chequeo estructurado.' };

  const c: Check = rule.check;
  const inNet = netMatcher(c.nets);
  const inLayer = (l: string) => !c.layers?.length || c.layers.includes(l);
  const findings: Finding[] = [];
  let total = 0;
  let checked = 0;
  let unit = '';
  let skipped = '';

  const report = (f: Omit<Finding, 'id' | 'ruleId' | 'severity' | 'message'> & { what: string }) => {
    total++;
    if (findings.length >= MAX_FINDINGS) return;
    const { what, ...rest } = f;
    const isCount = c.type === 'layer_count';
    const show = (v: number) => (isCount ? String(v) : fmt(v));
    findings.push({
      ...rest,
      id: `${rule.id}:${findings.length}`,
      ruleId: rule.id,
      severity: rule.severity,
      message: `${what}: ${show(f.measured)}, ${f.bound === 'min' ? 'mínimo' : 'máximo'} ${show(f.required)}`,
    });
  };
  /** Compara un valor contra min/max de la regla. */
  const bounds = (value: number, f: { what: string; at: Pt; layer: string; net: string; subject: string }) => {
    if (c.min != null && value < c.min - EPS) report({ ...f, measured: value, required: c.min, bound: 'min' });
    else if (c.max != null && value > c.max + EPS) report({ ...f, measured: value, required: c.max, bound: 'max' });
  };
  const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  switch (c.type) {
    case 'track_width': {
      unit = 'pistas';
      for (const t of board.tracks) {
        if (!inNet(t.net) || !inLayer(t.layer)) continue;
        checked++;
        bounds(t.width, { what: 'Ancho de pista', at: mid(t.a, t.b), layer: t.layer, net: t.net, subject: 'pista' });
      }
      break;
    }
    case 'via_drill':
    case 'via_diameter': {
      unit = 'vías';
      for (const v of board.vias) {
        if (!inNet(v.net)) continue;
        checked++;
        const drill = c.type === 'via_drill';
        bounds(drill ? v.drill : v.size, { what: drill ? 'Taladro de vía' : 'Diámetro de vía', at: v.at, layer: v.layers[0] ?? '', net: v.net, subject: 'vía' });
      }
      break;
    }
    case 'annular_ring': {
      unit = 'vías y pads pasantes';
      for (const v of board.vias) {
        if (!inNet(v.net)) continue;
        checked++;
        bounds((v.size - v.drill) / 2, { what: 'Anillo de vía', at: v.at, layer: v.layers[0] ?? '', net: v.net, subject: 'vía' });
      }
      for (const p of board.pads) {
        if (p.type !== 'thru_hole' || p.drill <= 0 || !inNet(p.net)) continue;
        checked++;
        bounds((Math.min(p.w, p.h) - p.drill) / 2, { what: `Anillo de pad ${p.ref}.${p.num}`, at: p.at, layer: p.layers[0] ?? '', net: p.net, subject: `pad ${p.ref}.${p.num}` });
      }
      break;
    }
    case 'hole_size': {
      unit = 'taladros';
      for (const h of prepared(board).holes) {
        if (!inNet(h.net)) continue;
        checked++;
        bounds(h.r * 2, { what: `Taladro de ${h.label}`, at: h.at, layer: '', net: h.net, subject: h.label });
      }
      break;
    }
    case 'hole_to_hole': {
      unit = 'taladros';
      const holes = prepared(board).holes;
      checked = holes.length;
      const min = c.min ?? 0;
      nearPairs(holes, min, (a, b) => {
        const d = Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) - a.r - b.r;
        if (d < min - EPS && d > -Math.min(a.r, b.r)) report({ what: `Taladros de ${a.label} y ${b.label}`, at: mid(a.at, b.at), layer: '', net: a.net, measured: Math.max(0, d), required: min, bound: 'min', subject: `${a.label} / ${b.label}` });
      });
      break;
    }
    case 'layer_count': {
      unit = 'capas';
      checked = board.copperLayers.length;
      const at = { x: (board.bbox[0] + board.bbox[2]) / 2, y: (board.bbox[1] + board.bbox[3]) / 2 };
      bounds(board.copperLayers.length, { what: 'Capas de cobre', at, layer: '', net: '', subject: 'apilado' });
      break;
    }
    case 'edge_clearance': {
      unit = 'elementos de cobre';
      if (!board.edges.length) {
        skipped = 'La placa no tiene contorno en Edge.Cuts.';
        break;
      }
      const min = c.min ?? 0;
      const edges = board.edges.map(([a, b]) => ({ shape: { pts: [a, b], r: 0 }, bb: [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)] as BBox }));
      for (const it of prepared(board).items) {
        if (!inNet(it.net) || !it.layers.some(inLayer)) continue;
        checked++;
        let best = Infinity;
        let at = it.shape.pts[0];
        for (const e of edges) {
          if (e.bb[0] - it.bb[2] > min || it.bb[0] - e.bb[2] > min || e.bb[1] - it.bb[3] > min || it.bb[1] - e.bb[3] > min) continue;
          const r = shapeDist(it.shape, e.shape);
          if (r.d < best) {
            best = r.d;
            at = r.at;
          }
        }
        if (best < min - EPS) report({ what: `${cap(it.label)} al borde`, at, layer: it.layers[0], net: it.net, measured: best, required: min, bound: 'min', subject: it.label });
      }
      break;
    }
    case 'clearance': {
      unit = 'elementos de cobre';
      const min = c.min ?? 0;
      const all = prepared(board).items;
      const seen = new Set<CuItem>();
      for (const layer of board.copperLayers) {
        if (!inLayer(layer)) continue;
        const items = all.filter((it) => it.layers.includes(layer));
        items.forEach((it) => seen.add(it));
        nearPairs(items, min, (a, b) => {
          if (a.net && a.net === b.net) return;
          if (a.ref && a.ref === b.ref && !a.net && !b.net) return;
          if (c.nets && !inNet(a.net) && !inNet(b.net)) return;
          const r = shapeDist(a.shape, b.shape);
          if (r.d < min - EPS) report({ what: `${cap(a.label)} y ${b.label} (${a.net || 'sin red'} / ${b.net || 'sin red'})`, at: r.d === 0 ? mid(center(a.shape), center(b.shape)) : r.at, layer, net: a.net || b.net, measured: r.d, required: min, bound: 'min', subject: `${a.label} / ${b.label}` });
        });
      }
      checked = seen.size;
      break;
    }
  }

  const ms = performance.now() - t0;
  if (skipped) return { ...base, status: 'omitida', ms, detail: skipped };
  const status: StepStatus = total ? 'falla' : checked ? 'pasa' : 'omitida';
  const detail = !checked ? 'Ningún elemento de la placa entra en el alcance de esta regla.' : total > findings.length ? `Se guardan los primeros ${findings.length} de ${total} hallazgos.` : '';
  return { ruleId: rule.id, status, checked, unit, findings, total, ms, detail };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
