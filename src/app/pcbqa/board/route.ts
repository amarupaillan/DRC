import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseBoard } from '../../../../prototipo-vite/src/lib/kicad';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Geometry-only local preview of the public CM4 IO design included in the repo. */
export async function GET() {
  if (process.env.NODE_ENV !== 'development') {
    return Response.json({ error: 'La vista Raspberry local solo está disponible en desarrollo.' }, { status: 404 });
  }
  const file = path.join(process.cwd(), 'pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb');
  if (!existsSync(file)) {
    return Response.json({ error: 'No se encontró el diseño de referencia en pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb.' }, { status: 404 });
  }
  try {
    const board = parseBoard(readFileSync(file, 'utf8'), 'Raspberry Pi CM4 IO · referencia del repositorio');
    return Response.json({ board }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo leer la placa KiCad.';
    return Response.json({ error: message }, { status: 422 });
  }
}
