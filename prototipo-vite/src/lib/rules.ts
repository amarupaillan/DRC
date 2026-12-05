// Capas de reglas. Cada archivo subido es una capa; cada regla conserva su texto
// original y, si se pudo interpretar, un chequeo estructurado que el motor ejecuta.
import { interpretText } from './interpreter';
import { child, children, head, isList, parseSexpr, str, type SNode } from './sexpr';

export const CHECK_TYPES = [
  'track_width',
  'clearance',
  'via_drill',
  'via_diameter',
  'annular_ring',
  'hole_size',
  'hole_to_hole',
  'edge_clearance',
  'layer_count',
] as const;
export type CheckType = (typeof CHECK_TYPES)[number];

export interface Check {
  type: CheckType;
  min?: number;
  max?: number;
  /** Patrón de redes: comodín * y alternativas con |. Ej: "GND|+*V|VCC*" */
  nets?: string;
  layers?: string[];
}

export type Severity = 'error' | 'warning';
/** Cómo se obtuvo el chequeo: declarado en el archivo, heurística local, modelo, o sin interpretar. */
export type Interp = 'declarada' | 'heuristica' | 'modelo' | 'pendiente';

export interface Rule {
  id: string;
  title: string;
  text: string;
  severity: Severity;
  check?: Check;
  interp: Interp;
  note?: string;
}

export interface RuleLayer {
  id: string;
  name: string;
  file: string;
  author: string;
  enabled: boolean;
  rules: Rule[];
}

const CHECK_LABEL: Record<CheckType, string> = {
  track_width: 'ancho de pista',
  clearance: 'separación cobre–cobre',
  via_drill: 'taladro de vía',
  via_diameter: 'diámetro de vía',
  annular_ring: 'anillo anular',
  hole_size: 'diámetro de taladro',
  hole_to_hole: 'separación entre taladros',
  edge_clearance: 'cobre a borde',
  layer_count: 'capas de cobre',
};

export function describeCheck(c: Check): string {
  const unit = c.type === 'layer_count' ? '' : ' mm';
  const f = (v: number) => (c.type === 'layer_count' ? String(v) : v.toFixed(3).replace(/0+$/, '').replace(/\.$/, ''));
  const parts: string[] = [];
  if (c.min != null) parts.push(`≥ ${f(c.min)}${unit}`);
  if (c.max != null) parts.push(`≤ ${f(c.max)}${unit}`);
  let out = `${CHECK_LABEL[c.type]} ${parts.join(' y ')}`;
  if (c.nets) out += ` · redes ${c.nets}`;
  if (c.layers?.length) out += ` · ${c.layers.join(', ')}`;
  return out;
}

/** Valida y limpia un chequeo que viene de un archivo o del modelo. Devuelve el motivo si no sirve. */
export function normalizeCheck(raw: unknown): { check?: Check; error?: string } {
  if (!raw || typeof raw !== 'object') return { error: 'el chequeo no es un objeto' };
  const r = raw as Record<string, unknown>;
  if (!CHECK_TYPES.includes(r.type as CheckType)) return { error: `tipo de chequeo desconocido: ${String(r.type)}` };
  const check: Check = { type: r.type as CheckType };
  for (const k of ['min', 'max'] as const) {
    if (r[k] == null) continue;
    const v = typeof r[k] === 'string' ? parseLength(r[k] as string) : (r[k] as number);
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return { error: `valor ${k} inválido: ${String(r[k])}` };
    check[k] = v;
  }
  if (check.min == null && check.max == null) return { error: 'el chequeo no trae min ni max' };
  if (typeof r.nets === 'string' && r.nets.trim()) check.nets = r.nets.trim();
  if (Array.isArray(r.layers) && r.layers.length) check.layers = r.layers.map(String);
  return { check };
}

