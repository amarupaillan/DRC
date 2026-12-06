import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));

/** Carpeta `plataforma/`. */
export const RAIZ_PLATAFORMA = resolve(aqui, "..");
/** Raíz del repositorio. */
export const RAIZ_REPO = resolve(RAIZ_PLATAFORMA, "..");

/** Base de conocimiento: artículos, datos citados y catálogo de pruebas. */
export function dirConocimiento(): string {
  return resolve(process.env.DRC_KNOWLEDGE_DIR ?? join(RAIZ_REPO, "knowledge"));
}

/** Estado de la plataforma: proyectos, revisiones, evaluaciones. Fuera de git. */
export function dirEstado(): string {
  return resolve(process.env.DRC_STATE_DIR ?? join(RAIZ_PLATAFORMA, ".estado"));
}

export function dirReglas(): string {
  return join(RAIZ_PLATAFORMA, "reglas");
}

export function dirEjemplos(): string {
  return join(RAIZ_PLATAFORMA, "ejemplos");
}

const CANDIDATOS_KICAD = [
  "/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli",
  "/usr/bin/kicad-cli",
  "/usr/local/bin/kicad-cli",
  "/opt/homebrew/bin/kicad-cli",
  "C:\\Program Files\\KiCad\\10.0\\bin\\kicad-cli.exe",
  "C:\\Program Files\\KiCad\\9.0\\bin\\kicad-cli.exe",
];

/**
 * Ruta absoluta de `kicad-cli`, o `null` si no está instalado. `KICAD_CLI` manda.
 * Una ruta relativa se resuelve aquí, contra el directorio del proceso: las corridas ejecutan el motor
 * con `cwd` en su carpeta, y la misma ruta relativa apuntaría a otro sitio (#46).
 */
export function rutaKicadCli(): string | null {
  const env = process.env.KICAD_CLI;
  if (env) {
    const ruta = resolve(env);
    return existsSync(ruta) ? ruta : null;
  }
  for (const c of CANDIDATOS_KICAD) if (existsSync(c)) return c;
  return null;
}
