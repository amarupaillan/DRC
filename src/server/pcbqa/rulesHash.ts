import { canonicalJson, sha256 } from './hash';

export const RULES_RECIPE = 'pcbqa.rules.v1' as const;

export class InputInvalidError extends Error {}

/**
 * Bloque `(setup …)` de primer nivel del `.kicad_pcb`, texto literal, sin su hijo `(pcbplotparams …)`.
 * Recorre los paréntesis respetando cadenas entre comillas. `null` si la placa no trae `setup`.
 */
export function extractBoardSetup(board: string): string | null {
  const start = findTopLevelChild(board, 'setup');
  if (start === null) return null;
  const end = matchParen(board, start);
  if (end === null) return null;
  const setup = board.slice(start, end + 1);
  const plot = findChild(setup, 'pcbplotparams', 1);
  if (plot === null) return setup;
  const plotEnd = matchParen(setup, plot);
  if (plotEnd === null) return setup;
  // Se quita el bloque y el espacio en blanco que lo precede, para que exportar Gerbers no cambie la huella.
  let cut = plot;
  while (cut > 0 && /\s/.test(setup[cut - 1])) cut--;
  return setup.slice(0, cut) + setup.slice(plotEnd + 1);
}

/** Índice del `(` de un hijo directo de la raíz `(kicad_pcb …)`. */
function findTopLevelChild(text: string, name: string): number | null {
  return findChild(text, name, 1);
}

/** Busca `(name` a la profundidad indicada (1 = hijo directo del primer paréntesis). */
function findChild(text: string, name: string, depth: number): number | null {
  let d = 0;
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '(') {
      if (d === depth && text.startsWith(name, i + 1) && /[\s)]/.test(text[i + 1 + name.length] ?? '')) return i;
      d++;
    } else if (c === ')') d--;
  }
  return null;
}

function matchParen(text: string, open: number): number | null {
  let d = 0;
  let inStr = false;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '(') d++;
    else if (c === ')' && --d === 0) return i;
  }
  return null;
}

export interface RulesSources {
  board: string;
  /** Texto del `.kicad_pro`, si se adjuntó. */
  project: string | null;
  /** Bytes del `.kicad_dru`, si se adjuntó. */
  customRules: Uint8Array | null;
}

/**
 * `rulesHash` según la receta `pcbqa.rules.v1`. `null` si no se adjuntó `.kicad_pro` ni `.kicad_dru`.
 * Lanza `InputInvalidError` si el `.kicad_pro` no es JSON válido.
 */
export function computeRulesHash(src: RulesSources): string | null {
  if (src.project === null && src.customRules === null) return null;
  let designSettings: unknown = null;
  let netSettings: unknown = null;
  if (src.project !== null) {
    let pro: unknown;
    try {
      pro = JSON.parse(src.project);
    } catch (e) {
      throw new InputInvalidError(`El .kicad_pro no es JSON válido: ${(e as Error).message}`);
    }
    if (!pro || typeof pro !== 'object' || Array.isArray(pro)) throw new InputInvalidError('El .kicad_pro no es un objeto JSON.');
    const p = pro as Record<string, unknown>;
    const board = p.board as Record<string, unknown> | undefined;
    const ds = board && typeof board === 'object' ? board.design_settings : undefined;
    if (ds && typeof ds === 'object' && !Array.isArray(ds)) {
      const rest = { ...(ds as Record<string, unknown>) };
      delete rest.drc_exclusions;
      designSettings = rest;
    } else if (ds !== undefined) designSettings = ds;
    netSettings = p.net_settings ?? null;
  }
  return sha256(canonicalJson({
    recipe: RULES_RECIPE,
    designSettings,
    netSettings,
    customRules: src.customRules ? sha256(src.customRules) : null,
    boardSetup: extractBoardSetup(src.board),
  }));
}
