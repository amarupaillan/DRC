import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { leer, escribir, mover } from "../src/diseno/sexpr.ts";
import { extraerReferencia } from "../src/diseno/referencia.ts";
import { componer } from "../src/diseno/componer.ts";
import { evaluar } from "../src/diseno/evaluar.ts";
import { verificarPlaca } from "../src/diseno/verificar.ts";

const texto = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const PCB = texto("pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb");
const PRO = JSON.parse(texto("pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pro"));
const ref = extraerReferencia("cm4io", PCB, PRO, "CM4IOv5.kicad_pcb");

test("las comillas sobreviven a leer y escribir", () => {
  const s = '(footprint "A:B" (at 1 2 90) (property "Reference" "R\\"1"))';
  assert.equal(escribir(leer(s)[0]), s);
});

test("girar un bloque no le pone ángulo a sus vías (KiCad rechaza la placa)", () => {
  const via = leer('(via (at 10 20) (size 0.45) (drill 0.25) (layers "F.Cu" "B.Cu") (net 1))')[0];
  const pista = leer('(gr_text "X" (at 10 20) (layer "F.SilkS"))')[0];
  for (const n of [via, pista]) mover(n as never, { dx: 0, dy: 0, giro: 90, centro: { x: 0, y: 0 } });
  assert.match(escribir(via), /\(at 20 -10\) \(size/);
  assert.match(escribir(pista), /\(at 20 -10 90\)/);
});

test("la CM4 IO se extrae con su módulo, su mecánica y bloques por función", () => {
  assert.equal(ref.modulo?.pines.length, 200);
  assert.equal(ref.mecanica.agujeros.length, 8);
  assert.deepEqual([ref.mecanica.caja[2] - ref.mecanica.caja[0], ref.mecanica.caja[3] - ref.mecanica.caja[1]], [160, 90]);
  for (const id of ["modulo", "ethernet", "hdmi", "usb-hub", "pcie", "microsd", "gpio40", "entrada-dc"]) assert.ok(ref.bloques.some((b) => b.id === id), id);
  assert.equal(ref.bloques.reduce((s, b) => s + b.refs.length, 0) + ref.mecanicas.length, 151);
});

test("componer todos los bloques reproduce la CM4 IO", () => {
  const r = componer({ nombre: "ida", fuente: "cm4io", contorno: "referencia", bloques: "todos" }, ref, PRO);
  const e = evaluar(PCB, r.pcb);
  assert.equal(r.informe.pistas.descartadas, 0);
  assert.deepEqual(e.conexiones.redesDistintas, []);
  assert.equal(e.ubicacion.iguales, 151);
  assert.ok(e.ruteo.incompletas.every((x) => x.igualQueReferencia));
});

test("una placa más chica lleva cada conector a su borde y conserva las conexiones", () => {
  const ficha = JSON.parse(texto("knowledge/diseno/fichas/cm4-mini.json"));
  const r = componer(ficha, ref, PRO);
  const e = evaluar(PCB, r.pcb);
  assert.deepEqual(e.contorno.generado_mm, [140, 90]);
  assert.deepEqual(e.conexiones.redesDistintas, []);
  assert.match(r.informe.bloques.find((b) => b.id === "entrada-dc")!.ubicacion, /^borde E/);
  assert.ok(r.informe.redesPorRutear.length > 0 && r.informe.redesPorRutear.length < 30);
});

test("un bloque que no cabe dice con qué choca", () => {
  const ficha = { nombre: "x", fuente: "cm4io", contorno: { ancho: 60, alto: 40, agujeros: [] }, bloques: [{ id: "usb-hub" }, { id: "hdmi" }] };
  assert.throws(() => componer(ficha, ref, PRO), /No cabe el bloque/);
});

test("los verificadores no marcan hallazgos en la CM4 IO probada (calibración)", () => {
  const v = verificarPlaca(PCB, { viasMaxPorMiembro: { USB2: 4, USB3: 2 } });
  assert.ok(v.relleno);
  assert.deepEqual(v.resultados.filter((x) => x.estado === "no_cumple"), []);
  assert.equal(v.resumen["V-VIAS"].cumple, 38);
});
