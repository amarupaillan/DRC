import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Corrida, EntradaCorrida, Hallazgo, ItemHallazgo, Severidad } from "../modelo/tipos.ts";
import { CONTRATO_VERSION } from "../modelo/tipos.ts";
import { rutaKicadCli } from "../rutas.ts";
import { canonicalJson, sha256 } from "../util/hash.ts";
import { ejecutarFijo } from "../util/proceso.ts";
import { parsearDrc } from "./reporte.ts";
import { ORIGEN_KICAD } from "./generar.ts";

/** Vector fijo del DRC (`docs/pcbqa/CONTRACT.md`, «Comando del motor»). */
export const ARGS_DRC = [
  "pcb",
  "drc",
  "--format",
  "json",
  "--units",
  "mm",
  "--severity-error",
  "--severity-warning",
  "--severity-exclusions",
  "--exit-code-violations",
  "--output",
  "drc.json",
  "board.kicad_pcb",
] as const;

/** Lo que un DRC nunca establece (RU-26). */
export const DRC_NO_COMPROBADO = [
  "No validó el funcionamiento eléctrico del circuito.",
  "No hubo simulación.",
  "No hay ensayo físico ni certificación.",
  "El ERC no se ejecutó en esta comprobación.",
  "Las huellas se generan desde el diseño paramétrico: no se comprobaron contra una biblioteca ni contra el dibujo del fabricante.",
];

const TIMEOUT_MS = 90_000;

let versionCache: { clave: string; version: string | null } | null = null;

/** Identidad del ejecutable: si se reemplaza en la misma ruta, cambia y la caché se invalida (#36). */
function identidadEjecutable(ruta: string): string {
  try {
    const st = statSync(ruta);
    return `${ruta}|${st.size}|${st.mtimeMs}|${st.ino}`;
  } catch {
    return ruta;
  }
}

export async function versionKicad(): Promise<string | null> {
  const ruta = rutaKicadCli();
  if (!ruta) return null;
  const clave = identidadEjecutable(ruta);
  if (versionCache && versionCache.clave === clave) return versionCache.version;
  const r = await ejecutarFijo(ruta, ["version"], { cwd: process.cwd(), timeoutMs: 15_000 });
  const version = r.exitCode === 0 ? r.stdout.trim().split(/\s+/)[0] || null : null;
  versionCache = { clave, version };
  return version;
}

/** Extrae el bloque `(setup …)` literal, sin su hijo `(pcbplotparams …)`. */
export function bloqueSetup(pcb: string): string | null {
  const inicio = pcb.indexOf("(setup");
  if (inicio < 0) return null;
  let nivel = 0;
  let fin = -1;
  for (let i = inicio; i < pcb.length; i++) {
    const ch = pcb[i];
    if (ch === '"') {
      i++;
      while (i < pcb.length && pcb[i] !== '"') {
        if (pcb[i] === "\\") i++;
        i++;
      }
    } else if (ch === "(") nivel++;
    else if (ch === ")") {
      nivel--;
      if (nivel === 0) {
        fin = i + 1;
        break;
      }
    }
  }
  if (fin < 0) return null;
  let bloque = pcb.slice(inicio, fin);
  const p = bloque.indexOf("(pcbplotparams");
  if (p >= 0) {
    let n2 = 0;
    for (let i = p; i < bloque.length; i++) {
      if (bloque[i] === "(") n2++;
      else if (bloque[i] === ")") {
        n2--;
        if (n2 === 0) {
          bloque = bloque.slice(0, p) + bloque.slice(i + 1);
          break;
        }
      }
    }
  }
  return bloque;
}

/** `rulesHash` de `pcbqa.rules.v1`. Lanza si el `.kicad_pro` no es JSON válido. */
export function rulesHashKicad(pcb: string, pro: string | null, dru: string | null): string | null {
  if (pro === null && dru === null) return null;
  let designSettings: unknown = null;
  let netSettings: unknown = null;
  if (pro !== null) {
    const j = JSON.parse(pro);
    const ds = j?.board?.design_settings;
    if (ds && typeof ds === "object") {
      const { drc_exclusions: _omit, ...resto } = ds;
      designSettings = resto;
    }
    netSettings = j?.net_settings ?? null;
  }
  return sha256(
    canonicalJson({
      recipe: "pcbqa.rules.v1",
      designSettings,
      netSettings,
      customRules: dru === null ? null : sha256(dru),
      boardSetup: bloqueSetup(pcb),
    }),
  );
}

/** Descripción sin valores numéricos, para la huella cuando el reporte no trae `uuid`. */
function sinNumeros(s: string): string {
  return s.replace(/-?\d+([.,]\d+)?/g, "#");
}

/** Huella de un hallazgo: `sha256(ruleCode + "\n" + identidades ordenadas)`. */
export function huellaHallazgo(ruleCode: string, identidades: string[]): string {
  return sha256(ruleCode + "\n" + [...identidades].sort().join("\n"));
}

