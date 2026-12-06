import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { dirCorrida, runIdValido } from '@/server/runs/almacen';
import { error } from '@/server/runs/http';
import { parseBoard } from '../../../../../prototipo-vite/src/lib/kicad';
import { graficaProducto } from '@/huecos/panel/geometria-producto';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Geometría 2D (o el .kicad_pcb con `formato=kicad`) de la placa de una corrida real, leída de la copia que recibió el motor. */
export async function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get('runId') ?? '';
  if (!runIdValido(runId)) return error(400, 'runId inválido.');
  let texto: string;
  try { texto = await readFile(path.join(dirCorrida(runId), PCBQA_RUN_FILES.board), 'utf8'); } catch { return error(404, 'La corrida no tiene placa guardada.'); }
  // `formato=kicad`: el archivo tal cual, para que el navegador lo convierta a 3D.
  if (new URL(req.url).searchParams.get('formato') === 'kicad') {
    return new Response(texto, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  try {
    const board = parseBoard(texto, `${runId}/${PCBQA_RUN_FILES.board}`);
    const grafica = graficaProducto(texto, board);
    return Response.json({ board, grafica }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    // El archivo existe pero no es una placa (por ejemplo, una corrida con error del motor): no hay geometría que dibujar.
    return Response.json({ board: null, motivo: e instanceof Error ? e.message : 'No se pudo leer la placa.' }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
