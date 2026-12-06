import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { uuidFrom } from "../util/hash.ts";

// Familia de referencia de baja tensión. Las tres interfaces y el contorno
// permanecen fijos aunque cambie el número de resistencias del brazo superior.
export const ejemplo = {
  superiores_ohm: [1000, 1000, 2000],
  inferior_ohm: 4000,
  valores_permitidos_ohm: [1000, 2000, 4000],
  vin_V: [3.2, 3.4],
  carga_ohm: [100000, 1000000],
  tolerancia_rel: 0.01,
  salida_V: [1.52, 1.73],
  potencia_max_W: 0.05,
  tension_max_resistor_V: 5,
};
export type Ficha = typeof ejemplo;

function positivo(x: unknown) {
  return typeof x === "number" && Number.isFinite(x) && x > 0;
}
export function validarFicha(f: Ficha) {
  if (!f || Object.keys(f).sort().join() !== Object.keys(ejemplo).sort().join())
    throw Error("Usa los campos de la ficha que imprime el comando ejemplo.");
  for (const k of ["vin_V", "carga_ohm", "salida_V"] as const) {
    const a = f[k];
    if (
      !Array.isArray(a) ||
      a.length !== 2 ||
      !a.every(positivo) ||
      a[0] > a[1]
    )
      throw Error("Intervalo positivo [mínimo,máximo] inválido en " + k);
  }
  if (
    f.vin_V[1] > 12 ||
    !Number.isFinite(f.tolerancia_rel) ||
    f.tolerancia_rel < 0 ||
    f.tolerancia_rel >= 1
  )
    throw Error(
      "Esta familia admite hasta 12 V DC y tolerancia relativa entre 0 y 1 (exclusive en 1).",
    );
  if (
    !Array.isArray(f.superiores_ohm) ||
    !f.superiores_ohm.length ||
    f.superiores_ohm.length > 6 ||
    !Array.isArray(f.valores_permitidos_ohm) ||
    !f.valores_permitidos_ohm.every(positivo) ||
    ![...f.superiores_ohm, f.inferior_ohm].every(
      (r) => positivo(r) && f.valores_permitidos_ohm.includes(r),
    ) ||
    !positivo(f.potencia_max_W) ||
    !positivo(f.tension_max_resistor_V)
  )
    throw Error(
      "Revisa los valores permitidos, el brazo de 1–6 resistencias y los límites por pieza.",
    );
}

// La salida es monótona en cada entrada. Para disipación usamos cotas
// conservadoras de I y R (sus extremos no tienen que ser simultáneos).
export function calcular(f: Ficha) {
  const t = f.tolerancia_rel;
  const alto = f.superiores_ohm.reduce((a, b) => a + b, 0);
  const paralelo = (a: number, b: number) => 1 / (1 / a + 1 / b);
  const bajoMin = paralelo(f.inferior_ohm * (1 - t), f.carga_ohm[0]);
  const bajoMax = paralelo(f.inferior_ohm * (1 + t), f.carga_ohm[1]);
  const vmin = (f.vin_V[0] * bajoMin) / (alto * (1 + t) + bajoMin);
  const vmax = (f.vin_V[1] * bajoMax) / (alto * (1 - t) + bajoMax);
  const imax = f.vin_V[1] / (alto * (1 - t) + bajoMin);
  const caidas = [...f.superiores_ohm.map((r) => imax * r * (1 + t)), vmax];
  const potencias = [
    ...f.superiores_ohm.map((r) => imax ** 2 * r * (1 + t)),
    vmax ** 2 / (f.inferior_ohm * (1 - t)),
  ];
  return {
    salida_V: [vmin, vmax],
    corriente_entrada_max_A: imax,
    cotas_caida_V: caidas,
    cotas_potencia_W: potencias,
    dentro:
      vmin >= f.salida_V[0] &&
      vmax <= f.salida_V[1] &&
      caidas.every((v) => v <= f.tension_max_resistor_V) &&
      potencias.every((p) => p <= f.potencia_max_W),
  };
}

