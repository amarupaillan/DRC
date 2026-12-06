import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cargarConocimiento } from "../src/conocimiento/cargar.ts";
import { expansionEspesor } from "../src/pruebas/expansion.ts";
import { resolverReglas } from "../src/reglas.ts";
import type { Diseno } from "../src/modelo/tipos.ts";

test("MAT-01 reproduce el espesor del fixture y conserva la fuente Z del laminado", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mat-01-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const ctx = {
    dir,
    runId: "mat",
    projectId: "p",
    revisionId: "r",
    designHash: "d",
    isSampleData: true,
  };
  const k = cargarConocimiento();
  const reglas = resolverReglas(k, { fabricacion: null, paquetes: [] });
  const diseno = { placa: { espesor_mm: 1.6 } } as Diseno;
  const isola = k.materiales.find((m) => m.id === "isola-370hr");
  assert.ok(isola);
  const resultado = expansionEspesor(diseno, isola, reglas, ctx);
  assert.equal(resultado.valores[0].valor, 2.88);
  assert.equal(
    resultado.fuentes[0].fuente?.url,
    isola.propiedades.cte_z_ppm_K.fuente?.url,
  );
  assert.equal(
    expansionEspesor(diseno, null, reglas, ctx).result,
    "not_executed",
  );
});
