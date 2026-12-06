import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RAIZ_REPO, rutaKicadCli } from "../src/rutas.ts";
import { MemoriaMarkov } from "../src/pcb/markov.ts";

test("un rechazo cambia la prioridad, se conserva al reabrir y el feedback no altera las mediciones", t => {
  const dir = mkdtempSync(join(tmpdir(), "drc-markov-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const candidatas = [{ accion: "A" }, { accion: "B" }];
  let id: string;
  writeFileSync(join(dir, "resultado.json"), JSON.stringify({ aceptable: false }));
  {
    using memoria = new MemoriaMarkov(dir);
    const [{ decision }] = memoria.ordenar("perfil", 4, candidatas);
    assert.equal(decision.accion, "A");
    assert.equal(decision.probabilidadAvance, 0.5);
    id = memoria.observar(decision, false, join(dir, "resultado.json"));
    assert.equal(memoria.observar(decision, false, join(dir, "resultado.json")), id);
  }
  using memoria = new MemoriaMarkov(dir);
  const ordenar = () => memoria.ordenar("perfil", 4, candidatas).map(x => x.decision);
  const [nueva, rechazada] = ordenar();
  assert.equal(nueva.accion, "B");
  assert.equal(rechazada.ensayos, 1);
  assert.equal(rechazada.probabilidadAvance, 1 / 3);
  memoria.preferir(id, "priorizar");
  const [primera] = ordenar();
  assert.equal(primera.accion, "A");
  assert.equal(primera.avances, 0);
  assert.equal(primera.probabilidadAvance, rechazada.probabilidadAvance);
  memoria.preferir(id, "neutral");
  assert.equal(ordenar()[0].accion, "B");
  for (const [perfil, estado] of [["otro", 4], ["perfil", 3]] as const) {
    const d = memoria.ordenar(perfil, estado, candidatas)[0].decision;
    assert.equal(d.ensayos, 0);
    assert.equal(d.preferencia, "neutral");
  }
  assert.throws(() => memoria.preferir("desconocida", "priorizar"));
  assert.throws(() => memoria.preferir(id, "aceptar"));
});

test("la exploración vuelve a proponer una alternativa aunque una fusión conocida funcione", t => {
  const dir = mkdtempSync(join(tmpdir(), "drc-explorar-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  using memoria = new MemoriaMarkov(dir);
  const candidatas = [{ accion: "A" }, { accion: "B" }];
  const primera = () => memoria.ordenar("perfil", 4, candidatas)[0].decision;
  for (let i = 0; i < 32 && primera().accion === "A"; i++) {
    const archivo = join(dir, String(i));
    writeFileSync(archivo, JSON.stringify({ aceptable: true }));
    memoria.observar(primera(), true, archivo);
  }
  assert.equal(primera().accion, "B");
});

test("la CLI recupera la preferencia en otra corrida y conserva el límite de potencia", {
  skip: !rutaKicadCli(),
}, t => {
  const dir = mkdtempSync(join(tmpdir(), "drc-markov-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const entorno = { ...process.env, DRC_STATE_DIR: join(dir, "estado") };
  const pcb = (...args: string[]) => JSON.parse(execFileSync(
    process.execPath, [join(RAIZ_REPO, "plataforma/src/pcb/cli.ts"), ...args],
    { env: entorno, encoding: "utf8" },
  ));
  const ficha = pcb("ejemplo");
  ficha.valores_permitidos_ohm.push(3000);
  ficha.potencia_max_W = 0.00075;
  const entrada = join(dir, "ficha.json");
  writeFileSync(entrada, JSON.stringify(ficha));
  const primera = pcb("optimizar", entrada, join(dir, "inicial"), "1");
  assert.equal(primera.parada, "limite");
  const previa = primera.historial[1];
  pcb("preferencia", previa.observacion, "postergar");
  const segunda = pcb("optimizar", entrada, join(dir, "siguiente"), "12");
  assert.notEqual(segunda.historial[1].decision.accion, previa.decision.accion);
  const diferida = segunda.historial.find((v: any) => v.decision?.accion === previa.decision.accion);
  assert.equal(diferida.decision.ensayos, 1);
  assert.equal(diferida.decision.preferencia, "postergar");
  const rechazada = segunda.historial.find((v: any) => v.resistores === 2);
  assert.equal(rechazada.aceptable, false);
  assert.ok(Math.max(...rechazada.modelo.cotas_potencia_W) > ficha.potencia_max_W);
  assert.equal(segunda.historial.find((v: any) => v.revision === segunda.revisionRecomendada).resistores, 3);
});
