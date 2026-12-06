/**
 * GET /api/agente/acciones?runId=…  →  { planes, generales }
 * Acciones rápidas por hallazgo y problemas generales por regla, calculados sobre la copia de la
 * placa que recibió el motor. Solo lee: aplicar un cambio es POST /api/pcbqa/edicion.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { planearCorrida } from '@/huecos/agente/acciones';
import { dirCorrida, leerCorrida, runIdValido } from '@/server/runs/almacen';
import { error } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get('runId') ?? '';
  if (!runIdValido(runId)) return error(400, 'runId debe ser una corrida del servidor.');
  const run = await leerCorrida(runId);
  if (!run) return error(404, 'La corrida no existe.');
  let placa: string;
  try { placa = await readFile(path.join(dirCorrida(runId), PCBQA_RUN_FILES.board), 'utf8'); } catch { return error(404, 'La corrida no tiene placa guardada.'); }
  try {
    return Response.json(planearCorrida(run, placa), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return error(422, e instanceof Error ? e.message : 'No se pudo leer la placa.');
  }
}
