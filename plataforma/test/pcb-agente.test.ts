import test from "node:test";
import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ejemplo, calcular, validarFicha } from "../src/pcb/divisor.ts";
import { optimizar, sumaDeCatalogo } from "../src/pcb/optimizar.ts";
import { candidatos, optimizarPistas } from "../src/pcb/pistas.ts";
import { verificar } from "../src/pcb/verificar.ts";
import { RAIZ_REPO, rutaKicadCli } from "../src/rutas.ts";

test("las fusiones conservan la suma decimal exacta del catálogo", () => {
  assert.equal(sumaDeCatalogo(0.1, 0.2, [0.29999999999999993, 0.3]), 0.3);
  assert.equal(sumaDeCatalogo(1e-7, 2e-7, [3e-7]), 3e-7);
  assert.equal(sumaDeCatalogo(1000, 1000, [2001]), undefined);
});
test("las esquinas incluyen la carga y una fusión puede exceder la potencia", () => {
  const f = { ...ejemplo, potencia_max_W: 0.00075 };
  validarFicha(f);
  assert.ok(calcular(f).dentro);
  const dos = calcular({ ...f, superiores_ohm: [4000] });
  assert.equal(dos.dentro, false);
  assert.deepEqual(dos.salida_V, calcular(f).salida_V);
  assert.throws(() => validarFicha({ ...f, vin_V: [1, 20] }));
});
const pista = (id: string, a: number, b: number, op = "") =>
  `(segment (start ${a} 1) (end ${b} 1) (layer "F.Cu") (net 1) (width 0.3) (uuid "${id}") ${op})`;
const id1 = "10000000-0000-4000-8000-000000000001",
  id2 = "10000000-0000-4000-8000-000000000002";
test("se conserva cobre, capas, objetos agrupados y segmentos especiales", () => {
  const pares = (x: string, y: string, extra = "") =>
    candidatos(`(kicad_pcb (net 1 "/VIN") ${x} ${y} ${extra})`, "/VIN").pares;
  const a = pista(id1, 0, 2),
    b = pista(id2, 4, 2);
  assert.equal(pares(a, b).length, 1);
  assert.match(pares(a, b)[0].aplicar(), /\(end 4 1\)/);
  for (const invalida of [
    pista(id2, 1, 2),
    pista(id2, 2, 4, "(locked yes)"),
    b.replace("F.Cu", "B.Cu"),
    b.replace("0.3", "0.4"),
  ])
    assert.equal(pares(a, invalida).length, 0);
  assert.equal(pares(a, b, `(group "g" (members "${id1}"))`).length, 0);
});
test(
  "ciclo real, control de potencia, netlist, paridad y proyecto existente",
  { skip: !rutaKicadCli() },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "pcb-agente-"));
    t.after(() => rmSync(dir, { force: true, recursive: true }));
    const estadoAnterior = process.env.DRC_STATE_DIR;
    process.env.DRC_STATE_DIR = join(dir, "estado");
    t.after(() => {
      if (estadoAnterior === undefined) delete process.env.DRC_STATE_DIR;
      else process.env.DRC_STATE_DIR = estadoAnterior;
    });
    const r = await optimizar(
      { ...ejemplo, potencia_max_W: 0.00075 },
      join(dir, "ciclo"),
      4,
    );
    assert.equal(r.parada, "espacio_agotado");
    assert.deepEqual(
      r.historial.map((x) => [x.resistores, x.aceptable]),
      [
        [4, true],
        [3, true],
        [2, false],
      ],
    );
    assert.equal(r.revisionRecomendada, "variante-1");
    assert.equal(r.historial[0].spice, "no_findings");
    const base = join(dir, "ciclo", "base");
    const f = join(dir, "copia", "board.kicad_pcb");
    cpSync(join(base, "cad"), join(dir, "copia"), { recursive: true });
    const original = readFileSync(f, "utf8").replace(
      "(segment (start 104 80) (end 109.0875 80)",
      `(segment (start 104 80) (end 106 80) (width 0.3) (layer "F.Cu") (net 1) (uuid "${id1}"))\n(segment (start 106 80) (end 109.0875 80)`,
    );
    writeFileSync(f, original);
    const p = await optimizarPistas(f, "/VIN", join(dir, "pistas"), 2);
    assert.equal(p.mejor, "variante-1");
    assert.equal(readFileSync(f, "utf8"), original);
    // Cambiar ambos archivos de circuito exigiría paridad y prueba funcional.
    // Aquí se altera solo el valor de una huella de PCB.
    writeFileSync(
      f,
      original.replace('(property "Value" "1000"', '(property "Value" "999"'),
    );
    const roto = await verificar(f, join(dir, "paridad"));
    assert.equal(roto.resultados.drc.estado, "findings");
    const informe = JSON.parse(
      readFileSync(join(dir, "paridad/drc.json"), "utf8"),
    );
    assert.ok(informe.schematic_parity.length > 0);
    const sinEsquema = await verificar(
      join(RAIZ_REPO, "pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb"),
      join(dir, "incompleta"),
    );
    assert.equal(sinEsquema.resultados.erc.estado, "not_executed");
    assert.equal(sinEsquema.paridadSolicitada, false);
    assert.equal(sinEsquema.resultados.drc.estado, "findings");
  },
);
