/**
 * Cuenta las corridas reales que el servidor dejó en `<stateDir>/pcbqa/runs/<runId>/` (RU-4).
 * Las sondas del carril Panel la usan para no decir `conectado` sin datos reales.
 * No asume el nombre del archivo: toma el primer `.json` de cada carpeta que cumpla `PcbQaRun`.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { PcbQaRun } from '@/contracts/pcbqa';
import { stateDir } from '@/server/state';

const MAX_CARPETAS = 500;

export async function leerCorridasReales(): Promise<PcbQaRun[]> {
  const dir = path.join(stateDir(), 'pcbqa', 'runs');
  let carpetas: string[];
  try {
    carpetas = (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).slice(0, MAX_CARPETAS);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  const reales: PcbQaRun[] = [];
  for (const c of carpetas) {
    const archivos = (await readdir(path.join(dir, c)).catch(() => [] as string[])).filter((a) => a.endsWith('.json'));
    for (const a of archivos) {
      try {
        const run = PcbQaRun.safeParse(JSON.parse(await readFile(path.join(dir, c, a), 'utf8')));
        if (run.success) {
          if (!run.data.isSampleData) reales.push(run.data);
          break;
        }
      } catch {
        // `drc.json` y otros archivos que no son un PcbQaRun: se siguen buscando.
      }
    }
  }
  return reales;
}

export async function contarCorridasReales(): Promise<number> {
  return (await leerCorridasReales()).length;
}
