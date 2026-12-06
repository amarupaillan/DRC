import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { construirInventario, VERSION_INVENTARIO } from "../src/kicad/inventario.ts";

const cm4 = new URL("../../pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb", import.meta.url);
const uuidHuella = "8d85f938-5cff-48b6-b85c-db58903bb475";
const uuidPad = "1221f253-8cd9-4d56-9ace-4f3717117b55";

function placa(elementos: string) {
  return `(kicad_pcb (version 20250114) (generator pcbnew)
    (layers
      (0 "F.Cu" signal)
      (1 "In1.Cu" power "Plano interno")
      (31 "B.Cu" signal)
      (38 "B.Mask" user)
      (39 "F.Mask" user)
      (42 "Eco1.User" user "Mecánica de prueba")
      (44 "Edge.Cuts" user))
    (net 0 "")
    (net 1 "GND")
    ${elementos})`;
}

const huellaUuid = `(footprint "Test:Conector" (layer "B.Cu") (at 20 10 90)
  (uuid "${uuidHuella}") (property "Reference" "J1") (property "Value" "IN")
  (pad "1" thru_hole circle (at 2 0) (size 2 2) (drill 1)
    (layers "*.Cu" "*.Mask") (net 1 "GND") (uuid "${uuidPad}"))
  (pad "" np_thru_hole circle (at 0 1) (size 1 1) (drill 1)
    (layers "*.Cu" "*.Mask")))`;

test("CM4 IO conserva todas las huellas y pads con IDs únicos y redes trazables", () => {
  const inventario = construirInventario(readFileSync(cm4, "utf8"));
  assert.equal(inventario.version, VERSION_INVENTARIO);
  assert.equal(inventario.componentes.length, 151);
  const pads = inventario.componentes.flatMap((c) => c.pads);
  assert.equal(pads.length, 944);
  assert.ok(inventario.componentes.some((c) => c.referencia === "U3"));
  assert.equal(new Set(inventario.componentes.map((c) => c.id)).size, inventario.componentes.length);
  assert.equal(new Set(pads.map((p) => p.id)).size, pads.length);
  const porId = new Map(pads.map((p) => [p.id, p]));
  const redPorNombre = new Map(inventario.redes.map((r) => [r.nombre, new Set(r.padIds)]));
  for (const { nombre, padIds } of inventario.redes) {
    assert.equal(new Set(padIds).size, padIds.length);
    for (const id of padIds) assert.equal(porId.get(id)?.red, nombre);
  }
  for (const pad of pads) {
    if (pad.red !== null) assert.ok(redPorNombre.get(pad.red)?.has(pad.id), `${pad.id} no figura en ${pad.red}`);
  }
});

test("mantiene el UUID de la pieza y su pad al cambiar posición y valor", () => {
  const original = construirInventario(placa(huellaUuid)).componentes[0];
  const editada = construirInventario(placa(huellaUuid
    .replace("(at 20 10 90)", "(at 30 16 0)")
    .replace('"Value" "IN"', '"Value" "AUX"'))).componentes[0];

  assert.equal(original.uuid, uuidHuella);
  assert.equal(original.pads[0].uuid, uuidPad);
  assert.equal(original.id, editada.id);
  assert.equal(original.pads[0].id, editada.pads[0].id);
  assert.deepEqual([original.x, original.y, original.giro], [20, 10, 90]);
  assert.deepEqual([original.pads[0].x, original.pads[0].y], [20, 8]);
  assert.deepEqual([editada.x, editada.y, editada.valor], [30, 16, "AUX"]);
  assert.deepEqual([editada.pads[0].x, editada.pads[0].y], [32, 16]);
});

test("conserva huellas con referencia duplicada y usa IDs legados deterministas", () => {
  const antigua = `(module "Test:R" (layer "F.Cu") (at 4 5)
    (fp_text reference "R1") (fp_text value "100R")
    (pad "1" smd rect (at 1 0) (size 1 1) (layers "F.Cu")))`;
  const duplicada = antigua.replace("(at 4 5)", "(at 8 7)");
  const identificada = antigua.replace("(at 4 5)", "(at 4 5) (tstamp 5A0B12EF)")
    .replace('reference "R1"', 'reference "R2"');
  const texto = placa(antigua + duplicada + identificada);
  const inventario = construirInventario(texto);
  const componentes = inventario.componentes;
  assert.deepEqual(componentes.map((c) => c.referencia), ["R1", "R1", "R2"]);
  assert.deepEqual(componentes.map((c) => c.valor), ["100R", "100R", "100R"]);
  assert.equal(new Set(componentes.map((c) => c.id)).size, 3);
  assert.equal(new Set(componentes.map((c) => c.pads[0].id)).size, 3);
  assert.equal(componentes[0].uuid, null);
  assert.equal(componentes[2].uuid?.toLowerCase(), "5a0b12ef");
  assert.deepEqual(construirInventario(texto), inventario);

  const [original] = construirInventario(placa(antigua)).componentes;
  const [movida] = construirInventario(placa(duplicada)).componentes;
  assert.equal(original.id, movida.id);
  assert.equal(original.pads[0].id, movida.pads[0].id);
});

