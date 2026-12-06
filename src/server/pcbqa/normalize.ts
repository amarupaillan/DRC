/**
 * Adaptador del reporte JSON de `kicad-cli pcb drc` (RU-10). El resto del sistema no lee el formato crudo.
 * Formato verificado contra la salida real de KiCad 10.0.8 (pcbqa/examples/kicad-10.0.8-sonda/).
 */
import type { PcbQaFinding, PcbQaRun } from '@/contracts/pcbqa';
import { PCBQA_DRC_NOT_CHECKED } from '@/contracts/pcbqa';
import { pcbQaFindingFingerprint } from './fingerprint';

/** Secciones del reporte de DRC que traen entradas. `erc` es del reporte de ERC, fuera de esta ronda. */
export const DRC_SECTIONS = ['violations', 'unconnected_items', 'schematic_parity'] as const;
type DrcSection = (typeof DRC_SECTIONS)[number];

export type ParsedReport =
  | { ok: true; report: Record<string, unknown>; entries: number }
  | { ok: false; reason: string };

/** Lee el reporte y cuenta entradas. Un reporte sin las secciones esperadas no se da por válido. */
export function parseDrcReport(bytes: Uint8Array): ParsedReport {
  let report: unknown;
  try {
    report = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (e) {
    return { ok: false, reason: `El reporte no es JSON válido: ${(e as Error).message}` };
  }
  if (!report || typeof report !== 'object' || Array.isArray(report)) return { ok: false, reason: 'El reporte no es un objeto JSON.' };
  const r = report as Record<string, unknown>;
  let entries = 0;
  for (const s of DRC_SECTIONS) {
    const v = r[s];
    if (v === undefined) continue;
    if (!Array.isArray(v)) return { ok: false, reason: `La sección «${s}» del reporte no es una lista.` };
    entries += v.length;
  }
  if (!Array.isArray(r.violations)) return { ok: false, reason: 'El reporte no trae la sección «violations».' };
  return { ok: true, report: r, entries };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function position(v: unknown): PcbQaFinding['location'] {
  if (!isObj(v) || typeof v.x !== 'number' || typeof v.y !== 'number') return null;
  return { x: v.x, y: v.y, units: 'mm' };
}

/** Nombres entre corchetes en las descripciones de los items (redes: `Pista [SIG_A] …`). Solo lo que el reporte trae. */
function references(items: { description: string }[]): string[] {
  const out: string[] = [];
  for (const it of items) for (const m of it.description.matchAll(/\[([^\]]+)\]/g)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

/** Severidad normalizada. El vector solo pide errores y advertencias; lo excluido conserva su severidad (verificado en 10.0.8). */
function normalizeSeverity(s: unknown): PcbQaFinding['severity'] | null {
  return s === 'error' || s === 'warning' ? s : null;
}

export class ReportShapeError extends Error {}

/** Una entrada del reporte → `PcbQaFinding`. La evidencia guarda el fragmento original intacto. */
export function normalizeEntry(section: DrcSection, index: number, raw: unknown, reportName: string): PcbQaFinding {
  if (!isObj(raw)) throw new ReportShapeError(`/${section}/${index} no es un objeto.`);
  const ruleCode = typeof raw.type === 'string' ? raw.type : null;
  if (!ruleCode) throw new ReportShapeError(`/${section}/${index} no trae «type».`);
  const severity = normalizeSeverity(raw.severity);
  if (!severity) throw new ReportShapeError(`/${section}/${index} trae una severidad desconocida: ${JSON.stringify(raw.severity)}.`);
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = rawItems.map((it) => {
    const o = isObj(it) ? it : {};
    return {
      description: typeof o.description === 'string' ? o.description : '',
      uuid: typeof o.uuid === 'string' && o.uuid ? o.uuid : null,
      position: position(o.pos),
    };
  });
  return {
    findingId: `${section}/${index}`,
    fingerprint: pcbQaFindingFingerprint(ruleCode, items),
    section,
    ruleCode,
    severity,
    engineSeverity: String(raw.severity),
    message: typeof raw.description === 'string' ? raw.description : '',
    items,
    location: items.find((i) => i.position)?.position ?? null,
    references: references(items),
    excluded: raw.excluded === true,
    evidence: { reportName, jsonPointer: `/${section}/${index}`, raw },
    proposal: null,
    verification: { status: 'pending', verifiedByRunId: null },
  };
}

export function normalizeFindings(report: Record<string, unknown>, reportName: string): PcbQaFinding[] {
  const out: PcbQaFinding[] = [];
  for (const s of DRC_SECTIONS) {
    const list = report[s];
    if (Array.isArray(list)) list.forEach((raw, i) => out.push(normalizeEntry(s, i, raw, reportName)));
  }
  return out;
}

/** Cobertura declarada (RU-14, RU-15): se copia del reporte; `notChecked` va siempre. */
export function coverageFrom(report: Record<string, unknown> | null, findings: PcbQaFinding[]): PcbQaRun['coverage'] {
  const ignored = report && Array.isArray(report.ignored_checks) ? report.ignored_checks : [];
  const sev = report && Array.isArray(report.included_severities) ? report.included_severities : [];
  return {
    ruleCodesReported: [...new Set(findings.map((f) => f.ruleCode))],
    ignoredChecks: ignored.filter(isObj).map((c) => ({ key: String(c.key ?? ''), description: String(c.description ?? '') })),
    includedSeverities: sev.map(String),
    notChecked: [...PCBQA_DRC_NOT_CHECKED],
  };
}
