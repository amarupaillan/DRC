import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { dirEstado } from "./rutas.ts";
import { cargarConocimiento } from "./conocimiento/cargar.ts";
import { disenar, validarParametros, comprobarOperacion } from "./modulo.ts";
import { ejecutarDrc, type ContextoCorrida } from "./kicad/drc.ts";
import { generarKicadPcb, generarKicadPro } from "./kicad/generar.ts";
import { expansionEspesor } from "./pruebas/expansion.ts";
import { probarEncaje } from "./pruebas/encaje.ts";
import { corridaBase, noEjecutada } from "./pruebas/base.ts";
import { resolverReglas, type ReglasProyecto } from "./reglas.ts";
import type { Diseno, Corrida } from "./modelo/tipos.ts";
import { hashJson, sha256 } from "./util/hash.ts";

export class ErrorPeticion extends Error {
  status: number;
  constructor(status: number, mensaje: string) {
    super(mensaje);
    this.status = status;
  }
}

const raiz = () => join(dirEstado(), "revisiones");
const idValido = (id: unknown) =>
  typeof id === "string" && /^rev-[a-f0-9-]{36}$/.test(id);
function carpeta(id: string) {
  if (!idValido(id) || !existsSync(join(raiz(), id, "revision.json")))
    throw new ErrorPeticion(404, "Revisión desconocida");
  return join(raiz(), id);
}
const leer = (dir: string, nombre: string) =>
  JSON.parse(readFileSync(join(dir, nombre), "utf8"));
const guardar = (dir: string, nombre: string, valor: unknown) =>
  writeFileSync(join(dir, nombre), JSON.stringify(valor, null, 2) + "\n", {
    flag: "wx",
  });

export function listarRevisiones() {
  if (!existsSync(raiz())) return [];
  return readdirSync(raiz())
    .filter(idValido)
    .map((id) => {
      const { nombre, padre, creada } = leer(carpeta(id), "revision.json");
      return { id, nombre, padre, creada };
    })
    .sort((a, b) => b.creada.localeCompare(a.creada));
}

export function crearRevision(entrada: {
  objetivo: string;
  parametros: Parameters<typeof disenar>[0];
  padre?: string | null;
}) {
  if (
    !entrada ||
    typeof entrada.objetivo !== "string" ||
    !entrada.objetivo.trim() ||
    entrada.objetivo.length > 2000
  )
    throw new ErrorPeticion(
      400,
      "El objetivo debe tener entre 1 y 2000 caracteres.",
    );
  if (entrada.padre != null) carpeta(entrada.padre);
  try {
    validarParametros(entrada.parametros);
  } catch (e) {
    throw new ErrorPeticion(400, (e as Error).message);
  }
  const diseno = disenar(entrada.parametros);
  const k = cargarConocimiento();
  // El perfil congela únicamente reglas geométricas de referencia del servicio.
  const servicio =
    diseno.placa.capas === 2
      ? "oshpark-2-capas"
      : diseno.placa.capas === 4
        ? "oshpark-4-capas"
        : null;
  const reglas = entrada.padre
    ? (leer(carpeta(entrada.padre), "reglas.json") as ReglasProyecto)
    : resolverReglas(k, { paquetes: [], fabricacion: servicio });
  const material =
    k.materiales.find((m) => m.id === entrada.parametros.material) ?? null;
  const id = "rev-" + randomUUID();
  const padre = entrada.padre ?? null;
  const revision = {
    id,
    padre,
    projectId: padre ? leer(carpeta(padre), "revision.json").projectId : id,
    nombre:
      diseno.componentes[0].nombre +
      " · " +
      diseno.placa.largo_mm +
      " × " +
      diseno.placa.ancho_mm +
      " mm",
    objetivo: entrada.objetivo.trim(),
    parametros: entrada.parametros,
    cuerpo: diseno.componentes[0].cuerpo,
    componente: diseno.componentes[0].nombre,
    envolvente: diseno.envolvente,
    vias: diseno.vias,
    designHash: hashJson({ diseno, material }),
    rulesHash: reglas.rulesHash,
    creada: new Date().toISOString(),
    isSampleData: diseno.esEjemplo,
  };
  mkdirSync(raiz(), { recursive: true, mode: 0o700 });
  const tmp = join(raiz(), "." + id);
  mkdirSync(tmp);
  guardar(tmp, "revision.json", revision);
  guardar(tmp, "diseno.json", diseno);
  guardar(tmp, "reglas.json", reglas);
  guardar(tmp, "material.json", material);
  writeFileSync(join(tmp, "board.kicad_pcb"), generarKicadPcb(diseno));
  writeFileSync(join(tmp, "board.kicad_pro"), generarKicadPro(reglas.kicad));
  renameSync(tmp, join(raiz(), id));
  return revision;
}

export function obtenerRevision(id: string) {
  const dir = carpeta(id);
  const indice = join(dir, "ultima.json");
  const evalId = existsSync(indice) ? leer(dir, "ultima.json").id : null;
  const evaluacion = evalId ? leer(join(dir, evalId), "resultados.json") : null;
  return {
    ...leer(dir, "revision.json"),
    evaluacion,
    evalId,
  };
}

