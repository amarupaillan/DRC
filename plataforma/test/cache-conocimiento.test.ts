// #44: la caché del conocimiento debe invalidarse aunque se reemplace un artículo conservando su fecha.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cargarConocimiento } from "../src/conocimiento/cargar.ts";

const articulo = (palabra: string) => `---\nid: prueba-cache\ntitulo: Prueba de caché\n---\n\n# Prueba\n\n## Sección\n\nTexto con la palabra ${palabra}.\n`;
const contiene = (dir: string, palabra: string) => JSON.stringify(cargarConocimiento(dir).articulos).includes(palabra);

test("reemplazar un artículo conservando su fecha invalida la caché", () => {
  const dir = mkdtempSync(join(tmpdir(), "drc-cache-"));
  try {
    mkdirSync(join(dir, "electronica"), { recursive: true });
    const a = join(dir, "electronica", "a.md");
    const b = join(dir, "electronica", "b.md");
    writeFileSync(a, articulo("alfa"));
    writeFileSync(b, articulo("otro").replace("prueba-cache", "otro"));
    const viejo = new Date("2026-01-01T00:00:00Z");
    utimesSync(a, viejo, viejo); // a es más viejo que b: la fecha máxima de la biblioteca es la de b
    assert.ok(contiene(dir, "alfa"));

    // Mismo número de archivos, misma fecha máxima, mismo tamaño: solo cambia el contenido.
    const { mtime } = statSync(a);
    writeFileSync(a, articulo("beta"));
    utimesSync(a, mtime, mtime);
    assert.ok(contiene(dir, "beta"), "el buscador sigue con el texto viejo");
    assert.ok(!contiene(dir, "alfa"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