test("enumera capas, pads sin red, pistas, vías y zonas sin inferir conexiones", () => {
  const inventario = construirInventario(placa(`${huellaUuid}
    (segment (start 20 8) (end 22 8) (width 0.25) (layer "B.Cu") (net 1))
    (via (at 22 8) (size 0.65) (drill 0.3) (layers "F.Cu" "B.Cu") (net 1))
    (zone (net 1) (net_name "GND") (layer "In1.Cu")
      (polygon (pts (xy 15 4) (xy 25 4) (xy 25 18) (xy 15 18)))
      (filled_polygon (layer "In1.Cu") (pts (xy 16 5) (xy 24 5) (xy 24 17) (xy 16 17))))
    (zone (net 0) (layer "F.Cu")
      (keepout (tracks not_allowed)) (polygon (pts (xy 1 1) (xy 2 1) (xy 2 2))))`));
  assert.deepEqual(inventario.capas.map((c) => c.nombre), [
    "F.Cu", "In1.Cu", "B.Cu", "B.Mask", "F.Mask", "Eco1.User", "Edge.Cuts",
  ]);
  assert.deepEqual(inventario.capas[1], { id: 1, nombre: "In1.Cu", tipo: "power", alias: "Plano interno" });
  assert.equal(inventario.capas[5].alias, "Mecánica de prueba");
  const [conRed, sinRed] = inventario.componentes[0].pads;
  assert.deepEqual(conRed.capas, ["F.Cu", "In1.Cu", "B.Cu", "B.Mask", "F.Mask"]);
  assert.equal(conRed.red, "GND");
  assert.equal(sinRed.red, null);
  assert.deepEqual(inventario.redes.map((r) => [r.nombre, r.padIds]), [["GND", [conRed.id]]]);
  assert.deepEqual(inventario.pistas.map(({ capa, red }) => [capa, red]), [["B.Cu", "GND"]]);
  assert.deepEqual(inventario.vias.map(({ capas, red }) => [capas, red]), [[["F.Cu", "In1.Cu", "B.Cu"], "GND"]]);
  assert.deepEqual(inventario.zonas.map(({ capas, red, keepout }) => [capas, red, keepout]), [
    [["In1.Cu"], "GND", false], [["F.Cu"], null, true],
  ]);
});

test("distingue nombres de red numéricos de índices de KiCad antiguo", () => {
  const inventario = construirInventario(placa(`
    (footprint "Test:J" (layer "F.Cu") (at 0 0) (property "Reference" "J1")
      (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net "1"))
      (pad "2" smd rect (at 1 0) (size 1 1) (layers "F.Cu") (net 1))
      (pad "3" smd rect (at 2 0) (size 1 1) (layers "F.Cu") (net 42)))
    (arc (start 0 0) (mid 1 1) (end 2 0) (width 0.25) (layer "F.Cu") (net "1"))`));

  const [nombre, indice, ausente] = inventario.componentes[0].pads;
  assert.deepEqual([nombre.red, indice.red, ausente.red], ["1", "GND", null]);
  assert.deepEqual(inventario.redes.map(({ nombre, padIds }) => [nombre, padIds]), [
    ["GND", [indice.id]], ["1", [nombre.id]],
  ]);
  assert.deepEqual(inventario.pistas.map(({ tipo, red, medio }) => [tipo, red, medio]), [
    ["arc", "1", { x: 1, y: 1 }],
  ]);
});

test("rechaza un esquema y una placa truncada", () => {
  assert.throws(() => construirInventario("(kicad_sch (version 20250114))"), /kicad_pcb/i);
  assert.throws(() => construirInventario("(kicad_pcb (footprint"), /paréntesis|truncad/i);
});
