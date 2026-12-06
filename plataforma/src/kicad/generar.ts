import type { Diseno } from "../modelo/tipos.ts";
import { padsLocales, puntosConexion, tamanoPlanta } from "../modelo/geometria.ts";
import { uuidFrom } from "../util/hash.ts";

/** Desplazamiento de la placa dentro de la hoja de KiCad. Las posiciones del reporte se restan con esto. */
export const ORIGEN_KICAD = { x: 100, y: 100 };

/** Reglas de diseño que se escriben en el `.kicad_pro` generado. Salen del servicio de fabricación del proyecto. */
export type ReglasKicad = {
  min_clearance: number;
  min_track_width: number;
  min_via_diameter: number;
  min_via_annular_width: number;
  min_through_hole_diameter: number;
  min_hole_to_hole: number;
  min_hole_clearance: number;
  min_copper_edge_clearance: number;
};

const n = (v: number) => String(Math.round(v * 1e6) / 1e6);
const q = (s: string) => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';

function capasCobre(capas: number): { id: number; nombre: string }[] {
  const out = [{ id: 0, nombre: "F.Cu" }];
  for (let i = 1; i <= capas - 2; i++) out.push({ id: i, nombre: `In${i}.Cu` });
  out.push({ id: 31, nombre: "B.Cu" });
  return out;
}

export function nombresCapasCobre(capas: number): string[] {
  return capasCobre(Math.max(2, capas)).map((c) => c.nombre);
}

/**
 * Traduce el diseño paramétrico a una placa KiCad. Es determinista: el mismo diseño produce los
 * mismos bytes, y cada objeto lógico conserva su `uuid` entre revisiones.
 */
export function generarKicadPcb(d: Diseno): string {
  const L: string[] = [];
  const cobre = capasCobre(Math.max(2, d.placa.capas));
  const ox = ORIGEN_KICAD.x;
  const oy = ORIGEN_KICAD.y;

  const redes = new Map<string, number>();
  const usar = (nombre: string) => {
    if (!redes.has(nombre)) redes.set(nombre, redes.size + 1);
  };
  for (const r of d.redes) usar(r.nombre);
  for (const c of d.componentes) for (const red of Object.values(c.pines)) usar(red);
  for (const c of d.conexiones) usar(c.red);
  for (const v of d.vias) usar(v.red);

  L.push(`(kicad_pcb (version 20240108) (generator "drc-plataforma") (generator_version "0.1")`);
  L.push(`  (general (thickness ${n(d.placa.espesor_mm)}))`);
  L.push(`  (paper "A4")`);
  L.push(`  (layers`);
  for (const c of cobre) L.push(`    (${c.id} ${q(c.nombre)} signal)`);
  L.push(`    (34 "B.Paste" user)`, `    (35 "F.Paste" user)`, `    (36 "B.SilkS" user)`, `    (37 "F.SilkS" user)`);
  L.push(`    (38 "B.Mask" user)`, `    (39 "F.Mask" user)`, `    (44 "Edge.Cuts" user)`);
  L.push(`    (46 "B.CrtYd" user)`, `    (47 "F.CrtYd" user)`, `    (48 "B.Fab" user)`, `    (49 "F.Fab" user)`);
  L.push(`  )`);
  L.push(`  (setup (pad_to_mask_clearance 0))`);
  L.push(`  (net 0 "")`);
  for (const [nombre, id] of redes) L.push(`  (net ${id} ${q(nombre)})`);

  L.push(
    `  (gr_rect (start ${n(ox)} ${n(oy)}) (end ${n(ox + d.placa.largo_mm)} ${n(oy + d.placa.ancho_mm)}) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts") (uuid ${q(uuidFrom("contorno"))}))`,
  );

  for (const c of d.componentes) {
    const frente = c.lado === "superior";
    const cu = frente ? "F.Cu" : "B.Cu";
    const pre = frente ? "F" : "B";
    const { dx, dy } = tamanoPlanta(c);
    const seed = `comp:${c.ref}`;
    L.push(`  (footprint ${q("DRC:" + c.ref)} (layer ${q(cu)}) (uuid ${q(uuidFrom(seed))}) (at ${n(ox + c.x_mm)} ${n(oy + c.y_mm)})`);
    L.push(
      `    (property "Reference" ${q(c.ref)} (at 0 ${n(-dy / 2 - 0.6)} 0) (layer ${q(pre + ".SilkS")}) (hide yes) (uuid ${q(uuidFrom(seed + ":ref"))}) (effects (font (size 0.5 0.5) (thickness 0.08))))`,
    );
    L.push(
      `    (property "Value" ${q(c.nombre)} (at 0 ${n(dy / 2 + 0.6)} 0) (layer ${q(pre + ".Fab")}) (hide yes) (uuid ${q(uuidFrom(seed + ":val"))}) (effects (font (size 0.5 0.5) (thickness 0.08))))`,
    );
    L.push(`    (attr smd)`);
    // Patio (courtyard) = cuerpo del componente: KiCad detecta solapes entre componentes.
    L.push(
      `    (fp_rect (start ${n(-dx / 2)} ${n(-dy / 2)}) (end ${n(dx / 2)} ${n(dy / 2)}) (stroke (width 0.05) (type solid)) (fill none) (layer ${q(pre + ".CrtYd")}) (uuid ${q(uuidFrom(seed + ":patio"))}))`,
    );
    L.push(
      `    (fp_rect (start ${n(-dx / 2)} ${n(-dy / 2)}) (end ${n(dx / 2)} ${n(dy / 2)}) (stroke (width 0.1) (type solid)) (fill none) (layer ${q(pre + ".Fab")}) (uuid ${q(uuidFrom(seed + ":cuerpo"))}))`,
    );
    for (const p of padsLocales(c)) {
      const lx = c.rot === 90 ? -p.y : p.x;
      const ly = c.rot === 90 ? p.x : p.y;
      const sx = c.rot === 90 ? p.ancho : p.largo;
      const sy = c.rot === 90 ? p.largo : p.ancho;
      const red = c.pines[p.nombre];
      const net = red ? ` (net ${redes.get(red)} ${q(red)})` : "";
      L.push(
        `    (pad ${q(p.nombre)} smd ${p.forma === "circulo" ? "circle" : "rect"} (at ${n(lx)} ${n(ly)}) (size ${n(sx)} ${n(sy)}) (layers ${q(cu)} ${q(pre + ".Paste")} ${q(pre + ".Mask")})${net} (uuid ${q(uuidFrom(`${seed}:pad:${p.nombre}`))}))`,
      );
    }
    L.push(`  )`);
  }

  for (const c of d.conexiones) {
    const pts = puntosConexion(d, c);
    if (!pts) continue;
    for (let i = 1; i < pts.length; i++) {
      L.push(
        `  (segment (start ${n(ox + pts[i - 1][0])} ${n(oy + pts[i - 1][1])}) (end ${n(ox + pts[i][0])} ${n(oy + pts[i][1])}) (width ${n(c.ancho_mm)}) (layer ${q(c.capa)}) (net ${redes.get(c.red)}) (uuid ${q(uuidFrom(`con:${c.id}:${i}`))}))`,
      );
    }
  }

  for (const v of d.vias) {
    L.push(
      `  (via (at ${n(ox + v.x_mm)} ${n(oy + v.y_mm)}) (size ${n(v.diametro_mm)}) (drill ${n(v.taladro_mm)}) (layers "F.Cu" "B.Cu") (net ${redes.get(v.red)}) (uuid ${q(uuidFrom(`via:${v.id}`))}))`,
    );
  }

  L.push(`)`);
  return L.join("\n") + "\n";
}

