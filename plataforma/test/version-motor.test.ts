import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { versionKicad } from "../src/kicad/drc.ts";

test("la caché de versión se invalida al reemplazar el ejecutable en la misma ruta (#36)", { skip: process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "drc-36-"));
  const cli = join(dir, "kicad-cli");
  const escribir = (v: string) => {
    writeFileSync(cli, `#!/bin/sh\necho ${v}\n`);
    chmodSync(cli, 0o755);
  };
  const antes = process.env.KICAD_CLI;
  try {
    process.env.KICAD_CLI = cli;
    escribir("9.0.0");
    assert.equal(await versionKicad(), "9.0.0");
    await new Promise((r) => setTimeout(r, 20));
    escribir("10.0.8-real");
    assert.equal(await versionKicad(), "10.0.8-real");
  } finally {
    if (antes === undefined) delete process.env.KICAD_CLI;
    else process.env.KICAD_CLI = antes;
  }
});
