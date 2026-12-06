import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { construirEscena, type Escena3D } from '../../../../plataforma/src/kicad/escena3d';
import { vistaReferencia, referenciaKiCad, referenciasKiCad } from '@/server/kicad/referencias';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const cache = new Map<string, { mtime: number; escena: Escena3D }>();

export async function GET(request: Request) {
  const ref = new URL(request.url).searchParams.get('ref') ?? '';
  const entrada = referenciaKiCad(ref);
  if (!entrada) return Response.json({ error: `Referencia desconocida. Usa una de: ${referenciasKiCad.join(', ')}.` }, { status: 404 });
  const file = path.join(process.cwd(), 'pcbqa', entrada.archivo);
  try {
    const mtime = statSync(file).mtimeMs;
    let hit = cache.get(ref);
    if (hit?.mtime !== mtime) {
      const escena = construirEscena(readFileSync(file, 'utf8'), entrada.nombre, entrada.contornoVisual);
      hit = { mtime, escena: vistaReferencia(ref, escena) };
      cache.set(ref, hit);
    }
    return Response.json({ escena: hit.escena }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo leer la placa KiCad.';
    return Response.json({ error: message }, { status: 422 });
  }
}