function severidad(s: string): Severidad {
  return s === "error" ? "error" : s === "warning" ? "warning" : "info";
}

function referenciasDe(descripcion: string): string[] {
  const out = new Set<string>();
  for (const m of descripcion.matchAll(/\[([^\]]+)\]/g)) if (m[1] !== "<no net>") out.add(m[1]);
  for (const m of descripcion.matchAll(/\b(?:de|of)\s+([A-Z]{1,3}\d+)\b/g)) out.add(m[1]);
  return [...out];
}

export function normalizarReporteDrc(reporte: any, nombreReporte: string): Hallazgo[] {
  const out: Hallazgo[] = [];
  for (const section of ["violations", "unconnected_items", "schematic_parity"] as const) {
    const lista: any[] = Array.isArray(reporte?.[section]) ? reporte[section] : [];
    lista.forEach((v, i) => {
      const items: ItemHallazgo[] = (Array.isArray(v.items) ? v.items : []).map((it: any) => ({
        identidad: typeof it.uuid === "string" && it.uuid ? it.uuid : sinNumeros(String(it.description ?? "")),
        descripcion: String(it.description ?? ""),
        posicion:
          it.pos && typeof it.pos.x === "number" && typeof it.pos.y === "number"
            ? { x: Math.round((it.pos.x - ORIGEN_KICAD.x) * 1e4) / 1e4, y: Math.round((it.pos.y - ORIGEN_KICAD.y) * 1e4) / 1e4 }
            : null,
      }));
      const refs = new Set<string>();
      for (const it of items) for (const r of referenciasDe(it.descripcion)) refs.add(r);
      const ruleCode = String(v.type ?? section);
      out.push({
        findingId: `${section}/${i}`,
        fingerprint: huellaHallazgo(ruleCode, items.map((x) => x.identidad)),
        checkType: "pcb_drc",
        section,
        ruleCode,
        severity: severidad(String(v.severity ?? "")),
        engineSeverity: String(v.severity ?? ""),
        message: String(v.description ?? ""),
        items,
        location: items.find((x) => x.posicion)?.posicion ?? null,
        references: [...refs],
        excluded: v.excluded === true,
        evidence: { report: nombreReporte, pointer: `/${section}/${i}`, excerpt: v },
        proposal: null,
        verification: "pending",
      });
    });
  }
  return out;
}

export type ContextoCorrida = {
  dir: string;
  runId: string;
  projectId: string;
  revisionId: string;
  designHash: string;
  isSampleData: boolean;
};

/**
 * Entrada del hueco «Placa»: los archivos KiCad de una revisión. Vienen de una subida o del
 * generador paramétrico; el adaptador no distingue el origen salvo por `generada`.
 */
export type EntradaPlaca = { pcb: string; pro: string | null; dru: string | null; generada: boolean };

/**
 * Ejecuta el DRC real sobre la placa de una revisión. Sigue el ciclo de
 * `03-sistema-y-funcionalidades.md` §3.4: copia a nombres fijos, hash antes de ejecutar,
 * `rulesHash`, argumentos fijos sin shell, traducción del código de salida, reporte byte a byte.
 */
