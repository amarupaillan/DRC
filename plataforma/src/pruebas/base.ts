import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Alcance, Citado, Corrida, Fuente, Hallazgo, ItemHallazgo, Metrica, Nivel, Severidad, TipoPrueba } from "../modelo/tipos.ts";
import { CONTRATO_VERSION } from "../modelo/tipos.ts";
import type { ContextoCorrida } from "../kicad/drc.ts";
import { huellaHallazgo } from "../kicad/drc.ts";
import { sha256 } from "../util/hash.ts";

/** Versión de los cálculos propios. Sube cuando cambia una fórmula o un supuesto. */
export const VERSION_CALCULOS = "0.1.0";

export type DatoUsado = { dato: string; nivel: Nivel; fuente: Fuente | null };

export function usar(lista: DatoUsado[], dato: string, c: Citado): number {
  lista.push({ dato, nivel: c.nivel, fuente: c.fuente });
  return c.valor;
}

export function corridaBase(
  ctx: ContextoCorrida,
  checkType: TipoPrueba,
  nombre: string,
  alcance: Alcance,
  rulesHash: string | null,
): Corrida {
  return {
    contract: CONTRATO_VERSION,
    runId: ctx.runId,
    projectId: ctx.projectId,
    revisionId: ctx.revisionId,
    checkType,
    nombre,
    alcance,
    result: "not_executed",
    toolError: null,
    notExecutedReason: null,
    engine: { name: `drc-plataforma/${checkType}`, version: VERSION_CALCULOS, args: [], exitCode: null, timedOut: false, durationMs: 0 },
    inputs: [],
    designHash: ctx.designHash,
    rulesHash,
    reports: [],
    findings: [],
    coverage: { ruleCodesReported: [], ignoredChecks: [], includedSeverities: ["error", "warning"], notChecked: [] },
    supuestos: [],
    fuentes: [],
    valores: [],
    isSampleData: ctx.isSampleData,
    startedAt: new Date().toISOString(),
  };
}

export function noEjecutada(c: Corrida, motivo: string): Corrida {
  return { ...c, result: "not_executed", notExecutedReason: motivo };
}

export type BorradorHallazgo = {
  ruleCode: string;
  severity: Severidad;
  message: string;
  items: ItemHallazgo[];
  location?: { x: number; y: number } | null;
  references?: string[];
  /** Fragmento del reporte que respalda el hallazgo. */
  datos: unknown;
};

/**
 * Cierra una corrida de cálculo propio: escribe el reporte original en la carpeta de la corrida,
 * registra su hash y convierte los borradores en hallazgos con puntero de evidencia.
 */
export function cerrarCorrida(
  c: Corrida,
  ctx: ContextoCorrida,
  nombreReporte: string,
  cuerpo: Record<string, unknown>,
  borradores: BorradorHallazgo[],
  inicioMs: number,
): Corrida {
  const originales = borradores.map((b) => ({ type: b.ruleCode, severity: b.severity, description: b.message, items: b.items, datos: b.datos }));
  const findings: Hallazgo[] = borradores.map((b, i) => ({
    findingId: `findings/${i}`,
    fingerprint: huellaHallazgo(b.ruleCode, b.items.map((x) => x.identidad)),
    checkType: c.checkType,
    section: "findings",
    ruleCode: b.ruleCode,
    severity: b.severity,
    engineSeverity: b.severity,
    message: b.message,
    items: b.items,
    location: b.location ?? b.items.find((x) => x.posicion)?.posicion ?? null,
    references: b.references ?? b.items.map((x) => x.identidad.replace(/^[a-z]+:/, "")),
    excluded: false,
    evidence: { report: nombreReporte, pointer: `/findings/${i}`, excerpt: originales[i] },
    proposal: null,
    verification: "pending",
  }));
  const reporte = {
    motor: c.engine.name,
    version: c.engine.version,
    prueba: c.checkType,
    supuestos: c.supuestos,
    fuentes: c.fuentes,
    no_comprobado: c.coverage.notChecked,
    valores: c.valores,
    ...cuerpo,
    findings: originales,
  };
  const texto = JSON.stringify(reporte, null, 1) + "\n";
  mkdirSync(ctx.dir, { recursive: true });
  writeFileSync(join(ctx.dir, nombreReporte), texto);
  return {
    ...c,
    result: findings.length > 0 ? "findings" : "no_findings",
    findings,
    reports: [{ name: nombreReporte, sha256: sha256(texto), bytes: Buffer.byteLength(texto) }],
    coverage: { ...c.coverage, ruleCodesReported: [...new Set(findings.map((f) => f.ruleCode))].sort() },
    engine: { ...c.engine, exitCode: findings.length > 0 ? 5 : 0, durationMs: Date.now() - inicioMs },
  };
}

export function metrica(id: string, nombre: string, valor: number | null, unidad: string, fuente: string, mejor: Metrica["mejor"], motivo?: string): Metrica {
  const v = valor === null || !Number.isFinite(valor) ? null : Math.round(valor * 1e4) / 1e4;
  return { id, nombre, valor: v, unidad, fuente, mejor, ...(v === null && motivo ? { motivo } : {}) };
}

export const fmt = (v: number, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