export function descargarCad(id: string, nombre: string) {
  if (!["board.kicad_pcb", "board.kicad_pro", "reglas.json"].includes(nombre))
    throw new ErrorPeticion(404, "Archivo desconocido");
  return readFileSync(join(carpeta(id), nombre));
}

export function descargarReporte(id: string, evalId: string, hash: string) {
  if (!/^eval-[a-f0-9-]{36}$/.test(evalId) || !/^[a-f0-9]{64}$/.test(hash))
    throw new ErrorPeticion(404, "Reporte desconocido.");
  const dir = join(carpeta(id), evalId);
  if (!existsSync(join(dir, "resultados.json")))
    throw new ErrorPeticion(404, "Evaluación desconocida.");
  const corridas: Corrida[] = leer(dir, "resultados.json");
  const reporte = corridas
    .flatMap((c) => c.reports)
    .find((r) => r.sha256 === hash);
  if (!reporte || !/^[a-zA-Z0-9._-]+$/.test(reporte.name))
    throw new ErrorPeticion(404, "Reporte desconocido.");
  // Los cálculos pueden agrupar sus salidas en subcarpetas de una misma evaluación.
  const entradas = readdirSync(dir, { withFileTypes: true, recursive: true });
  for (const e of entradas) {
    if (!e.isFile() || e.name !== reporte.name) continue;
    const bytes = readFileSync(join(e.parentPath, e.name));
    if (sha256(bytes) === hash) return { nombre: e.name, bytes };
  }
  throw new ErrorPeticion(
    409,
    "Los bytes disponibles no coinciden con el hash registrado.",
  );
}

async function ejecutar(id: string): Promise<Corrida[]> {
  const dir = carpeta(id);
  const r = leer(dir, "revision.json");
  const diseno: Diseno = leer(dir, "diseno.json");
  const reglas: ReglasProyecto = leer(dir, "reglas.json");
  const evalId = "eval-" + randomUUID();
  const salida = join(dir, evalId);
  const ctx = (motor: string): ContextoCorrida => ({
    runId: evalId + "-" + motor,
    projectId: r.projectId,
    revisionId: id,
    dir: join(salida, motor),
    designHash: r.designHash,
    isSampleData: r.isSampleData,
  });
  const drc = await ejecutarDrc(
    {
      pcb: readFileSync(join(dir, "board.kicad_pcb"), "utf8"),
      pro: readFileSync(join(dir, "board.kicad_pro"), "utf8"),
      dru: null,
      generada: true,
    },
    ctx("kicad"),
  );
  drc.coverage.notChecked.push(
    ...reglas.kicadSinDato.map((x) => "Sin mínimo de fabricante para " + x),
  );
  drc.supuestos.push(
    "Perfil geométrico de referencia: " +
      (reglas.fabricacion?.servicio ?? "sin perfil de fabricante"),
  );
  const encaje = probarEncaje(diseno, reglas, ctx("encaje"));
  const operacion = comprobarOperacion(diseno, reglas, ctx("operacion"));
  const expansion = expansionEspesor(
    diseno,
    leer(dir, "material.json"),
    reglas,
    ctx("expansion"),
  );
  const calc = [encaje, ...operacion, expansion];
  const entradas = ["diseno.json", "reglas.json", "material.json"].map(
    (name) => {
      const bytes = readFileSync(join(dir, name));
      return { name, bytes: bytes.length, sha256: sha256(bytes) };
    },
  );
  // Los límites de aceptación del encapsulado y de la cavidad también son reglas.
  // La tensión aplicada, la posición y el material elegido son variables del diseño.
  for (const c of calc) {
    c.inputs = entradas;
    if (c.checkType === "encaje") {
      c.rulesHash = hashJson([
        reglas.rulesHash,
        diseno.envolvente.interior,
        diseno.envolvente.holgura_min_mm,
      ]);
    } else if (
      c.checkType === "termico_union" ||
      c.checkType === "punto_operacion"
    ) {
      c.rulesHash = hashJson([
        reglas.rulesHash,
        diseno.componentes.map((comp) => ({
          ref: comp.ref,
          limites:
            c.checkType === "termico_union"
              ? comp.termico.tj_max_C
              : comp.limites,
        })),
      ]);
    }
  }
  const erc = noEjecutada(
    corridaBase(ctx("erc"), "sch_erc", "ERC del esquema", "simulable", null),
    "Esta revisión paramétrica carece de esquema eléctrico.",
  );
  erc.coverage.notChecked = ["Conectividad y reglas del esquema."];
  const corridas = [drc, ...calc, erc];
  guardar(salida, "resultados.json", corridas);
  guardar(dir, "." + evalId + ".json", { id: evalId });
  renameSync(join(dir, "." + evalId + ".json"), join(dir, "ultima.json"));
  return corridas;
}

const enCurso = new Map<string, Promise<Corrida[]>>();
export function evaluar(id: string) {
  const activa = enCurso.get(id);
  if (activa) return activa;
  const tarea = ejecutar(id).finally(() => enCurso.delete(id));
  enCurso.set(id, tarea);
  return tarea;
}
