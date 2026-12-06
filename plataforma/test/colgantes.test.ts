import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { leer, nombre, type Lista } from "../src/diseno/sexpr.ts";
import { podarColgantes } from "../src/diseno/colgantes.ts";
import { extraerReferencia } from "../src/diseno/referencia.ts";
import { componer } from "../src/diseno/componer.ts";

const CAPAS = ["F.Cu", "In1.Cu", "In2.Cu", "B.Cu"];
const TABLA = new Map([["1", "A"], ["2", "B"]]);
const nodos = (s: string) => leer(s) as Lista[];
const pad = (ref: string, x: number, y: number, net = 1) =>
  `(footprint "R:R" (layer "F.Cu") (at ${x} ${y}) (property "Reference" "${ref}") (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net ${net} "A")))`;
const seg = (x0: number, y0: number, x1: number, y1: number, capa = "F.Cu", net = 1, w = 0.2) =>
  `(segment (start ${x0} ${y0}) (end ${x1} ${y1}) (width ${w}) (layer "${capa}") (net ${net}))`;
const via = (x: number, y: number, net = 1) => `(via (at ${x} ${y}) (size 0.6) (drill 0.3) (layers "F.Cu" "B.Cu") (net ${net}))`;
const tipos = (q: Set<Lista>) => [...q].map((n) => nombre(n)).sort();

test("una rama muerta se poda entera, de la punta al pad", () => {
  const n = nodos(pad("R1", 0, 0) + seg(0, 0, 5, 0) + seg(5, 0, 10, 0) + via(10, 0) + seg(10, 0, 20, 0, "B.Cu"));
  const r = podarColgantes(n, TABLA, CAPAS);
  assert.deepEqual([r.pistas, r.vias], [3, 1]);
  assert.deepEqual(tipos(r.quitar), ["segment", "segment", "segment", "via"]);
});

test("una conexión completa entre dos pads no se toca", () => {
  const n = nodos(pad("R1", 0, 0) + seg(0, 0, 5, 0) + via(5, 0) + seg(5, 0, 10, 0, "B.Cu") + via(10, 0) + seg(10, 0, 15, 0) + pad("R2", 15, 0));
  const r = podarColgantes(n, TABLA, CAPAS);
  assert.equal(r.quitar.size, 0);
});

test("lo protegido (ya colgaba en la referencia) se queda y sostiene a sus vecinos", () => {
  const n = nodos(pad("R1", 0, 0) + seg(0, 0, 5, 0) + via(5, 0) + seg(5, 0, 20, 0, "B.Cu"));
  const punta = n[3];
  const r = podarColgantes(n, TABLA, CAPAS, (x) => x === punta);
  assert.equal(r.quitar.size, 0);
});

test("una pista que termina dentro de una zona de su red no cuelga", () => {
  const zona = `(zone (net 1) (net_name "A") (layer "F.Cu") (polygon (pts (xy 8 -3) (xy 14 -3) (xy 14 3) (xy 8 3))))`;
  const n = nodos(pad("R1", 0, 0) + seg(0, 0, 10, 0) + zona);
  assert.equal(podarColgantes(n, TABLA, CAPAS).quitar.size, 0);
  // La misma pista sin la zona sí cuelga.
  assert.equal(podarColgantes(nodos(pad("R1", 0, 0) + seg(0, 0, 10, 0)), TABLA, CAPAS).pistas, 1);
});

test("un tramo corto metido en otra pista cuenta una sola vez, como en el DRC de KiCad", () => {
  // Pad – pista larga – tramo de 0,014 mm cuyo otro extremo no lleva a nada.
  const n = nodos(pad("R1", 0, 0) + seg(0, 0, 5, 0, "F.Cu", 1, 0.127) + seg(5, 0, 5.01, 0.01, "F.Cu", 1, 0.127));
  const r = podarColgantes(n, TABLA, CAPAS);
  assert.equal(r.pistas, 2); // primero el tramo corto; después la larga queda en punta
});

test("una vía con todo en una sola capa se poda solo si lo que toca ya se une sin ella", () => {
  // Las dos pistas llegan al centro de la vía: se tocan entre sí, la vía sobra y la conexión sigue.
  const unidas = nodos(pad("R1", 0, 0) + seg(0, 0, 5, 0) + via(5, 0) + seg(5, 0, 10, 0) + pad("R2", 10, 0));
  const r1 = podarColgantes(unidas, TABLA, CAPAS);
  assert.deepEqual([r1.pistas, r1.vias], [0, 1]);
  // Las pistas llegan a lados opuestos del anillo de la vía y no se tocan: la vía las une y se queda.
  const separadas = nodos(pad("R1", 0, 0) + seg(0, 0, 4.75, 0) + via(5, 0) + seg(5.25, 0, 10, 0) + pad("R2", 10, 0));
  assert.equal(podarColgantes(separadas, TABLA, CAPAS).quitar.size, 0);
});

test("la red ajena no conecta", () => {
  const n = nodos(pad("R1", 0, 0) + seg(0, 0, 5, 0) + pad("R2", 5, 0, 2).replace('(net 2 "A")', '(net 2 "B")'));
  assert.equal(podarColgantes(n, TABLA, CAPAS).pistas, 1);
});

