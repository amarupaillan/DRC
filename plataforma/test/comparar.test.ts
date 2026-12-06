import assert from "node:assert/strict";
import { test } from "node:test";
import { compararCorridas } from "../src/comparar.ts";
import { corridaBase } from "../src/pruebas/base.ts";
import { normalizarReporteDrc } from "../src/kicad/drc.ts";

const ctx = {
  dir: "",
  runId: "r",
  projectId: "p",
  revisionId: "a",
  designHash: "d",
  isSampleData: true,
};
function corrida(items: [string, number, boolean][]) {
  const c = corridaBase(ctx, "pcb_drc", "DRC", "simulable", null);
  c.result = items.length ? "findings" : "no_findings";
  c.findings = normalizarReporteDrc(
    {
      violations: items.map(([uuid, x, excluded]) => ({
        type: "clearance",
        description: "separación",
        excluded,
        severity: "error",
        items: [{ uuid, description: "[VDD]", pos: { x, y: 50 } }],
      })),
    },
    "drc.json",
  );
  return c;
}

test("Una corrección se cuenta junto con nuevos, exclusiones y desplazamientos", () => {
  const a = corrida([
    ["original", 1, false],
    ["otro", 2, false],
    ["fijo", 3, false],
  ]);
  const b = corrida([
    ["fijo", 3, false],
    ["original", 2, false],
    ["otro", 2, true],
    ["extra", 4, false],
  ]);
  assert.deepEqual(compararCorridas(a, b).estados, {
    resolved: 0,
    new: 1,
    excluded: 1,
    moved: 1,
    still_present: 1,
  });
  const c = corrida([]);
  assert.equal(compararCorridas(a, c).estados?.resolved, 3);
  c.rulesHash = "otra";
  assert.equal(compararCorridas(a, c).estados, null);
});