const mac = "/Applications/KiCad/KiCad.app/Contents/SharedSupport";
function biblioteca(tipo: "symbols" | "footprints") {
  const opciones = [
    process.env[
      tipo === "symbols" ? "KICAD10_SYMBOL_DIR" : "KICAD10_FOOTPRINT_DIR"
    ],
    join(mac, tipo),
    join("/usr/share/kicad", tipo),
  ];
  const ruta = opciones.find((p) => p && existsSync(p));
  if (!ruta) throw Error("Falta biblioteca KiCad 10 de " + tipo);
  return ruta;
}
const R = { lib: "Device", sym: "R", fp: "Resistor_SMD:R_0805_2012Metric" };
const TP = {
  lib: "Connector",
  sym: "TestPoint",
  fp: "TestPoint:TestPoint_Pad_D1.5mm",
};
function simbolo(p: typeof R) {
  const lib = readFileSync(
    join(biblioteca("symbols"), p.lib + ".kicad_sym"),
    "utf8",
  );
  const m = lib.match(
    new RegExp('^\\t\\(symbol "' + p.sym + '"\\n[\\s\\S]*?^\\t\\)$', "m"),
  );
  if (!m) throw Error("Símbolo de biblioteca incompatible: " + p.sym);
  return m[0].replace('"' + p.sym + '"', '"' + p.lib + ":" + p.sym + '"');
}

