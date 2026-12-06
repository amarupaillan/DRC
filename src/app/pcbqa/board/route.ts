import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseBoard } from '../../../../prototipo-vite/src/lib/kicad';
import { graficaProducto } from '@/huecos/panel/geometria-producto';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Vista de la geometría pública de CM4 IO incluida en el repositorio. */
export async function GET() {
  const file = path.join(process.cwd(), 'pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb');
  if (!existsSync(file)) {
    return Response.json({ error: 'No se encontró el diseño de referencia en pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb.' }, { status: 404 });
  }
  try {
    const texto = readFileSync(file, 'utf8');
    const board = parseBoard(texto, 'Raspberry Pi CM4 IO · referencia del repositorio');
    const grafica = graficaProducto(texto, board);
    return Response.json({ board, grafica }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo leer la placa KiCad.';
    return Response.json({ error: message }, { status: 422 });
  }
}
