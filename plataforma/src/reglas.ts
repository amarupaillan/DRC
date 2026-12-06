import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Conocimiento, ServicioFab } from "./conocimiento/cargar.ts";
import { buscarServicioFab } from "./conocimiento/cargar.ts";
import type { ReglasKicad } from "./kicad/generar.ts";
import type { Fuente, Nivel } from "./modelo/tipos.ts";
import { dirReglas } from "./rutas.ts";
import { hashJson } from "./util/hash.ts";

export type Regla = {
  id: string;
  /** Prueba que usa la regla. */
  prueba: string;
  parametro: string;
  valor: number;
  unidad: string;
  nivel: Nivel;
  fuente: Fuente | null;
  descripcion: string;
};

export type PaqueteReglas = { id: string; nombre: string; version: number; descripcion: string; reglas: Regla[] };

export type ConfigReglas = { paquetes: string[]; fabricacion: string | null };

export type ReglasProyecto = {
  config: ConfigReglas;
  paquetes: PaqueteReglas[];
  fabricacion: ServicioFab | null;
  kicad: ReglasKicad;
  /** Reglas de placa que el fabricante no publica: quedan en 0 y se declaran como no comprobadas. */
  kicadSinDato: string[];
  /** Huella de todas las reglas activas. Cambiar una regla cambia la huella (RU-17). */
  rulesHash: string;
  avisos: string[];
};

export function listarPaquetes(dir: string = dirReglas()): PaqueteReglas[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as PaqueteReglas);
}

const MAPA_KICAD: [keyof ReglasKicad, string, string][] = [
  ["min_clearance", "separacion_min_mm", "separación mínima entre cobre"],
  ["min_track_width", "ancho_pista_min_mm", "ancho mínimo de pista"],
  ["min_through_hole_diameter", "taladro_min_mm", "taladro mínimo"],
  ["min_via_annular_width", "anillo_anular_min_mm", "anillo anular mínimo"],
  ["min_via_diameter", "diametro_via_min_mm", "diámetro mínimo de vía"],
  ["min_copper_edge_clearance", "distancia_cobre_borde_min_mm", "distancia mínima cobre-borde"],
  ["min_hole_to_hole", "distancia_taladros_min_mm", "distancia mínima entre taladros"],
  ["min_hole_clearance", "distancia_taladro_cobre_min_mm", "distancia mínima taladro-cobre"],
];

export function resolverReglas(k: Conocimiento, config: ConfigReglas, dir: string = dirReglas()): ReglasProyecto {
  const avisos: string[] = [];
  const todos = listarPaquetes(dir);
  const paquetes: PaqueteReglas[] = [];
  for (const id of config.paquetes) {
    const p = todos.find((x) => x.id === id);
    if (p) paquetes.push(p);
    else avisos.push(`Paquete de reglas «${id}» no existe en ${dir}`);
  }
  const fabricacion = config.fabricacion ? buscarServicioFab(k, config.fabricacion) : null;
  if (config.fabricacion && !fabricacion) avisos.push(`Servicio de fabricación «${config.fabricacion}» no existe en knowledge/datos/fabricacion.json`);

  const kicad: ReglasKicad = {
    min_clearance: 0,
    min_track_width: 0,
    min_via_diameter: 0,
    min_via_annular_width: 0,
    min_through_hole_diameter: 0,
    min_hole_to_hole: 0,
    min_hole_clearance: 0,
    min_copper_edge_clearance: 0,
  };
  const kicadSinDato: string[] = [];
  for (const [clave, capacidad, nombre] of MAPA_KICAD) {
    const c = fabricacion?.capacidades[capacidad];
    if (c) kicad[clave] = c.valor;
    else kicadSinDato.push(nombre);
  }
  // Si el fabricante no publica el diámetro de vía pero sí taladro y anillo, se deriva.
  if (kicad.min_via_diameter === 0 && kicad.min_through_hole_diameter > 0 && kicad.min_via_annular_width > 0) {
    kicad.min_via_diameter = Math.round((kicad.min_through_hole_diameter + 2 * kicad.min_via_annular_width) * 1e4) / 1e4;
    const i = kicadSinDato.indexOf("diámetro mínimo de vía");
    if (i >= 0) kicadSinDato.splice(i, 1);
  }

  const rulesHash = hashJson({
    recipe: "drc.reglas.v1",
    paquetes: paquetes.map((p) => ({ id: p.id, version: p.version, reglas: p.reglas.map((r) => ({ id: r.id, parametro: r.parametro, valor: r.valor, unidad: r.unidad })) })),
    fabricacion: fabricacion ? { id: fabricacion.id, capacidades: Object.fromEntries(Object.entries(fabricacion.capacidades).map(([c, v]) => [c, v.valor])) } : null,
    kicad,
  });
  return { config, paquetes, fabricacion, kicad, kicadSinDato, rulesHash, avisos };
}

export function regla(r: ReglasProyecto, parametro: string): Regla | null {
  for (const p of r.paquetes) {
    const x = p.reglas.find((y) => y.parametro === parametro);
    if (x) return x;
  }
  return null;
}

export function todasLasReglas(r: ReglasProyecto): Regla[] {
  return r.paquetes.flatMap((p) => p.reglas);
}
