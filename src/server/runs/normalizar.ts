/**
 * `drc.json` de kicad-cli → hallazgos y cobertura de `pcbqa.v1`.
 * Lo que enseña la sonda real (pcbqa/examples/kicad-10.0.8-sonda/README.md):
 * - Las descripciones vienen en el idioma del sistema: la huella no depende del texto.
 * - El `uuid` del objeto se conserva entre revisiones: la huella se arma con `type` + `uuid`.
 * - El reporte declara lo que no revisó (`ignored_checks`, `included_severities`).
 */
import { createHash } from 'node:crypto';
import { PCBQA_DRC_NOT_CHECKED, type PcbQaFinding, type PcbQaRun } from '@/contracts/pcbqa';

type Seccion = 'violations' | 'unconnected_items' | 'schematic_parity';
const SECCIONES: Seccion[] = ['violations', 'unconnected_items', 'schematic_parity'];

interface ItemCrudo { description?: unknown; uuid?: unknown; pos?: { x?: unknown; y?: unknown } }
interface EntradaCruda { type?: unknown; severity?: unknown; description?: unknown; items?: unknown; excluded?: unknown }

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Error del reporte: el archivo existe pero no tiene la forma de un DRC de KiCad. */
export class ReporteInvalido extends Error {}

export interface Normalizado {
  findings: PcbQaFinding[];
  coverage: PcbQaRun['coverage'];
}

export function normalizarDrc(reporte: unknown, reportName = 'drc.json', exitCode?: 0 | 5): Normalizado {
  if (!reporte || typeof reporte !== 'object' || !Array.isArray((reporte as Record<string, unknown>).violations)) {
    throw new ReporteInvalido('El reporte no trae la lista `violations` de un DRC de KiCad.');
  }
  const r = reporte as Record<string, unknown>;
  const findings: PcbQaFinding[] = [];
  for (const seccion of SECCIONES) {
    const lista = Array.isArray(r[seccion]) ? (r[seccion] as EntradaCruda[]) : [];
    lista.forEach((e, i) => {
      const items = (Array.isArray(e.items) ? (e.items as ItemCrudo[]) : []).map((it) => {
        const x = numero(it.pos?.x), y = numero(it.pos?.y);
        return {
          description: texto(it.description),
          uuid: texto(it.uuid) || null,
          position: x !== null && y !== null ? { x, y, units: 'mm' as const } : null,
        };
      });
      const ruleCode = texto(e.type) || seccion;
      const engineSeverity = texto(e.severity) || 'desconocida';
      // Con --severity-exclusions, KiCad marca lo excluido con severidad «exclusion» o con `excluded`.
      const excluded = e.excluded === true || engineSeverity === 'exclusion';
      const severity = engineSeverity === 'error' ? 'error' : 'warning';
      const uuids = items.map((it) => it.uuid).filter(Boolean).sort().join(',');
      const posiciones = items.map((it) => it.position ? `${it.position.x.toFixed(3)},${it.position.y.toFixed(3)}` : '-').join(';');
      const jsonPointer = `/${seccion}/${i}`;
      findings.push({
        findingId: `${seccion}/${i}`,
        fingerprint: sha(`${seccion}|${ruleCode}|${uuids || posiciones}`).slice(0, 24),
        section: seccion,
        ruleCode,
        severity,
        engineSeverity,
        message: texto(e.description),
        items,
        location: items.find((it) => it.position)?.position ?? null,
        references: [],
        excluded,
        evidence: { reportName, jsonPointer, raw: e },
        proposal: null,
        verification: { status: 'pending', verifiedByRunId: null },
      });
    });
  }
  if (exitCode !== undefined && (exitCode === 0) !== (findings.length === 0)) {
    throw new ReporteInvalido(`El código ${exitCode} de KiCad contradice las ${findings.length} entradas del reporte.`);
  }
  const ignorados = Array.isArray(r.ignored_checks) ? (r.ignored_checks as Record<string, unknown>[]) : [];
  return {
    findings,
    coverage: {
      ruleCodesReported: [...new Set(findings.map((f) => f.ruleCode))],
      ignoredChecks: ignorados.map((c) => ({ key: texto(c.key), description: texto(c.description) })).filter((c) => c.key),
      includedSeverities: Array.isArray(r.included_severities) ? (r.included_severities as unknown[]).map(texto).filter(Boolean) : [],
      notChecked: [...PCBQA_DRC_NOT_CHECKED],
    },
  };
}
