import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseBoard } from '../../../../prototipo-vite/src/lib/kicad';
import { graficaProducto } from '@/huecos/panel/geometria-producto';
import { referenciaKiCad } from '@/server/kicad/referencias';
import { archivoPi4, REVISION_PI4 } from '@/server/pi4-demo';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Vista 2D de las referencias Raspberry Pi incluidas en el repositorio. */
export async function GET(request: Request) {
  const modelo = new URL(request.url).searchParams.get('model') ?? 'cm4io';
  const referencia = referenciaKiCad(modelo);
  if (!referencia || (modelo !== 'cm4io' && modelo !== 'pi4')) {
    return Response.json({ error: 'Referencia Raspberry Pi desconocida.' }, { status: 404 });
  }
  // Una copia de demo de la Pi 4 (`revision` = su sha256) solo se abre en desarrollo.
  const revision = modelo === 'pi4' && process.env.NODE_ENV === 'development'
    ? new URL(request.url).searchParams.get('revision') : null;
  if (revision && !REVISION_PI4.test(revision)) return Response.json({ error: 'Revisión inválida.' }, { status: 400 });
  const file = revision ? archivoPi4(revision) : path.join(process.cwd(), 'pcbqa', referencia.archivo);
  if (!existsSync(file)) {
    return Response.json({ error: revision ? 'Revisión de demo no disponible.' : 'No se encontró la placa de referencia.' }, { status: 404 });
  }
  try {
    const texto = readFileSync(file, 'utf8');
    const board = parseBoard(texto, referencia.nombre);
    const borde = referencia.contornoVisual;
    if (borde && board.edges.length === 0) {
      for (let i = 0; i + 3 < borde.length; i += 2) {
        board.edges.push([{ x: borde[i], y: borde[i + 1] }, { x: borde[i + 2], y: borde[i + 3] }]);
      }
      board.bbox = [Math.min(board.bbox[0], borde[0]), Math.min(board.bbox[1], borde[1]),
        Math.max(board.bbox[2], borde[4]), Math.max(board.bbox[3], borde[5])];
    }
    const grafica = graficaProducto(texto, board);
    return Response.json({ board, grafica }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo leer la placa KiCad.';
    return Response.json({ error: message }, { status: 422 });
  }
}