/** "0.2mm", "8mil", "0,15" → milímetros. */
export function parseLength(s: string): number {
  const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*(mm|mils?|um|µm|in|")?\s*$/i.exec(s);
  if (!m) return NaN;
  const v = parseFloat(m[1].replace(',', '.'));
  const u = (m[2] ?? 'mm').toLowerCase();
  if (u.startsWith('mil')) return v * 0.0254;
  if (u === 'um' || u === 'µm') return v / 1000;
  if (u === 'in' || u === '"') return v * 25.4;
  return v;
}

let seq = 0;
const uid = (p: string) => `${p}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function fromJson(text: string): { name?: string; author?: string; rules: Rule[] } {
  const data = JSON.parse(text) as unknown;
  const obj = (Array.isArray(data) ? { rules: data } : data) as { name?: string; author?: string; rules?: unknown };
  if (!Array.isArray(obj.rules)) throw new Error('El JSON no trae una lista "rules".');
  const rules = obj.rules.map((raw, i): Rule => {
    const r = (typeof raw === 'string' ? { text: raw } : raw) as Record<string, unknown>;
    const text = String(r.text ?? r.title ?? '');
    const base = { id: uid('r'), title: String(r.title ?? text ?? `Regla ${i + 1}`), text, severity: (r.severity === 'warning' ? 'warning' : 'error') as Severity };
    if (r.check) {
      const { check, error } = normalizeCheck(r.check);
      return check ? { ...base, check, interp: 'declarada' } : { ...base, interp: 'pendiente', note: `Chequeo declarado inválido: ${error}.` };
    }
    return fromText(base.title, text, base.severity);
  });
  return { name: obj.name, author: obj.author, rules };
}

function fromText(title: string, text: string, severity: Severity = 'error'): Rule {
  const check = interpretText(text);
  return check
    ? { id: uid('r'), title, text, severity, check, interp: 'heuristica' }
    : { id: uid('r'), title, text, severity, interp: 'pendiente', note: 'La heurística local no reconoce esta regla. Necesita el modelo.' };
}

const DRU_MAP: Record<string, CheckType> = {
  track_width: 'track_width',
  clearance: 'clearance',
  via_diameter: 'via_diameter',
  hole_size: 'hole_size',
  annular_width: 'annular_ring',
  edge_clearance: 'edge_clearance',
  hole_to_hole: 'hole_to_hole',
};

/** Reglas personalizadas de KiCad (.kicad_dru). */
function fromDru(text: string): Rule[] {
  const clean = text
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith('#'))
    .join('\n');
  const out: Rule[] = [];
  for (const node of parseSexpr(clean)) {
    if (head(node) !== 'rule' || !isList(node)) continue;
    const name = str(node, 1);
    const cond = str(child(node, 'condition'), 1);
    const severity: Severity = str(child(node, 'severity'), 1) === 'warning' ? 'warning' : 'error';
    const layer = str(child(node, 'layer'), 1);
    for (const c of children(node, 'constraint')) {
      const kind = str(c, 1);
      const text = `${name}: ${kind}${cond ? ` si ${cond}` : ''}`;
      const base = { id: uid('r'), title: name, text, severity };
      const type = DRU_MAP[kind];
      if (!type) {
        out.push({ ...base, interp: 'pendiente', note: `La restricción "${kind}" de KiCad aún no tiene chequeo en el motor.` });
        continue;
      }
      const raw: Record<string, unknown> = { type };
      for (const k of ['min', 'max'] as const) {
        const v = child(c as SNode[], k);
        if (v) raw[k] = str(v, 1);
      }
      if (layer.endsWith('.Cu')) raw.layers = [layer];
      if (cond) {
        const m = /^A\.NetName\s*==\s*'([^']+)'$/.exec(cond.trim());
        if (!m) {
          out.push({ ...base, interp: 'pendiente', note: `La condición no se puede evaluar localmente: ${cond}` });
          continue;
        }
        raw.nets = m[1];
      }
      const { check, error } = normalizeCheck(raw);
      out.push(check ? { ...base, check, interp: 'declarada' } : { ...base, interp: 'pendiente', note: `Restricción inválida: ${error}.` });
    }
  }
  if (!out.length) throw new Error('El archivo .kicad_dru no contiene bloques (rule …).');
  return out;
}

/** Texto libre: una regla por línea. Los encabezados (#) y líneas vacías se ignoran. */
function fromPlainText(text: string): Rule[] {
  const out: Rule[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
    if (!t || t.startsWith('#') || t.startsWith('//')) continue;
    out.push(fromText(t, t));
  }
  if (!out.length) throw new Error('El archivo no contiene ninguna línea de regla.');
  return out;
}

export function loadRuleLayer(text: string, file: string): RuleLayer {
  const ext = file.toLowerCase().split('.').pop() ?? '';
  const base = file.replace(/\.[^.]+$/, '');
  let name = base;
  let author = '';
  let rules: Rule[];
  if (ext === 'json') {
    const r = fromJson(text);
    rules = r.rules;
    name = r.name ?? base;
    author = r.author ?? '';
  } else if (ext === 'kicad_dru') rules = fromDru(text);
  else rules = fromPlainText(text);
  return { id: uid('L'), name, file, author, enabled: true, rules };
}
