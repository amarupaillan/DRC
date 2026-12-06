import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { dirCorrida, leerCorrida, runIdValido } from '@/server/runs/almacen';
import { error } from '@/server/runs/http';
import { inventariarCopia } from '@/server/runs/inventario';
import { referenciaKiCad } from '@/server/kicad/referencias';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Inventario de la copia exacta que recibió KiCad, sin modificar la corrida. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const ref = params.get('ref');
  if (ref !== null) {
    if (params.has('runId')) return error(400, 'Elige una referencia o una corrida.');
    const referencia = referenciaKiCad(ref);
    if (!referencia) return error(404, 'La referencia no existe.');
    const placa = await readFile(path.join(process.cwd(), 'pcbqa', referencia.archivo)).catch(() => null);
    if (!placa) return error(404, 'La referencia no tiene placa guardada.');
    try {
      return Response.json(
        { ref, inventario: inventariarCopia(placa) },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    } catch (e) {
      return error(422, e instanceof Error ? e.message : 'No se pudo inventariar la referencia.');
    }
  }
  const runId = params.get('runId') ?? '';
  if (!runIdValido(runId)) return error(400, 'runId inválido.');
  const run = await leerCorrida(runId);
  if (!run) return error(404, 'No se encontró la corrida.');

  const placa = await readFile(path.join(dirCorrida(runId), PCBQA_RUN_FILES.board)).catch(() => null);
  if (!placa) return error(404, 'La corrida no tiene placa guardada.');

  try {
    const inventario = inventariarCopia(placa, run.boardHash);
    if (!inventario) return error(409, 'La copia de la placa no coincide con el hash de la corrida.');
    return Response.json(
      { runId, boardHash: run.boardHash, inventario },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    return error(422, e instanceof Error ? e.message : 'No se pudo inventariar la placa.');
  }
}