export async function ejecutarDrc(entrada: EntradaPlaca, ctx: ContextoCorrida): Promise<Corrida> {
  const startedAt = new Date().toISOString();
  mkdirSync(ctx.dir, { recursive: true });
  const { pcb, pro, dru } = entrada;
  writeFileSync(join(ctx.dir, "board.kicad_pcb"), pcb);
  const inputs: EntradaCorrida[] = [{ name: "board.kicad_pcb", sha256: sha256(pcb), bytes: Buffer.byteLength(pcb) }];
  if (pro !== null) {
    writeFileSync(join(ctx.dir, "board.kicad_pro"), pro);
    inputs.push({ name: "board.kicad_pro", sha256: sha256(pro), bytes: Buffer.byteLength(pro) });
  }
  if (dru !== null) {
    writeFileSync(join(ctx.dir, "board.kicad_dru"), dru);
    inputs.push({ name: "board.kicad_dru", sha256: sha256(dru), bytes: Buffer.byteLength(dru) });
  }
  let rulesHash: string | null = null;
  let proInvalido = false;
  try {
    rulesHash = rulesHashKicad(pcb, pro, dru);
  } catch {
    proInvalido = true;
  }
  const noComprobado = [...DRC_NO_COMPROBADO.slice(0, 4), ...(entrada.generada ? [DRC_NO_COMPROBADO[4]] : [])];
  const base: Corrida = {
    contract: CONTRATO_VERSION,
    runId: ctx.runId,
    projectId: ctx.projectId,
    revisionId: ctx.revisionId,
    checkType: "pcb_drc",
    nombre: "DRC (kicad-cli)",
    alcance: "simulable",
    result: "tool_error",
    toolError: null,
    notExecutedReason: null,
    engine: { name: "kicad-cli", version: null, args: [...ARGS_DRC], exitCode: null, timedOut: false, durationMs: 0 },
    inputs,
    designHash: ctx.designHash,
    rulesHash,
    reports: [],
    findings: [],
    coverage: { ruleCodesReported: [], ignoredChecks: [], includedSeverities: [], notChecked: noComprobado },
    supuestos: entrada.generada
      ? ["La placa KiCad se genera desde el diseño paramétrico: contorno, huellas con patio igual al cuerpo, pads, pistas y vías."]
      : [],
    fuentes: [],
    valores: [],
    isSampleData: ctx.isSampleData,
    startedAt,
  };

  if (proInvalido) return { ...base, toolError: "input_invalid" };
  const cli = rutaKicadCli();
  if (!cli) return { ...base, toolError: "engine_not_found" };
  base.engine.version = await versionKicad();

  const r = await ejecutarFijo(cli, ARGS_DRC, {
    cwd: ctx.dir, timeoutMs: TIMEOUT_MS,
    env: { KICAD_CONFIG_HOME: join(ctx.dir,"config"), KICAD_CACHE_HOME: join(ctx.dir,"cache") },
  });
  base.engine.exitCode = r.exitCode;
  base.engine.timedOut = r.timedOut;
  base.engine.durationMs = r.durationMs;
  writeFileSync(join(ctx.dir, "drc.stderr.txt"), r.stderr);
  if (r.spawnFailed) return { ...base, toolError: "engine_not_started" };
  if (r.timedOut) return { ...base, toolError: "timeout" };
  if (r.exitCode === 3) return { ...base, toolError: "input_invalid" };
  if (r.exitCode !== 0 && r.exitCode !== 5) return { ...base, toolError: "unexpected_exit_code" };

  const rutaReporte = join(ctx.dir, "drc.json");
  if (!existsSync(rutaReporte)) return { ...base, toolError: "report_missing" };
  const bytes = readFileSync(rutaReporte);
  base.reports = [{ name: "drc.json", sha256: sha256(bytes), bytes: bytes.length }];
  let reporte: any;
  try {
    reporte = parsearDrc(bytes);
  } catch {
    return { ...base, toolError: "report_invalid" };
  }
  // #36: la versión del reporte es la del binario que lo produjo.
  if (typeof reporte?.kicad_version === "string" && reporte.kicad_version.trim()) base.engine.version = reporte.kicad_version.trim();
  const findings = normalizarReporteDrc(reporte, "drc.json");
  if ((r.exitCode === 0 && findings.length > 0) || (r.exitCode === 5 && findings.length === 0)) {
    return { ...base, toolError: "report_invalid" };
  }
  return {
    ...base,
    result: findings.length > 0 ? "findings" : "no_findings",
    findings,
    coverage: {
      ruleCodesReported: [...new Set(findings.map((f) => f.ruleCode))].sort(),
      ignoredChecks: (Array.isArray(reporte.ignored_checks) ? reporte.ignored_checks : []).map((x: any) => String(x.key ?? x)),
      includedSeverities: Array.isArray(reporte.included_severities) ? reporte.included_severities.map(String) : [],
      notChecked: noComprobado,
    },
  };
}

/** Render 3D real de KiCad (PNG). Devuelve `null` si el motor no está o falla. */
export async function renderKicad3d(dirConPlaca: string, salida: string, lado: "top" | "bottom" = "top"): Promise<string | null> {
  const cli = rutaKicadCli();
  if (!cli || !existsSync(join(dirConPlaca, "board.kicad_pcb"))) return null;
  const r = await ejecutarFijo(
    cli,
    ["pcb", "render", "--output", salida, "--width", "1400", "--height", "800", "--side", lado, "--background", "opaque", "--quality", "basic", "--rotate", "-35,0,20", "board.kicad_pcb"],
    { cwd: dirConPlaca, timeoutMs: TIMEOUT_MS },
  );
  return r.exitCode === 0 && existsSync(join(dirConPlaca, salida)) ? join(dirConPlaca, salida) : null;
}

/** Capas de cobre y contorno en SVG, exportadas por KiCad. */
export async function svgKicadCapas(dirConPlaca: string, salida: string, capas: string[]): Promise<string | null> {
  const cli = rutaKicadCli();
  if (!cli || !existsSync(join(dirConPlaca, "board.kicad_pcb"))) return null;
  const r = await ejecutarFijo(
    cli,
    ["pcb", "export", "svg", "--output", salida, "--layers", capas.join(","), "--mode-single", "--page-size-mode", "2", "--exclude-drawing-sheet", "board.kicad_pcb"],
    { cwd: dirConPlaca, timeoutMs: TIMEOUT_MS },
  );
  return r.exitCode === 0 && existsSync(join(dirConPlaca, salida)) ? join(dirConPlaca, salida) : null;
}
