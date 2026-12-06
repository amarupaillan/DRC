import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { dirConocimiento } from "../rutas.ts";
import type { Citado, Fuente, Nivel } from "../modelo/tipos.ts";

/* ---------------------------- Datos citados ---------------------------- */

export type Material = {
  id: string;
  nombre: string;
  categoria: string;
  usos: string[];
  propiedades: Record<string, Citado>;
  notas: string;
};

export type EncapsuladoLib = {
  id: string;
  tipo: string;
  pines?: number;
  largo_mm?: Citado;
  ancho_mm?: Citado;
  alto_mm?: Citado;
  paso_mm?: Citado;
  theta_ja_C_W?: Citado;
  theta_jb_C_W?: Citado;
  theta_jc_C_W?: Citado;
  [k: string]: unknown;
};

export type ConsumoLib = {
  nombre: string;
  descripcion: string;
  corriente_mA?: Citado;
  tension_V?: Citado;
  potencia_mW?: Citado;
};

export type PuntoOperacionLib = { nombre: string; vcore_V?: Citado; f_max_MHz?: Citado };

export type ComponenteLib = {
  id: string;
  nombre: string;
  fabricante: string;
  tipo: string;
  descripcion: string;
  hoja_datos: { titulo: string; revision?: string; url: string; consultado?: string };
  encapsulados: EncapsuladoLib[];
  termico: { tj_max_C?: Citado; ta_min_C?: Citado; ta_max_C?: Citado };
  electrico: {
    vdd_min_V?: Citado;
    vdd_max_V?: Citado;
    puntos_operacion?: PuntoOperacionLib[];
    consumo?: ConsumoLib[];
    capacidad_mAh?: Citado;
    tension_nominal_V?: Citado;
    energia_Wh?: Citado;
    [k: string]: unknown;
  };
  notas: string;
};

export type ServicioFab = {
  id: string;
  proveedor: string;
  servicio: string;
  tecnologia: string;
  url: string;
  consultado: string;
  capacidades: Record<string, Citado>;
  notas: string;
};

export type PruebaCatalogo = {
  id: string;
  disciplina: string;
  objetivo: string;
  nivel: string;
  estado: string;
  herramienta: unknown;
  procedimiento: unknown;
  esperado: unknown;
  tolerancia: unknown;
  limitaciones: unknown;
  datos_faltantes: unknown;
  evidencia: unknown;
  fuentes: unknown;
  [k: string]: unknown;
};

export type Seccion = {
  /** `<archivo>#<n>` */
  id: string;
  archivo: string;
  articulo: string;
  titulo: string;
  texto: string;
  temas: string[];
};

export type Articulo = {
  id: string;
  archivo: string;
  titulo: string;
  resumen: string;
  temas: string[];
  actualizado: string | null;
  secciones: Seccion[];
};

export type Conocimiento = {
  dir: string;
  materiales: Material[];
  componentes: ComponenteLib[];
  fabricacion: ServicioFab[];
  articulos: Articulo[];
  pruebas: PruebaCatalogo[];
  avisos: string[];
};

const NIVELES: Nivel[] = ["normativo", "fabricante", "referencia", "heuristica", "requisito", "derivado"];

/** Un valor citado es utilizable como dato si trae número, nivel y, salvo requisito o derivado, fuente con url. */
export function esCitadoValido(c: unknown): c is Citado {
  if (!c || typeof c !== "object") return false;
  const v = c as Citado;
  if (typeof v.valor !== "number" || !Number.isFinite(v.valor)) return false;
  if (!NIVELES.includes(v.nivel)) return false;
  if (v.nivel === "requisito" || v.nivel === "derivado") return true;
  return !!v.fuente && typeof v.fuente.url === "string" && v.fuente.url.length > 0;
}

function leerJson(ruta: string, avisos: string[]): any | null {
  if (!existsSync(ruta)) {
    avisos.push(`Falta ${ruta}`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(ruta, "utf8"));
  } catch (e) {
    avisos.push(`No se pudo leer ${ruta}: ${(e as Error).message}`);
    return null;
  }
}

function soloCitados(obj: Record<string, unknown> | undefined, donde: string, avisos: string[]): Record<string, Citado> {
  const out: Record<string, Citado> = {};
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (esCitadoValido(v)) out[k] = v;
    else avisos.push(`${donde}.${k}: valor sin fuente o mal formado; no se usa`);
  }
  return out;
}