/**
 * Proyecto KiCad con las reglas de diseño del proyecto. Las comprobaciones sobre bibliotecas de
 * huellas se desactivan porque las huellas se generan desde el diseño y no viven en una
 * biblioteca; KiCad las lista en `ignored_checks` y la corrida las copia a `coverage`.
 */
export function generarKicadPro(reglas: ReglasKicad): string {
  const pro = {
    board: {
      design_settings: {
        rule_severities: {
          lib_footprint_issues: "ignore",
          lib_footprint_mismatch: "ignore",
          silk_overlap: "ignore",
          silk_over_copper: "ignore",
          silk_edge_clearance: "ignore",
          text_height: "ignore",
          text_thickness: "ignore",
        },
        rules: {
          min_clearance: reglas.min_clearance,
          min_connection: 0,
          min_copper_edge_clearance: reglas.min_copper_edge_clearance,
          min_hole_clearance: reglas.min_hole_clearance,
          min_hole_to_hole: reglas.min_hole_to_hole,
          min_through_hole_diameter: reglas.min_through_hole_diameter,
          min_track_width: reglas.min_track_width,
          min_via_annular_width: reglas.min_via_annular_width,
          min_via_diameter: reglas.min_via_diameter,
        },
      },
    },
    meta: { filename: "board.kicad_pro", version: 3 },
    net_settings: {
      classes: [
        {
          name: "Default",
          clearance: reglas.min_clearance,
          track_width: reglas.min_track_width,
          via_diameter: reglas.min_via_diameter,
          via_drill: reglas.min_through_hole_diameter,
        },
      ],
      meta: { version: 4 },
    },
  };
  return JSON.stringify(pro, null, 2) + "\n";
}