const texto = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const PCB = texto("pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb");
const PRO = JSON.parse(texto("pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pro"));
const ref = extraerReferencia("cm4io", PCB, PRO, "CM4IOv5.kicad_pcb");
const BLOQUES = ["modulo", "usb-hub", "fuente", "entrada-dc", "ethernet", "hdmi", "ic-rt9742ggj5", "entrada-12v"].map((id) => ({ id }));
const esquinas = (w: number, h: number, m: number, d?: number) => [[m, m], [w - m, m], [m, h - m], [w - m, h - m]].map(([x, y]) => ({ x, y, diametro: d }));

test("la CM4 IO completa no pierde cobre: en la placa probada nada cuelga", () => {
  const r = componer({ nombre: "ida", fuente: "cm4io", contorno: "referencia", bloques: "todos" }, ref, PRO);
  assert.deepEqual([r.informe.pistas.podadas, r.informe.vias.podadas, r.informe.pistas.descartadas], [0, 0, 0]);
});

test("al quitar bloques se poda el cobre que llevaba a ellos y lo que queda ya no tiene puntas", () => {
  const ficha = { nombre: "rpi", fuente: "cm4io", contorno: { ancho: 140, alto: 90, radio: 3, agujeros: [] }, bloques: BLOQUES };
  const r = componer(ficha, ref, PRO);
  assert.ok(r.informe.pistas.podadas > 0 && r.informe.vias.podadas > 0);
  assert.match(r.informe.avisos.join("\n"), /Se podaron \d+ pistas y \d+ vías/);
  // Lo que queda ya no tiene puntas: podar otra vez no quita nada.
  const root = leer(r.pcb)[0] as Lista;
  const tabla = new Map(root.filter((n): n is Lista => Array.isArray(n) && nombre(n) === "net").map((n) => [(n[1] as { a: string }).a, (n[2] as { a: string }).a]));
  assert.equal(podarColgantes(root.slice(1).filter((n): n is Lista => Array.isArray(n)), tabla, ref.mecanica.capasCobre).quitar.size, 0);
});

test("los agujeros de montaje se ponen en las esquinas, apartan bloques y lo avisan", () => {
  const ficha = { nombre: "rpi", fuente: "cm4io", contorno: { ancho: 140, alto: 90, radio: 3, agujeros: esquinas(140, 90, 3.5, 2.7) }, bloques: BLOQUES };
  const r = componer(ficha, ref, PRO);
  assert.deepEqual(r.informe.agujeros.map((a) => [a.ref, a.x, a.y, a.diametro]), [["H1", 3.5, 3.5, 2.7], ["H2", 136.5, 3.5, 2.7], ["H3", 3.5, 86.5, 2.7], ["H4", 136.5, 86.5, 2.7]]);
  assert.ok(r.informe.agujeros.every((a) => a.huella === "MountingHole:MountingHole_2.7mm_M2.5"));
  assert.ok(r.informe.avisos.some((a) => /pisa el agujero H\d/.test(a)), "avisa qué bloque se apartó por un agujero");
  // Ningún conector de borde se desliza fuera de la placa a lo largo del borde.
  for (const b of r.informe.bloques) {
    const m = /^borde [NSEO], ([\d.]+) mm/.exec(b.ubicacion);
    if (m) assert.ok(+m[1] >= 0 && +m[1] <= (/^borde [NS]/.test(b.ubicacion) ? 140 : 90), `${b.id}: ${b.ubicacion}`);
  }
});

test("un diámetro distinto adapta la huella; sin diámetro, la de la referencia", () => {
  const m3 = componer({ nombre: "m3", fuente: "cm4io", contorno: { ancho: 140, alto: 90, agujeros: esquinas(140, 90, 4, 3.2) }, bloques: BLOQUES }, ref, PRO);
  assert.deepEqual(m3.informe.agujeros.map((a) => [a.diametro, a.huella]), Array(4).fill([3.2, "MountingHole:MountingHole_3.2mm_M3"]));
  assert.equal((m3.pcb.match(/np_thru_hole circle locked\s*\(at 0 0\)\s*\(size 3\.2 3\.2\)\s*\(drill 3\.2\)/g) ?? []).length, 4);
  const igual = componer({ nombre: "x", fuente: "cm4io", contorno: { ancho: 140, alto: 90, agujeros: esquinas(140, 90, 3.5) }, bloques: BLOQUES }, ref, PRO);
  assert.ok(igual.informe.agujeros.every((a) => a.diametro === 2.7));
  assert.ok(!igual.informe.avisos.some((a) => /adaptada/.test(a)));
});

test("un bloque fijado encima de un agujero se avisa y no se mueve", () => {
  const b = ref.bloques.find((x) => x.id === "ic-rt9742ggj5")!;
  const [rx0, ry0] = ref.mecanica.caja;
  const ficha = {
    nombre: "x", fuente: "cm4io",
    contorno: { ancho: 140, alto: 90, agujeros: [{ x: b.origen.x - rx0, y: b.origen.y - ry0 }] },
    bloques: [{ id: "modulo" }, { id: "ic-rt9742ggj5", x: b.origen.x, y: b.origen.y }],
  };
  const r = componer(ficha, ref, PRO);
  assert.match(r.informe.avisos.join("\n"), /ic-rt9742ggj5: la posición fijada en la ficha choca/);
  assert.equal(r.informe.bloques.find((x) => x.id === "ic-rt9742ggj5")!.ubicacion, "fijada en la ficha");
});
