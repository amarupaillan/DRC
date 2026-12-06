// Comandos de diseño para la CLI `pcb`: extraer referencias, componer, verificar y evaluar.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { dirConocimiento, RAIZ_REPO } from "../rutas.ts";
import { archivosDeConocimiento, extraerReferencia } from "./referencia.ts";
import { componer, type FichaPlaca } from "./componer.ts";
import { verificarPlaca, type Limites } from "./verificar.ts";
import { evaluar, islas, leerPlaca } from "./evaluar.ts";
import type { ClaseInterfaz } from "./clases.ts";

/** Placas probadas del repositorio que se pueden usar como fuente por nombre. */
export const REFERENCIAS: Record<string, string> = {
  cm4io: "pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb",
  cm5io: "pcbqa/references/raspberry-pi/CM5IO/CM5IO.kicad_pcb",
};

const leerJson = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const dirNuevo = (d: string) => {
  if (existsSync(d)) throw Error(`La salida ya existe: ${d}. Elige un directorio nuevo.`);
  mkdirSync(d, { recursive: true });
};

function fuente(id: string) {
  const pcb = REFERENCIAS[id] ? join(RAIZ_REPO, REFERENCIAS[id]) : resolve(id);
  if (!pcb.endsWith(".kicad_pcb") || !existsSync(pcb)) throw Error(`Fuente desconocida «${id}». Usa ${Object.keys(REFERENCIAS).join(", ")} o la ruta de un .kicad_pcb.`);
  const pro = pcb.replace(/\.kicad_pcb$/, ".kicad_pro");
  if (!existsSync(pro)) throw Error(`Falta el proyecto ${basename(pro)} junto a la placa: las clases de red salen de ahí.`);
  return { id: REFERENCIAS[id] ? id : basename(pcb, ".kicad_pcb"), pcbRuta: pcb, pcb: readFileSync(pcb, "utf8"), pro: leerJson(pro) };
}

export function limitesDeInterfaces(): Limites {
  const archivo = join(dirConocimiento(), "interfaces/interfaces.json");
  const viasMaxPorMiembro: Limites["viasMaxPorMiembro"] = {};
  if (existsSync(archivo)) for (const i of leerJson(archivo).interfaces) {
    const v = i.vias_max_por_miembro?.valor;
    if (typeof v === "number" && typeof i.clase_de_red === "string" && /^[A-Z0-9]+$/.test(i.clase_de_red)) viasMaxPorMiembro[i.clase_de_red as ClaseInterfaz] = v;
  }
  return { viasMaxPorMiembro };
}

export function extraerReferenciaCmd(id: string, salida: string) {
  const f = fuente(id);
  const r = extraerReferencia(f.id, f.pcb, f.pro, f.pcbRuta.slice(RAIZ_REPO.length + 1).replace(/\\/g, "/"));
  dirNuevo(salida);
  for (const [nombre, datos] of Object.entries(archivosDeConocimiento(r))) writeFileSync(join(salida, nombre), JSON.stringify(datos, null, 2) + "\n");
  return {
    salida: resolve(salida), piezas: r.piezas.length, bloques: r.bloques.map((b) => `${b.id} (${b.refs.length})`),
    modulo: r.modulo ? `${r.modulo.ref}: ${r.modulo.pines.length} pines` : null,
    agujeros: r.mecanica.agujeros.length, conectoresBorde: r.mecanica.conectoresBorde.length, avisos: r.avisos,
  };
}

export function disenarCmd(fichaRuta: string, salida: string) {
  const ficha: FichaPlaca = leerJson(fichaRuta);
  if (!/^[\w.-]+$/.test(ficha.nombre ?? "")) throw Error("La ficha necesita un `nombre` de archivo (letras, números, guion, punto).");
  const f = fuente(ficha.fuente);
  const ref = extraerReferencia(f.id, f.pcb, f.pro, f.pcbRuta);
  const r = componer(ficha, ref, f.pro);
  // Redes que ya estaban partidas en la fuente (cobre que esta lectura no ve): no son trabajo pendiente.
  const enFuente = islas(leerPlaca(f.pcb)), hecho = islas(leerPlaca(r.pcb));
  const comoFuente = r.informe.redesPorRutear.filter((x) => (enFuente.get(x)?.islas ?? 0) >= (hecho.get(x)?.islas ?? 0));
  r.informe.redesPorRutear = r.informe.redesPorRutear.filter((x) => !comoFuente.includes(x));
  if (comoFuente.length) r.informe.avisos.push(`${comoFuente.length} red(es) aparecen partidas igual que en la fuente: ${comoFuente.join(", ")}. Confirmar con el DRC.`);
  dirNuevo(salida);
  const base = join(salida, ficha.nombre);
  writeFileSync(`${base}.kicad_pcb`, r.pcb);
  writeFileSync(`${base}.kicad_pro`, JSON.stringify(r.pro, null, 2) + "\n");
  const dru = join(dirConocimiento(), "interfaces/plantillas/interfaces.kicad_dru");
  if (existsSync(dru)) copyFileSync(dru, `${base}.kicad_dru`);
  const verificacion = verificarPlaca(r.pcb, limitesDeInterfaces());
  writeFileSync(join(salida, "informe.json"), JSON.stringify(r.informe, null, 2) + "\n");
  writeFileSync(join(salida, "verificacion.json"), JSON.stringify(verificacion, null, 2) + "\n");
  const pendientes = verificacion.resultados.filter((x) => x.estado === "no_cumple").length;
  process.exitCode = r.informe.redesPorRutear.length || pendientes ? 1 : 0;
  return {
    salida: resolve(salida),
    placa: `${base}.kicad_pcb`,
    contorno_mm: r.informe.contorno_mm,
    bloques: r.informe.bloques.map((b) => `${b.id}: ${b.ubicacion}`),
    ruteo: { ...r.informe.ruteo, porRutear: r.informe.redesPorRutear.length, dependenDeZona: r.informe.redesPorZona.length, pistas: r.informe.pistas },
    verificadores: verificacion.resumen,
    siguiente: "En el PC de ejecución: rutear las redes pendientes con Freerouting y correr el DRC (docs/pcbqa/prompts/PC-EJECUCION-DISENO.md).",
    avisos: r.informe.avisos,
  };
}

export function verificarDisenoCmd(pcb: string) {
  const v = verificarPlaca(readFileSync(pcb, "utf8"), limitesDeInterfaces());
  process.exitCode = v.resultados.some((x) => x.estado === "no_cumple") ? 1 : v.resultados.some((x) => x.estado === "no_ejecutado") ? 3 : 0;
  return v;
}

export function evaluarDisenoCmd(referencia: string, generado: string) {
  const ref = REFERENCIAS[referencia] ? join(RAIZ_REPO, REFERENCIAS[referencia]) : referencia;
  const e = evaluar(readFileSync(ref, "utf8"), readFileSync(generado, "utf8"));
  process.exitCode = e.conexiones.redesDistintas.length || e.ruteo.incompletas.some((x) => !x.igualQueReferencia) ? 1 : 0;
  return e;
}
