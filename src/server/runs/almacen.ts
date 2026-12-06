/**
 * Lectura de lo que dejó el ejecutor en `<stateDir>/pcbqa/runs/<runId>/`.
 * El `runId` llega del navegador: se valida contra un patrón antes de tocar el disco.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { PcbQaRun, type PcbQaRun as Run } from '@/contracts/pcbqa';
import type { Metricas } from '@/huecos/metricas/medir';
import { carpetaCorridas, type Origen, type ReglasCongeladas } from './ejecutar';

const RUN_ID = /^run-\d{14}-[0-9a-f]{6}$/;
export const runIdValido = (id: string) => RUN_ID.test(id);

export function dirCorrida(runId: string, carpeta = carpetaCorridas()): string {
  if (!runIdValido(runId)) throw new Error('runId inválido.');
  return path.join(carpeta, runId);
}

const json = async <T>(f: string): Promise<T | null> => {
  try { return JSON.parse(await readFile(f, 'utf8')) as T; } catch { return null; }
};

export async function leerCorrida(runId: string): Promise<Run | null> {
  const r = PcbQaRun.safeParse(await json(path.join(dirCorrida(runId), 'run.json')));
  return r.success ? r.data : null;
}

export async function listarCorridas(carpeta = carpetaCorridas()): Promise<Run[]> {
  let ids: string[];
  try { ids = (await readdir(carpeta)).filter(runIdValido); } catch { return []; }
  const runs = (await Promise.all(ids.map(async (id) => {
    const r = PcbQaRun.safeParse(await json(path.join(carpeta, id, 'run.json')));
    return r.success ? r.data : null;
  }))).filter((r): r is Run => r !== null);
  return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export const leerMetricas = (runId: string) => json<Metricas>(path.join(dirCorrida(runId), 'metricas.json'));
export const leerReglas = (runId: string) => json<ReglasCongeladas>(path.join(dirCorrida(runId), 'reglas.json'));
export const leerOrigen = (runId: string) => json<Origen>(path.join(dirCorrida(runId), 'origen.json'));
