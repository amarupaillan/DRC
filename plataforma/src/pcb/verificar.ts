import {
  basename,
  dirname,
  extname,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { ejecutarFijo } from "../util/proceso.ts";
import { hashJson, sha256 } from "../util/hash.ts";
import { rutaKicadCli } from "../rutas.ts";
import { parsearDrc } from "../kicad/reporte.ts";
import { rulesHashKicad } from "../kicad/drc.ts";

export const guardar = (p: string, v: unknown) =>
  writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
const MAX = 32 * 1024 * 1024;
const permitidos = new Set([
  ".kicad_pcb",
  ".kicad_pro",
  ".kicad_sch",
  ".kicad_dru",
  ".kicad_sym",
  ".kicad_mod",
  ".kicad_wks",
  ".kicad_jobset",
]);
const tablas = ["sym-lib-table", "fp-lib-table"];
export function copiarProyecto(origen: string, destino: string) {
  let total = 0;
  const entradas: Record<string, string> = {};
  function avanzar(dir: string) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (
        e.name.startsWith(".") ||
        e.name.startsWith("~") ||
        e.name.endsWith("-backups") ||
        e.name === "node_modules"
      )
        continue;
      const ruta = join(dir, e.name);
      if (e.isSymbolicLink())
        throw Error("Materializa el enlace antes de verificar: " + e.name);
      if (e.isDirectory()) {
        avanzar(ruta);
        continue;
      }
      if (
        !e.isFile() ||
        (!permitidos.has(extname(e.name)) && !tablas.includes(e.name))
      )
        continue;
      const tam = lstatSync(ruta).size;
      total += tam;
      if (tam > MAX || total > MAX * 4)
        throw Error("El proyecto excede el límite de la copia CAD.");
      const bytes = readFileSync(ruta),
        nombre = relative(origen, ruta);
      const copia = join(destino, nombre);
      mkdirSync(dirname(copia), { recursive: true });
      writeFileSync(copia, bytes, { flag: "wx" });
      entradas[nombre] = sha256(bytes);
    }
  }
  avanzar(origen);
  return entradas;
}

