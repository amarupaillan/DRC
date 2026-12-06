import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { isAbsolute, relative } from "node:path";
import { test } from "node:test";
import { rutaKicadCli } from "../src/rutas.ts";

const MAC = "/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli";

test("KICAD_CLI relativo se resuelve a ruta absoluta (#46)", { skip: !existsSync(MAC) }, () => {
  const antes = process.env.KICAD_CLI;
  try {
    process.env.KICAD_CLI = relative(process.cwd(), MAC);
    assert.equal(isAbsolute(process.env.KICAD_CLI), false);
    const ruta = rutaKicadCli();
    assert.equal(ruta, MAC);
  } finally {
    if (antes === undefined) delete process.env.KICAD_CLI;
    else process.env.KICAD_CLI = antes;
  }
});
