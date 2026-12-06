import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { dirCorrida, runIdValido } from '@/server/runs/almacen';
import { error } from '@/server/runs/http';
import { parseBoard } from '../../../../../prototipo-vite/src/lib/kicad';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Geometría 2D de la placa de una corrida real, leída de la copia que recibió el motor. */
export async function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get('runId') ?? '';
  if (!runIdValido(runId)) return error(400, 'runId inválido.');
  let texto: string;
  try { texto = await readFile(path.join(dirCorrida(runId), PCBQA_RUN_FILES.board), 'utf8'); } catch { return error(404, 'La corrida no tiene placa guardada.'); }
  try {
    return Response.json({ board: parseBoard(texto, `${runId}/${PCBQA_RUN_FILES.board}`) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return error(422, e instanceof Error ? e.message : 'No se pudo leer la placa.');
  }
}