export async function verificar(archivo: string, salida: string) {
  const entrada = realpathSync(archivo);
  if (!/\.kicad_(pcb|sch|pro)$/.test(entrada))
    throw Error("Indica el PCB, esquema raíz o proyecto KiCad.");
  const origen = dirname(entrada),
    nombre = basename(entrada, extname(entrada));
  const destino = join(
    realpathSync(dirname(resolve(salida))),
    basename(resolve(salida)),
  );
  if (destino === origen || destino.startsWith(origen + sep))
    throw Error("Guarda la evidencia fuera del directorio del proyecto.");
  mkdirSync(destino);
  const copia = join(destino, "proyecto");
  mkdirSync(copia);
  const entradas = copiarProyecto(origen, copia);
  const f = (ext: string) => nombre + ".kicad_" + ext;
  const leer = (ext: string) =>
    entradas[f(ext)] ? readFileSync(join(copia, f(ext)), "utf8") : null;
  const pcb = leer("pcb"),
    pro = leer("pro"),
    dru = leer("dru");
  const cli = process.env.KICAD_CLI
    ? rutaKicadCli()
    : (rutaKicadCli() ?? "kicad-cli");
  const env: Record<string, string> = {
    KICAD_CONFIG_HOME: join(destino, "config"),
    KICAD_CACHE_HOME: join(destino, "cache"),
  };
  for (const k of ["KICAD10_SYMBOL_DIR", "KICAD10_FOOTPRINT_DIR"])
    if (process.env[k]) env[k] = process.env[k]!;
  const run = (cmd: string, args: string[]) =>
    ejecutarFijo(cmd, args, { cwd: copia, env, timeoutMs: 60000 });
  const v = cli ? await run(cli, ["version"]) : null;
  const version = v?.exitCode === 0 ? v.stdout.trim() : null;
  const resultados: Record<string, any> = {};
  const alcances = [
    "función eléctrica bajo carga",
    "primer encendido",
    "EMC y certificación",
    "fabricación y ensamblaje",
  ];
  const paridad = !!entradas[f("sch")] && !!pcb;
  let rulesHash: string | null = null;
  let reglasError: string | null = null;
  try {
    if (pcb) rulesHash = rulesHashKicad(pcb, pro, dru);
  } catch {
    reglasError = "Proyecto de reglas inválido.";
  }
  for (const modo of ["erc", "drc", "netlist"]) {
    const esPcb = modo === "drc",
      fuente = f(esPcb ? "pcb" : "sch");
    const out = modo + (modo === "netlist" ? ".xml" : ".json");
    if (!entradas[fuente]) {
      resultados[modo] = { estado: "not_executed", motivo: "Falta " + fuente };
      continue;
    }
    if (!cli || !version?.startsWith("10.") || reglasError) {
      resultados[modo] = {
        estado: "tool_error",
        motivo: reglasError ?? "Se requiere kicad-cli 10.x accesible.",
      };
      continue;
    }
    const args =
      modo === "netlist"
        ? ["sch", "export", "netlist", "--format", "kicadxml"]
        : [
            esPcb ? "pcb" : "sch",
            modo,
            "--format",
            "json",
            "--units",
            "mm",
            "--severity-all",
            "--exit-code-violations",
            ...(esPcb
              ? ["--refill-zones", ...(paridad ? ["--schematic-parity"] : [])]
              : []),
          ];
    args.push("-o", "../" + out, "./" + fuente);
    const r = await run(cli, args);
    const obs: Record<string, unknown> = {
      args,
      codigo: r.exitCode,
      timeout: r.timedOut,
      duracion_ms: r.durationMs,
    };
    try {
      if (r.outputTruncated || r.timedOut || ![0, 5].includes(r.exitCode ?? -1))
        throw Error(
          r.spawnError ||
            (r.stderr + "\n" + r.stdout).trim().slice(-1200) ||
            "Fallo de KiCad.",
        );
      const ruta = join(destino, out);
      if (lstatSync(ruta).size > MAX) throw Error("Reporte demasiado grande.");
      const bytes = readFileSync(ruta);
      Object.assign(obs, { reporte: out, sha256: sha256(bytes) });
      if (modo === "netlist") {
        if (r.exitCode !== 0) throw Error("Falló la exportación de netlist.");
        const p = await run("python3", [
          join(import.meta.dirname, "netlist.py"),
          ruta,
        ]);
        if (p.exitCode !== 0 || p.outputTruncated)
          throw Error("No se pudo interpretar la netlist XML.");
        const inventario = JSON.parse(p.stdout);
        guardar(join(destino, "conexiones.json"), inventario);
        resultados[modo] = {
          ...obs,
          estado: "exportado",
          inventario: "conexiones.json",
        };
        continue;
      }
      const j = esPcb ? parsearDrc(bytes) : JSON.parse(bytes.toString());
      if (
        j.$schema !== "https://schemas.kicad.org/" + modo + ".v1.json" ||
        j.source !== fuente ||
        j.coordinate_units !== "mm" ||
        j.kicad_version !== version ||
        !Array.isArray(j.ignored_checks) ||
        !j.ignored_checks.every((c: any) => typeof c.key === "string") ||
        [...j.included_severities].sort().join() !== "error,exclusion,warning"
      )
        throw Error("Identidad o cobertura de reporte inesperada.");
      if (
        !esPcb &&
        (!Array.isArray(j.sheets) ||
          !j.sheets.some((s: any) => s.path === "/") ||
          !j.sheets.every(
            (s: any) =>
              typeof s.path === "string" && Array.isArray(s.violations),
          ))
      )
        throw Error("Reporte ERC incompleto.");
      const marcas = esPcb
        ? [...j.violations, ...j.unconnected_items, ...j.schematic_parity]
        : j.sheets.flatMap((s: any) => s.violations);
      if (
        !marcas.every(
          (m: any) =>
            typeof m.type === "string" &&
            typeof m.description === "string" &&
            typeof m.severity === "string",
        ) ||
        r.exitCode !== (marcas.length ? 5 : 0)
      )
        throw Error("Marcadores y código de salida incompatibles.");
      resultados[modo] = {
        ...obs,
        estado: marcas.length ? "findings" : "no_findings",
        cantidad: marcas.length,
        omitidos: j.ignored_checks.map((c: any) => c.key).sort(),
        severidades: j.included_severities,
      };
    } catch (e) {
      resultados[modo] = {
        ...obs,
        estado: "tool_error",
        motivo: (e as Error).message,
      };
    }
  }
  const resumen = {
    version,
    entradas,
    boardHash: entradas[f("pcb")] ?? null,
    rulesHash,
    perfilProyecto: !!pro,
    paridadSolicitada: paridad,
    resultados,
    sinComprobar: alcances,
    firmaEntradas: hashJson(entradas),
  };
  guardar(join(destino, "verificacion.json"), resumen);
  return resumen;
}
