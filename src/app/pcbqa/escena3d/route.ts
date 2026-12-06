import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { leerPi4, PI4_FILE, REVISION_PI4 } from '@/server/pi4-demo';
import { construirEscena, type Escena3D } from '../../../../plataforma/src/kicad/escena3d';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Placas de `pcbqa/` que se pueden pedir por nombre. Ninguna ruta del usuario llega al disco. */
const REFERENCIAS: Record<string, { archivo: string; nombre: string }> = {
  pi4: { archivo: PI4_FILE, nombre: 'Raspberry Pi 4 Model B rev. 1.4' },
  cm4io: { archivo: 'references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb', nombre: 'Raspberry Pi CM4 IO' },
  cm5io: { archivo: 'references/raspberry-pi/CM5IO/CM5IO.kicad_pcb', nombre: 'Raspberry Pi CM5 IO' },
  'fixture-A': { archivo: 'examples/kicad-10.0.8-sonda/A/placa.kicad_pcb', nombre: 'Fixture A' },
  'fixture-B': { archivo: 'examples/kicad-10.0.8-sonda/B/placa.kicad_pcb', nombre: 'Fixture B' },
};
// Rectangulo nominal de 85 x 56 mm alineado aproximadamente con J8 del boardview 1.4.
const contornoVisualPi4 = [101, 76, 186, 76, 186, 132, 101, 132, 101, 76];
const cache = new Map<string, { mtime: number; escena: Escena3D }>();

export async function GET(request: Request) {
  const ref = new URL(request.url).searchParams.get('ref') ?? '';
  if (process.env.NODE_ENV === 'development' && ref.startsWith('pi4-') && REVISION_PI4.test(ref.slice(4))) {
    try {
      const escena = construirEscena(leerPi4(ref.slice(4)), 'Raspberry Pi 4 Model B', contornoVisualPi4);
      return Response.json({ escena });
    } catch {
      return Response.json({ error: 'Revisi\u00f3n de demo no disponible.' }, { status: 404 });
    }
  }
  const entrada = Object.hasOwn(REFERENCIAS, ref) ? REFERENCIAS[ref] : undefined;
  if (!entrada) return Response.json({ error: `Referencia desconocida. Usa una de: ${Object.keys(REFERENCIAS).join(', ')}.` }, { status: 404 });
  const file = path.join(process.cwd(), 'pcbqa', entrada.archivo);
  try {
    const mtime = statSync(file).mtimeMs;
    let hit = cache.get(ref);
    if (hit?.mtime !== mtime) {
      hit = { mtime, escena: construirEscena(readFileSync(file, 'utf8'), entrada.nombre, ref === 'pi4' ? contornoVisualPi4 : undefined) };
      cache.set(ref, hit);
    }
    return Response.json({ escena: hit.escena }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo leer la placa KiCad.';
    return Response.json({ error: message }, { status: 422 });
  }
}
