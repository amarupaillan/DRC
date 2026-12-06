import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseBoard } from '../../../../prototipo-vite/src/lib/kicad';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Geometry-only local preview of Raspberry Pi references included in the repo. */
export async function GET(request: Request) {
  if (process.env.NODE_ENV !== 'development') {
    return Response.json({ error: 'La vista Raspberry local solo está disponible en desarrollo.' }, { status: 404 });
  }
  const pi4 = new URL(request.url).searchParams.get('model') === 'pi4';
  const relativeFile = pi4 ? 'pi4-boardview/1.4/pi4_rev_1.4.kicad_pcb' : 'CM4IO/CM4IOv5.kicad_pcb';
  const file = path.join(process.cwd(), 'pcbqa/references/raspberry-pi', relativeFile);
  if (!existsSync(file)) {
    return Response.json({ error: `No se encontró el diseño de referencia: ${relativeFile}` }, { status: 404 });
  }
  try {
    const board = parseBoard(readFileSync(file, 'utf8'), pi4 ? 'Raspberry Pi 4 Model B' : 'Raspberry Pi CM4 IO · referencia del repositorio');
    return Response.json({ board }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo leer la placa KiCad.';
    return Response.json({ error: message }, { status: 422 });
  }
}