function limpiarCitadosDe<T extends Record<string, unknown>>(obj: T | undefined, donde: string, avisos: string[]): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (v && typeof v === "object" && !Array.isArray(v) && "valor" in (v as object)) {
      if (esCitadoValido(v)) out[k] = v;
      else avisos.push(`${donde}.${k}: valor sin fuente o mal formado; no se usa`);
    } else out[k] = v;
  }
  return out as T;
}

/* ---------------------------- Artículos ---------------------------- */

function parsearMetadatos(texto: string): { meta: Record<string, string | string[]>; cuerpo: string } {
  if (!texto.startsWith("---")) return { meta: {}, cuerpo: texto };
  const fin = texto.indexOf("\n---", 3);
  if (fin < 0) return { meta: {}, cuerpo: texto };
  const meta: Record<string, string | string[]> = {};
  for (const linea of texto.slice(3, fin).split("\n")) {
    const m = /^([A-Za-z_]+):\s*(.*)$/.exec(linea.trim());
    if (!m) continue;
    const valor = m[2].trim();
    if (valor.startsWith("[") && valor.endsWith("]")) {
      meta[m[1]] = valor
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    } else meta[m[1]] = valor.replace(/^["']|["']$/g, "");
  }
  return { meta, cuerpo: texto.slice(fin + 4).replace(/^\n+/, "") };
}

function listarMd(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const nombre of readdirSync(d).sort()) {
      if (nombre.startsWith(".") || nombre === "__pycache__" || nombre === "node_modules") continue;
      const p = join(d, nombre);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (nombre.endsWith(".md")) out.push(p);
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

function parsearArticulo(ruta: string, raiz: string): Articulo {
  const archivo = relative(raiz, ruta).split("\\").join("/");
  const { meta, cuerpo } = parsearMetadatos(readFileSync(ruta, "utf8"));
  const lineas = cuerpo.split("\n");
  const h1 = lineas.find((l) => l.startsWith("# "));
  const titulo = (meta.titulo as string) || (h1 ? h1.slice(2).trim() : archivo);
  const temas = Array.isArray(meta.temas) ? meta.temas : [];
  const id = (meta.id as string) || archivo.replace(/\.md$/, "").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase();
  const secciones: Seccion[] = [];
  let actualTitulo = titulo;
  let buffer: string[] = [];
  const cerrar = () => {
    const texto = buffer.join("\n").trim();
    if (texto.length > 0) {
      secciones.push({
        id: `${archivo}#${secciones.length + 1}`,
        archivo,
        articulo: titulo,
        titulo: actualTitulo,
        texto,
        temas,
      });
    }
    buffer = [];
  };
  for (const l of lineas) {
    if (/^#{1,3} /.test(l)) {
      cerrar();
      actualTitulo = l.replace(/^#+ /, "").trim();
    } else buffer.push(l);
  }
  cerrar();
  const primerParrafo = secciones[0]?.texto.split("\n\n")[0] ?? "";
  return {
    id,
    archivo,
    titulo,
    resumen: (meta.resumen as string) || primerParrafo.slice(0, 280),
    temas,
    actualizado: (meta.actualizado as string) || null,
    secciones,
  };
}

/* ---------------------------- Carga ---------------------------- */

let cache: { clave: string; valor: Conocimiento } | null = null;

/**
 * Huella de la biblioteca para la caché: la identidad de cada archivo (ruta, tamaño, fecha de modificación,
 * ctime e inode). Contar archivos y tomar la fecha máxima no basta: reemplazar un artículo conservando su
 * fecha dejaba la caché vieja (#44). El ctime cambia con cualquier escritura y no se puede fijar a mano.
 */
function huellaDir(dir: string): string {
  const h = createHash("sha256");
  let n = 0;
  const walk = (d: string) => {
    if (!existsSync(d)) return;
    for (const nombre of readdirSync(d).sort()) {
      if (nombre.startsWith(".") || nombre === "__pycache__") continue;
      const p = join(d, nombre);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (/\.(md|json)$/.test(nombre)) {
        n++;
        h.update(`${relative(dir, p)}|${st.size}|${st.mtimeMs}|${st.ctimeMs}|${st.ino}\n`);
      }
    }
  };
  walk(dir);
  return `${dir}|${n}|${h.digest("hex")}`;
}

export function cargarConocimiento(dir: string = dirConocimiento()): Conocimiento {
  const clave = huellaDir(dir);
  if (cache && cache.clave === clave) return cache.valor;
  const avisos: string[] = [];

  const mats = leerJson(join(dir, "datos", "materiales.json"), avisos);
  const materiales: Material[] = (mats?.materiales ?? []).map((m: any) => ({
    id: String(m.id),
    nombre: String(m.nombre ?? m.id),
    categoria: String(m.categoria ?? ""),
    usos: Array.isArray(m.usos) ? m.usos : [],
    propiedades: soloCitados(m.propiedades, `materiales.${m.id}`, avisos),
    notas: String(m.notas ?? ""),
  }));

  const comps = leerJson(join(dir, "datos", "componentes.json"), avisos);
  const componentes: ComponenteLib[] = (comps?.componentes ?? []).map((c: any) => {
    const donde = `componentes.${c.id}`;
    const electrico = limpiarCitadosDe(c.electrico ?? {}, `${donde}.electrico`, avisos) as ComponenteLib["electrico"];
    electrico.puntos_operacion = (c.electrico?.puntos_operacion ?? []).map((p: any) =>
      limpiarCitadosDe(p, `${donde}.puntos_operacion.${p.nombre}`, avisos),
    );
    electrico.consumo = (c.electrico?.consumo ?? []).map((p: any) =>
      limpiarCitadosDe(p, `${donde}.consumo.${p.nombre}`, avisos),
    );
    return {
      id: String(c.id),
      nombre: String(c.nombre ?? c.id),
      fabricante: String(c.fabricante ?? ""),
      tipo: String(c.tipo ?? ""),
      descripcion: String(c.descripcion ?? ""),
      hoja_datos: c.hoja_datos ?? { titulo: "", url: "" },
      encapsulados: (c.encapsulados ?? []).map((e: any) =>
        limpiarCitadosDe(e, `${donde}.encapsulados.${e.id}`, avisos),
      ),
      termico: limpiarCitadosDe(c.termico ?? {}, `${donde}.termico`, avisos),
      electrico,
      notas: String(c.notas ?? ""),
    };
  });

  const fab = leerJson(join(dir, "datos", "fabricacion.json"), avisos);
  const fabricacion: ServicioFab[] = (fab?.servicios ?? []).map((s: any) => ({
    id: String(s.id),
    proveedor: String(s.proveedor ?? ""),
    servicio: String(s.servicio ?? ""),
    tecnologia: String(s.tecnologia ?? ""),
    url: String(s.url ?? ""),
    consultado: String(s.consultado ?? ""),
    capacidades: soloCitados(s.capacidades, `fabricacion.${s.id}`, avisos),
    notas: String(s.notas ?? ""),
  }));

  const cat = leerJson(join(dir, "tests", "catalog.json"), avisos);
  const pruebas: PruebaCatalogo[] = Array.isArray(cat?.tests) ? cat.tests : [];

  const articulos = listarMd(dir)
    .filter((p) => !p.endsWith("ESQUEMA.md"))
    .map((p) => parsearArticulo(p, dir));

  const valor: Conocimiento = { dir, materiales, componentes, fabricacion, articulos, pruebas, avisos };
  cache = { clave, valor };
  return valor;
}

/* ---------------------------- Accesos ---------------------------- */

export function buscarMaterial(k: Conocimiento, id: string): Material | null {
  return k.materiales.find((m) => m.id === id) ?? null;
}

export function propiedad(k: Conocimiento, materialId: string, clave: string): Citado | null {
  return buscarMaterial(k, materialId)?.propiedades[clave] ?? null;
}

/** Conductividad en el plano: la anisótropa si existe, si no la isótropa. */
export function kPlano(k: Conocimiento, materialId: string): Citado | null {
  return propiedad(k, materialId, "conductividad_termica_plano_W_mK") ?? propiedad(k, materialId, "conductividad_termica_W_mK");
}

/** Conductividad a través del espesor: la anisótropa si existe, si no la isótropa. */
export function kEspesor(k: Conocimiento, materialId: string): Citado | null {
  return propiedad(k, materialId, "conductividad_termica_espesor_W_mK") ?? propiedad(k, materialId, "conductividad_termica_W_mK");
}

export function cteXY(k: Conocimiento, materialId: string): Citado | null {
  return propiedad(k, materialId, "cte_xy_ppm_K") ?? propiedad(k, materialId, "cte_ppm_K");
}

export function buscarComponente(k: Conocimiento, id: string): ComponenteLib | null {
  return k.componentes.find((c) => c.id === id) ?? null;
}

export function buscarServicioFab(k: Conocimiento, id: string): ServicioFab | null {
  return k.fabricacion.find((s) => s.id === id) ?? null;
}

export function textoFuente(f: Fuente | null | undefined): string {
  if (!f) return "sin fuente";
  return `${f.titulo}${f.ubicacion ? ", " + f.ubicacion : ""} (${f.url})`;
}
