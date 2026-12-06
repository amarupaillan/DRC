import { execFile } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';

const VERSION_TIMEOUT_MS = 10_000;
const VERSION_MAX_OUTPUT = 4096;

/** Entorno fijo para el motor (RU-9): no hereda el entorno del servidor, que puede tener credenciales. */
export function kicadEnv(): NodeJS.ProcessEnv {
  const keep = ['SystemRoot', 'windir', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'LANG'];
  const env: Record<string, string> = {};
  for (const k of keep) {
    const v = process.env[k];
    if (v) env[k] = v;
  }
  // Next declara NODE_ENV como obligatorio en ProcessEnv; el motor no lo necesita.
  return env as unknown as NodeJS.ProcessEnv;
}

function candidates(): string[] {
  const exe = process.platform === 'win32' ? 'kicad-cli.exe' : 'kicad-cli';
  const list: string[] = [];
  // Ruta absoluta: las corridas lanzan el motor con `cwd` en su carpeta, donde una ruta relativa no existe (#46).
  if (process.env.PCBQA_KICAD_CLI) list.push(path.resolve(process.env.PCBQA_KICAD_CLI));
  if (process.platform === 'win32') {
    // winget instala KiCad por usuario, no en Program Files.
    for (const root of [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles]) {
      if (!root) continue;
      for (const v of ['10.0', '9.0', '8.0']) list.push(path.join(root, 'KiCad', v, 'bin', exe));
    }
  } else if (process.platform === 'darwin') {
    list.push('/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli');
  }
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) if (dir) list.push(path.join(dir, exe));
  return list;
}

/** Ruta de `kicad-cli`, o `null` si no está. `PCBQA_KICAD_CLI` manda sobre la búsqueda. */
export async function locateKicadCli(): Promise<string | null> {
  for (const c of candidates()) {
    try {
      await access(c);
      return c;
    } catch {
      // siguiente candidato
    }
  }
  return null;
}

export interface KicadCliStatus {
  available: boolean;
  version: string | null;
  error: string | null;
}

/** Ejecuta `kicad-cli version` sin shell, con límite de tiempo y de salida. */
export async function kicadCliStatus(): Promise<KicadCliStatus> {
  const bin = await locateKicadCli();
  if (!bin) return { available: false, version: null, error: 'No se encontró kicad-cli. Define PCBQA_KICAD_CLI con su ruta.' };
  return new Promise((resolve) => {
    execFile(/* turbopackIgnore: true */ bin, ['version'], { timeout: VERSION_TIMEOUT_MS, maxBuffer: VERSION_MAX_OUTPUT, env: kicadEnv(), windowsHide: true },
      (err, stdout) => {
        const version = String(stdout).trim();
        if (err || !version) resolve({ available: false, version: null, error: err ? err.message : 'kicad-cli no devolvió versión.' });
        else resolve({ available: true, version, error: null });
      });
  });
}
