import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { construirEscena } from "../src/kicad/escena3d.ts";
import { construirInventario } from "../src/kicad/inventario.ts";

const leer = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("una placa sin modelos 3D declarados igual levanta contorno y componentes", () => {
  const placa = `(kicad_pcb (version 20240108) (general (thickness 1.6))
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (gr_rect (start 0 0) (end 30 20) (layer "Edge.Cuts") (stroke (width 0.1)))
    (footprint "Resistor_SMD:R_0402_1005Metric" (layer "F.Cu") (at 10 10 90)
      (property "Reference" "R1")
      (pad "1" smd roundrect (at -0.5 0 90) (size 0.6 0.6) (layers "F.Cu" "F.Mask") (roundrect_rratio 0.25))
      (pad "2" smd roundrect (at 0.5 0 90) (size 0.6 0.6) (layers "F.Cu" "F.Mask") (roundrect_rratio 0.25)))
    (footprint "MountingHole:MountingHole_3.2mm_M3" (layer "F.Cu") (at 3 3)
      (pad "" np_thru_hole circle (at 0 0) (size 3.2 3.2) (drill 3.2) (layers "*.Cu" "*.Mask"))))`;
  const e = construirEscena(placa, "mínima");
  assert.deepEqual(e.bbox, [0, 0, 30, 20]);
  assert.deepEqual(e.componentes.map((c) => [c.ref, c.clase, c.lado]), [["R1", "resistencia", "F"]]);
  assert.equal(e.componentes[0].terminales.length, 8, "dos terminales metálicos");
  assert.deepEqual(e.agujeros, [3, 3, 3.2], "el agujero de montaje se recorta en la placa");
  assert.equal(e.caras.F.pads.filter((p) => p.abierto).length, 2);
});

test("la CM4 IO de referencia conserva tamaño, módulo y conectores altos", () => {
  const placa = leer("pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb");
  const e = construirEscena(placa, "CM4 IO");
  const inventario = construirInventario(placa);
  const porId = new Map(inventario.componentes.map((c) => [c.id, c]));
  for (const c of e.componentes) assert.equal(porId.get(c.id)?.referencia, c.ref || null);
  assert.ok(inventario.componentes.some((c) => c.hoja?.includes("RTC")));
  assert.deepEqual([e.bbox[2] - e.bbox[0], e.bbox[3] - e.bbox[1]], [160, 90]);
  const modulo = e.componentes.find((c) => c.clase === "modulo");
  assert.deepEqual([modulo?.w, modulo?.h, modulo?.z0], [40, 55, 1.5]);
  assert.ok(e.componentes.some((c) => c.ref === "U3" && c.alto > 10), "RJ45");
  assert.equal(e.componentes.some((c) => /MountingHole/.test(c.huella)), false);
});

test("un archivo que no es una placa se rechaza con un mensaje claro", () => {
  assert.throws(() => construirEscena("(kicad_sch)", "x"), /No es un archivo \.kicad_pcb/);
});

test("las aperturas respetan cara y margen y las piezas conservan el ID canónico", () => {
  const placa = `(kicad_pcb (version 20240108)
    (setup (pad_to_mask_clearance 0.1))
    (gr_rect (start 0 0) (end 30 20) (layer "Edge.Cuts"))
    (footprint "Capacitor_SMD:C_0603_1608Metric" (layer "B.Cu") (at 12 10 90)
      (uuid AA819C4D-A2AC-443B-BF8A-27DC1D74EE31)
      (property "Reference" "C1" (at 1 0 90) (layer "B.Silkscreen") (effects (font (size 1 1))))
      (solder_mask_margin 0.2)
      (pad "1" smd rect (at -1 0 90) (size 1 2) (layers "B.Cu" "B.Mask") (solder_mask_margin -0.1))
      (pad "2" smd rect (at 1 0 90) (size 1 2) (layers "B.Cu" "F.Mask")))
    (footprint "MountingHole" (layer "F.Cu") (at 2 3)
      (pad "" np_thru_hole circle (at 0 0) (size 2 2) (drill 1) (layers "*.Cu" "*.Mask"))))`;
  const e = construirEscena(placa, "máscara");
  assert.equal(e.componentes[0].id, construirInventario(placa).componentes[0].id);
  assert.deepEqual(e.componentes[0].origen, [12, 10]);
  assert.deepEqual(e.caras.B.textos.map((t) => t.t), ["C1"]);
  assert.deepEqual(e.caras.B.pads.map((p) => p.abierto), [true, false]);
  assert.equal(e.caras.F.pads.length, 0);
  assert.deepEqual(e.caras.B.aperturas.map((p) => [p.x, p.y, p.w, p.h]), [[12, 11, 0.8, 1.8], [2, 3, 2.2, 2.2]]);
  assert.deepEqual(e.caras.F.aperturas.map((p) => [p.x, p.y, p.w, p.h]), [[12, 9, 1.4, 2.4], [2, 3, 2.2, 2.2]]);
});
