import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { referenciaKiCad } from '@/server/kicad/referencias';
import { dirCorrida, leerCorrida, runIdValido } from '@/server/runs/almacen';
import { modelosNativos } from '@/huecos/panel/modelos-nativos';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, runId = q.get('runId'), ref = q.get('ref');
  if ((!runId && !ref) || (runId && ref)) return Response.json({ error: 'Elige una corrida o una referencia.' }, { status: 400 });
  try {
    let bytes: Buffer;
    if (runId) {
      if (!runIdValido(runId)) return Response.json({ error: 'Corrida inválida.' }, { status: 400 });
      const run = await leerCorrida(runId);
      if (!run) return Response.json({ error: 'La corrida no existe.' }, { status: 404 });
      bytes = await readFile(path.join(dirCorrida(runId), 'board.kicad_pcb'));
      if (createHash('sha256').update(bytes).digest('hex') !== run.boardHash) return Response.json({ error: 'La placa cambió desde su medición.' }, { status: 409 });
    } else {
      const referencia = referenciaKiCad(ref!);
      if (!referencia) return Response.json({ error: 'Referencia desconocida.' }, { status: 404 });
      bytes = await readFile(path.join(process.cwd(), 'pcbqa', referencia.archivo));
    }
    const modelos = await modelosNativos(bytes);
    return new Response(new Uint8Array(modelos.bytes), { headers: { 'Content-Type': 'model/gltf-binary', 'Cache-Control': 'no-store', 'X-PCBQA-Board-Hash': modelos.boardHash } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'No se pudieron cargar las bibliotecas 3D.' }, { status: 422 });
  }
}