const id = (s: string) => uuidFrom("drc-divisor:" + s);
const num = (n: number) => Number(n.toFixed(6));
const fuente = "(effects (font (size 1.27 1.27)))";
export function generar(f: Ficha, dir: string) {
  validarFicha(f);
  const sch: string[] = [],
    pcb: string[] = [];
  const root = id("hoja");
  const n = f.superiores_ohm.length;
  const redes = [
    "VIN",
    ...Array.from({ length: n - 1 }, (_, i) => "N" + (i + 1)),
    "VOUT",
    "GND",
  ];
  const pads: number[][] = redes.map(() => []);
  function pieza(
    ref: string,
    valor: string,
    tipo: typeof R,
    sx: number,
    sy: number,
    ang: number,
    bx: number,
    nets: number[],
  ) {
    sch.push(`(symbol (lib_id "${tipo.lib}:${tipo.sym}") (at ${sx} ${num(sy)} ${ang}) (unit 1)
      (in_bom ${tipo === TP ? "no" : "yes"}) (on_board yes) (uuid "${id(ref)}")
      (property "Reference" "${ref}" (at ${sx + 6} ${num(sy - 1.5)} 0) ${fuente})
      (property "Value" "${valor}" (at ${sx + 6} ${num(sy + 1.5)} 0) ${fuente})
      (property "Footprint" "${tipo.fp}" (at ${sx} ${num(sy)} 0) (effects (font (size 1 1)) (hide yes)))
      (instances (project "board" (path "/${root}" (reference "${ref}") (unit 1)))))`);
    const [lib, nombre] = tipo.fp.split(":");
    let fp = readFileSync(
      join(biblioteca("footprints"), lib + ".pretty", nombre + ".kicad_mod"),
      "utf8",
    )
      .replace(/\r\n/g, "\n")
      .replace(/^\s*\((version|generator|generator_version) [^\n]*\)\s*$/gm, "")
      .replaceAll(
        /\(uuid "([^"]+)"\)/g,
        (_, u) => `(uuid "${id(ref + ":" + u)}")`,
      )
      .replace(`(footprint "${nombre}"`, `(footprint "${tipo.fp}"`)
      .replace(
        '(layer "F.Cu")',
        `(layer "F.Cu") (at ${num(bx)} 80) (uuid "${id("fp:" + ref)}") (path "/${id(ref)}") (sheetname "/") (sheetfile "board.kicad_sch")`,
      )
      .replace(
        '(property "Reference" "REF**"',
        `(property "Reference" "${ref}"`,
      )
      .replace(`(property "Value" "${nombre}"`, `(property "Value" "${valor}"`);
    let cuenta = 0;
    fp = fp.replace(
      /(\(pad "(\d+)" [^\n]+\n\s*\(at ([\d.\-]+) 0\))/g,
      (all, _s, pin, dx) => {
        const net = nets[Number(pin) - 1];
        if (net === undefined) throw Error("Pad inesperado en " + tipo.fp);
        cuenta++;
        pads[net].push(num(bx + Number(dx)));
        return all + ` (net ${net + 1} "/${redes[net]}") (pintype "passive")`;
      },
    );
    if (cuenta !== nets.length)
      throw Error("Geometría de pads incompatible: " + tipo.fp);
    pcb.push(fp);
  }
  function cable(x1: number, y1: number, x2: number, y2: number) {
    sch.push(
      `(wire (pts (xy ${x1} ${num(y1)}) (xy ${x2} ${num(y2)})) (stroke (width 0) (type default)) (uuid "${id("wire:" + x1 + ":" + num(y1) + ":" + x2 + ":" + num(y2))}"))`,
    );
  }
  function etiqueta(i: number, y: number) {
    sch.push(
      `(label "${redes[i]}" (at 60.96 ${num(y)} 0) (effects (font (size 1 1)) (justify left bottom)) (uuid "${id("label:" + redes[i])}"))`,
    );
  }
  pieza("TP1", "VIN", TP, 60.96, 25.4, 0, 104, [0]);
  let anterior = 25.4;
  [...f.superiores_ohm, f.inferior_ohm].forEach((ohm, i) => {
    const y = 38.1 + i * 15.24,
      tapa = y - 3.81;
    const ref = i === n ? "R9" : "R" + (i + 1);
    pieza(
      ref,
      String(ohm),
      R,
      60.96,
      y,
      0,
      i === n ? 151 : 110 + (i * 36) / n,
      [i, i + 1],
    );
    const medio = num((anterior + tapa) / 2);
    // Todas las uniones de la hoja caen en la cuadrícula de 1,27 mm.
    const empalme = num(Math.round(medio / 1.27) * 1.27);
    cable(60.96, anterior, 60.96, empalme);
    cable(60.96, empalme, 60.96, tapa);
    etiqueta(i, empalme);
    if (i === n) {
      cable(40.64, empalme, 60.96, empalme);
      sch.push(
        `(junction (at 60.96 ${empalme}) (diameter 0) (color 0 0 0 0) (uuid "${id("j")}"))`,
      );
      pieza("TP2", "VOUT", TP, 40.64, empalme, 0, 146, [i]);
    }
    anterior = y + 3.81;
  });
  cable(60.96, anterior, 60.96, anterior + 5.08);
  etiqueta(n + 1, anterior + 5.08);
  pieza("TP3", "GND", TP, 60.96, anterior + 5.08, 180, 156, [n + 1]);
  pads.forEach((xs, i) => {
    xs.sort((a, b) => a - b);
    for (let j = 1; j < xs.length; j++)
      pcb.push(
        `(segment (start ${xs[j - 1]} 80) (end ${xs[j]} 80) (width 0.3) (layer "F.Cu") (net ${i + 1}) (uuid "${id("pista:" + redes[i] + ":" + j)}"))`,
      );
  });
  const put = (p: string, s: string) =>
    writeFileSync(join(dir, p), s + "\n", { flag: "wx" });
  put(
    "board.kicad_sch",
    `(kicad_sch (version 20260101) (generator "drc") (uuid "${root}") (paper "A4")
    (lib_symbols ${simbolo(R)} ${simbolo(TP)}) ${sch.join("\n")} (sheet_instances (path "/" (page "1"))))`,
  );
  put(
    "board.kicad_pcb",
    `(kicad_pcb (version 20260206) (generator "drc") (general (thickness 1.6))
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (35 "F.Paste" user) (37 "F.SilkS" user) (39 "F.Mask" user) (44 "Edge.Cuts" user) (47 "F.CrtYd" user) (49 "F.Fab" user))
    (setup (pad_to_mask_clearance 0)) (net 0 "") ${redes.map((s, i) => `(net ${i + 1} "/${s}")`).join("\n")}
    (gr_rect (start 100 76) (end 160 84) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts") (uuid "${id("contorno")}"))
    ${pcb.join("\n")})`,
  );
  put(
    "board.kicad_pro",
    JSON.stringify(
      {
        meta: { filename: "board.kicad_pro", version: 1 },
        board: {
          design_settings: {
            rules: { min_clearance: 0.2, min_track_width: 0.25 },
          },
        },
      },
      null,
      2,
    ),
  );
  for (const [table, key, names, extension] of [
    ["sym", "SYMBOL", ["Device", "Connector"], ".kicad_sym"],
    ["fp", "FOOTPRINT", ["Resistor_SMD", "TestPoint"], ".pretty"],
  ] as const) {
    put(
      table + "-lib-table",
      `(${table}_lib_table (version 7) ${names.map((s) => `(lib (name "${s}") (type "KiCad") (uri "${"${KICAD10_" + key + "_DIR}"}/${s}${extension}") (options "") (descr ""))`).join("\n")})`,
    );
  }
  put("ficha.json", JSON.stringify(f, null, 2));
}
