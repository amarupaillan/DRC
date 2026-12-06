import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buscarMaterial, cargarConocimiento } from "../src/conocimiento/cargar.ts";
import type { ContextoCorrida } from "../src/kicad/drc.ts";
import { puntosConexion, resolverExtremo } from "../src/modelo/geometria.ts";
import type { Diseno } from "../src/modelo/tipos.ts";
import { comprobarOperacion, disenar, ejemplo, validarParametros } from "../src/modulo.ts";
import { probarEncaje } from "../src/pruebas/encaje.ts";
import { expansionEspesor } from "../src/pruebas/expansion.ts";
import { resolverReglas } from "../src/reglas.ts";
import { hashJson, sha256 } from "../src/util/hash.ts";

const k = cargarConocimiento();
const reglas = resolverReglas(k, { paquetes: [], fabricacion: "oshpark-2-capas" });

function contexto(t: TestContext, d: Diseno): ContextoCorrida {
  const dir = mkdtempSync(join(tmpdir(), "drc-modulo-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return {
    dir,
    runId: "op",
    projectId: "gafas",
    revisionId: "rev",
    designHash: hashJson(d),
    isSampleData: d.esEjemplo,
  };
}

test("los nueve campos generan el encapsulado de la ficha y una alimentación continua a través de la vía", () => {
  const e = ejemplo();
  const p = e.parametros;
  assert.deepEqual(
    Object.keys(p).sort(),
    [
      "largo_mm",
      "ancho_mm",
      "espesor_mm",
      "x_mm",
      "y_mm",
      "tension_V",
      "taladro_mm",
      "diametro_mm",
      "material",
    ].sort(),
  );
  validarParametros(p);
  const d = disenar(p);
  const u1 = d.componentes[0];
  assert.equal(d.esEjemplo, true);
  assert.deepEqual(e.cuerpo, { largo_mm: 7, ancho_mm: 7, alto_mm: 0.6 });
  assert.deepEqual(u1.cuerpo, e.cuerpo);
  assert.deepEqual(u1.biblioteca, { componente: "stm32h747xi", encapsulado: "ufbga169" });
  assert.match(u1.cuerpo_fuente!.ubicacion!, /125/);
  assert.match(d.envolvente.fuente, /supuesto/i);
  assert.equal(d.placa.material, p.material);
  assert.equal(d.vias.length, 1);
  const [via] = d.vias;
  assert.equal(via.taladro_mm, p.taladro_mm);
  assert.equal(via.diametro_mm, p.diametro_mm);
  assert.equal(d.redes.find((r) => r.nombre === via.red)?.tension_V, p.tension_V);
  assert.equal(u1.pines.H1, via.red);
  assert.deepEqual(resolverExtremo(d, "U1.H1"), { x: p.x_mm - 3, y: p.y_mm + 0.5 });
  assert.deepEqual(
    d.conexiones.map((c) => [c.de, c.a, c.capa]),
    [
      ["U1.H1", via.id, "F.Cu"],
      [via.id, "TP1.A1", "B.Cu"],
    ],
  );
  for (const pista of d.conexiones) {
    assert.equal(pista.red, via.red);
    assert.ok(puntosConexion(d, pista));
  }
  // Editar una revisión en memoria tampoco debe modificar el catálogo compartido.
  u1.termico.theta_ja_C_W!.valor = 1;
  e.parametros.x_mm = 999;
  assert.equal(disenar(ejemplo().parametros).componentes[0].termico.theta_ja_C_W!.valor, 37.7);
  assert.notEqual(ejemplo().parametros.x_mm, 999);
});

test("rechaza campos ausentes, tipos incorrectos, valores no finitos, dimensiones imposibles y material sin identificar", () => {
  const p = ejemplo().parametros;
  for (const v of [null, [], {}, { ...p, ref: "U2" }, Object.create(p)])
    assert.throws(() => validarParametros(v));
  for (const campo of Object.keys(p)) {
    const incompleto: Record<string, unknown> = { ...p };
    delete incompleto[campo];
    assert.throws(() => validarParametros(incompleto), new RegExp(campo));
    if (campo === "material") continue;
    for (const valor of [NaN, Infinity, -Infinity, null, "1"]) {
      assert.throws(() => validarParametros({ ...p, [campo]: valor }), new RegExp(campo));
    }
  }
  for (const campo of ["largo_mm", "ancho_mm", "espesor_mm", "taladro_mm", "diametro_mm"]) {
    for (const v of [0, -0.1])
      assert.throws(() => validarParametros({ ...p, [campo]: v }), new RegExp(campo));
  }
  for (const diametro_mm of [p.taladro_mm, p.taladro_mm / 2]) {
    assert.throws(() => disenar({ ...p, diametro_mm }), /taladro_mm/);
  }
  // #42: valores bajo la resolución de KiCad (1 nm) se exportarían como 0.
  assert.throws(() => validarParametros({ ...p, taladro_mm: 0.0000001, diametro_mm: 0.0000002 }), /taladro_mm.*1 nm/);
  assert.throws(() => validarParametros({ ...p, diametro_mm: 0.6500004 }), /diametro_mm.*1 nm/);
  assert.doesNotThrow(() => validarParametros({ ...p, taladro_mm: 0.301, diametro_mm: 0.000001 + 0.301 }));
  for (const material of ["", "   ", "material-inexistente", null, 1]) {
    assert.throws(() => validarParametros({ ...p, material }), /material/);
  }
});

test("el ancho y la posición producen hallazgos de encaje distintos y el cambio de laminado llega a MAT-01", (t) => {
  const p = ejemplo().parametros;
  const nominal = disenar(p);
  const ancha = disenar({ ...p, ancho_mm: 13 });
  const desplazada = disenar({ ...p, x_mm: 0 });
  assert.equal(probarEncaje(nominal, reglas, contexto(t, nominal)).result, "no_findings");
  for (const [d, codigo] of [
    [ancha, "placa_excede_ancho"],
    [desplazada, "componente_fuera_de_placa"],
  ] as const) {
    assert.deepEqual(
      probarEncaje(d, reglas, contexto(t, d)).findings.map((f) => f.ruleCode),
      [codigo],
    );
  }
  for (const [material, incrementoUm] of [
    ["isola-370hr", 2.88],
    ["rogers-ro4350b", 2.048],
  ] as const) {
    const d = disenar({ ...p, material });
    const run = expansionEspesor(d, buscarMaterial(k, d.placa.material), reglas, contexto(t, d));
    assert.equal(run.valores.find((m) => m.id === "expansion_libre_z_um")?.valor, incrementoUm);
    assert.ok(run.fuentes[0].fuente?.url);
  }
});

test("un margen de 0,4999998 mm frente a 0,50 mm sigue siendo hallazgo: se compara sin redondear (#43)", (t) => {
  const d = structuredClone(disenar(ejemplo().parametros));
  const h = d.envolvente.holgura_min_mm;
  d.placa.largo_mm = d.envolvente.interior.largo_mm - 2 * h + 4e-7;
  const run = probarEncaje(d, reglas, contexto(t, d));
  assert.deepEqual(run.findings.map((f) => f.ruleCode), ["placa_excede_largo"]);
  assert.match(run.findings[0].message, /quedan 0[.,]4999998 mm por lado y se exigen 0[.,]5000000 mm/);
});

test("la unión usa los 132 mA a 3,3 V y los 37,7 °C/W publicados para el UFBGA169", (t) => {
  const d = disenar(ejemplo().parametros);
  const ctx = contexto(t, d);
  const [termica, electrica] = comprobarOperacion(d, reglas, ctx);
  assert.equal(termica.checkType, "termico_union");
  assert.equal(termica.result, "no_findings");
  assert.equal(termica.alcance, "precompliance");
  assert.equal(termica.valores.find((m) => m.unidad === "mW")?.valor, 435.6);
  assert.equal(termica.valores.find((m) => m.id === "tj_C_U1")?.valor, 41.4221);
  assert.equal(termica.valores.find((m) => m.id === "margen_tj_C_U1")?.valor, 83.5779);
  assert.equal(electrica.checkType, "punto_operacion");
  assert.equal(electrica.result, "no_findings");
  assert.notEqual(termica.runId, electrica.runId);
  for (const r of [termica, electrica]) {
    assert.equal(r.rulesHash, reglas.rulesHash);
    assert.equal(r.designHash, ctx.designHash);
    assert.ok(r.fuentes.some((f) => f.fuente?.url.includes("st.com") && f.fuente.ubicacion));
    const [informe] = r.reports;
    assert.equal(sha256(readFileSync(join(ctx.dir, informe.name))), informe.sha256);
  }
  d.ambiente.temperatura_C.valor = 110;
  const [caliente] = comprobarOperacion(d, reglas, contexto(t, d));
  assert.equal(caliente.result, "findings");
  assert.equal(caliente.findings[0].ruleCode, "tj_sobre_maximo");
  assert.ok(caliente.findings[0].references.includes("U1"));
});

test("VDD incluye ambos límites y los hallazgos conservan el fragmento del reporte que los produjo", (t) => {
  const p = ejemplo().parametros;
  for (const [v, codigo] of [
    [1.62, null],
    [3.6, null],
    [1.619, "vdd_bajo_minimo"],
    [3.601, "vdd_sobre_maximo"],
    [0, "vdd_bajo_minimo"],
  ] as const) {
    const d = disenar({ ...p, tension_V: v });
    const ctx = contexto(t, d);
    const [termica, electrica] = comprobarOperacion(d, reglas, ctx);
    assert.equal(termica.result, "not_executed");
    assert.match(termica.notExecutedReason!, /corriente caracterizada/);
    assert.deepEqual(termica.valores, []);
    assert.equal(electrica.result, codigo ? "findings" : "no_findings");
    if (codigo) {
      const [f] = electrica.findings;
      const informe = JSON.parse(readFileSync(join(ctx.dir, f.evidence.report), "utf8"));
      assert.equal(f.ruleCode, codigo);
      assert.equal(f.evidence.pointer, "/findings/0");
      const nodo = f.evidence.pointer
        .slice(1)
        .split("/")
        .reduce((actual, clave) => actual[clave], informe);
      assert.deepEqual(f.evidence.excerpt, nodo);
      assert.equal(informe.findings[0].datos.tension_V, v);
    }
  }
});

test("un dato térmico ausente o sin fuente deja motivo y permite la comprobación independiente de VDD", (t) => {
  const cambios: Array<[(d: Diseno) => void, RegExp]> = [
    [
      (d) => {
        delete d.componentes[0].termico.theta_ja_C_W;
      },
      /θJA/,
    ],
    [
      (d) => {
        d.componentes[0].termico.tj_max_C!.fuente = null;
      },
      /máxima/,
    ],
    [
      (d) => {
        d.ambiente.temperatura_C.valor = NaN;
      },
      /ambiente/,
    ],
    [
      (d) => {
        d.componentes[0].operacion = null;
      },
      /consumo/,
    ],
    [
      (d) => {
        d.componentes[0].operacion!.activo.corriente_mA = null;
      },
      /potencia/,
    ],
    [
      (d) => {
        d.componentes[0].operacion!.activo.tension_medida_V = null;
      },
      /tensión/,
    ],
    [
      (d) => {
        d.componentes[0].operacion!.ciclo_trabajo = 0.5;
      },
      /reposo/,
    ],
  ];
  for (const [cambiar, motivo] of cambios) {
    const d = disenar(ejemplo().parametros);
    cambiar(d);
    const [termica, electrica] = comprobarOperacion(d, reglas, contexto(t, d));
    assert.equal(termica.result, "not_executed");
    assert.match(termica.notExecutedReason!, motivo);
    assert.equal(electrica.result, "no_findings");
  }
});

test("la falta de límites eléctricos y las referencias de alimentación rotas o duplicadas tienen motivo propio", (t) => {
  const d = disenar(ejemplo().parametros);
  delete d.componentes[0].limites.vdd_min_V;
  const [termica, electrica] = comprobarOperacion(d, reglas, contexto(t, d));
  assert.equal(termica.result, "no_findings");
  assert.equal(electrica.result, "not_executed");
  assert.match(electrica.notExecutedReason!, /VDD mínimo/);
  d.redes.push({ ...d.redes[0] });
  for (const redes of [d.redes, [], [{ nombre: "otra", tension_V: 3.3, corriente_A: null }]]) {
    const incompleto = { ...d, redes };
    for (const r of comprobarOperacion(incompleto, reglas, contexto(t, incompleto))) {
      assert.equal(r.result, "not_executed");
      assert.match(r.notExecutedReason!, /red/);
    }
  }
});
