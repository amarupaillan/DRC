// Intérpretes de reglas en lenguaje natural → chequeo estructurado.
//  · interpretText: heurística local por palabras clave. Cubre reglas simples con un número.
//  · interpretRemote / solveRemote: contrato HTTP para el modelo entrenado (ver README).
import type { BoardSummary } from './kicad';
import type { Check } from './rules';

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// El número no puede ir pegado a letras: así "In2.Cu", "+3V3" o "VCC_1V8" no se leen como valor.
const UNIT = /(?<![\w.+])(\d+(?:[.,]\d+)?)\s*(mm|mils?|um|µm|in)?(?![\w])/i;

function firstLength(text: string): number | null {
  const m = UNIT.exec(text);
  if (!m) return null;
  const v = parseFloat(m[1].replace(',', '.'));
  const u = (m[2] ?? 'mm').toLowerCase();
  if (u.startsWith('mil')) return v * 0.0254;
  if (u === 'um' || u === 'µm') return v / 1000;
  if (u === 'in') return v * 25.4;
  return v;
}

export function interpretText(text: string): Check | undefined {
  const t = plain(text);
  const has = (re: RegExp) => re.test(t);
  const isMax = has(/\b(max|maximo|maxima|como mucho|no mas de|no superar|a lo sumo)\b/);
  const spacing = has(/\b(separacion|clearance|aislamiento|espaciado|espacio|distancia|holgura|spacing)\b/);

  let check: Check | undefined;
  if (has(/\bcapas\b|\blayers\b/) && !spacing) {
    const m = /(\d+)\s*(?:capas|layers)/.exec(t) ?? /(?:capas|layers)\D{0,20}(\d+)/.exec(t);
    if (!m) return undefined;
    const n = parseInt(m[1], 10);
    if (isMax) check = { type: 'layer_count', max: n };
    else if (has(/\b(min|minimo|al menos|como minimo)\b/)) check = { type: 'layer_count', min: n };
    else check = { type: 'layer_count', min: n, max: n };
    return check;
  }

  const v = firstLength(text);
  if (v == null) return undefined;
  const bound = isMax ? { max: v } : { min: v };

  if (has(/entre (taladros|agujeros|perforaciones)|hole.to.hole/)) check = { type: 'hole_to_hole', ...bound };
  else if (spacing && has(/\b(borde|edge|contorno|canto)\b/)) check = { type: 'edge_clearance', ...bound };
  else if (has(/\b(anillo|annular)\b/)) check = { type: 'annular_ring', ...bound };
  else if (has(/\b(taladro|drill|perforacion|agujero|broca)\b/) && has(/\bvias?\b/)) check = { type: 'via_drill', ...bound };
  else if (has(/\bdiametro\b|\bdiameter\b/) && has(/\bvias?\b/)) check = { type: 'via_diameter', ...bound };
  else if (has(/\b(taladro|drill|perforacion|agujero|hole|broca)s?\b/)) check = { type: 'hole_size', ...bound };
  else if (has(/\b(ancho|anchura|width|grosor)\b/) && has(/\b(pista|pistas|track|tracks|traza|trazas|trace|traces)\b/)) check = { type: 'track_width', ...bound };
  else if (spacing) check = { type: 'clearance', ...bound };
  if (!check) return undefined;

  // Nombres de red: en mayúsculas, como en el esquemático (GND, +3V3, VCC_*).
  const NET = '[A-Z0-9_+\\-/.*]{2,}';
  const nets = new RegExp(`\\b(?:[Rr]ed(?:es)?|[Nn]ets?)\\s+(${NET}(?:\\s*(?:,|\\||\\by\\b|\\bo\\b)\\s*${NET})*)`).exec(text);
  if (nets) check.nets = nets[1].split(/\s*(?:,|\||\by\b|\bo\b)\s*/).filter(Boolean).join('|');
  const layers = text.match(/\b(?:In\d+|[FB])\.Cu\b/g);
  if (layers) check.layers = [...new Set(layers)];
  return check;
}

async function post<T>(endpoint: string, path: string, body: unknown): Promise<T> {
  const url = endpoint.replace(/\/+$/, '') + path;
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  } catch (e) {
    throw new Error(`No se pudo conectar con ${url} (${e instanceof Error ? e.message : 'error de red'}).`);
  }
  if (!res.ok) throw new Error(`${url} respondió ${res.status}.`);
  return (await res.json()) as T;
}

/** POST {endpoint}/interpret  →  { check: Check | null, note?: string } */
export function interpretRemote(endpoint: string, text: string, board: BoardSummary | null) {
  return post<{ check: unknown; note?: string }>(endpoint, '/interpret', { text, board });
}

/** POST {endpoint}/solve  →  { solution: string } */
export function solveRemote(endpoint: string, payload: unknown) {
  return post<{ solution: string }>(endpoint, '/solve', payload);
}
