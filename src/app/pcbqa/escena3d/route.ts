import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { construirEscena, type Escena3D } from '../../../../plataforma/src/kicad/escena3d';
import { vistaReferencia, referenciaKiCad, referenciasKiCad } from '@/server/kicad/referencias';
import { archivoPi4, REVISION_PI4 } from '@/server/pi4-demo';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const cache = new Map<string, { mtime: number; escena: Escena3D }>();

/** `pi4-<sha256>` abre una copia de demo de la Pi 4, solo en desarrollo. */
function revisionDemo(ref: string): string | null {
  if (process.env.NODE_ENV !== 'development' || !ref.startsWith('pi4-')) return null;
  const revision = ref.slice(4);
  return REVISION_PI4.test(revision) ? revision : null;
}

export async function GET(request: Request) {
  const ref = new URL(request.url).searchParams.get('ref') ?? '';
  const revision = revisionDemo(ref);
  const entrada = referenciaKiCad(revision ? 'pi4' : ref);
  if (!entrada) return Response.json({ error: `Referencia desconocida. Usa una de: ${referenciasKiCad.join(', ')}.` }, { status: 404 });
  const file = revision ? archivoPi4(revision) : path.join(process.cwd(), 'pcbqa', entrada.archivo);
  try {
    const mtime = statSync(file).mtimeMs;
    let hit = cache.get(ref);
    if (hit?.mtime !== mtime) {
      const escena = construirEscena(readFileSync(file, 'utf8'), entrada.nombre, entrada.contornoVisual);
      hit = { mtime, escena: vistaReferencia(revision ? 'pi4' : ref, escena) };
      cache.set(ref, hit);
      // Las copias de demo se nombran por hash: se acota la caché para que no crezca con cada edición.
      if (cache.size > referenciasKiCad.length + 4) cache.delete(cache.keys().next().value!);
    }
    return Response.json({ escena: hit.escena }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (revision) return Response.json({ error: 'Revisión de demo no disponible.' }, { status: 404 });
    const message = error instanceof Error ? error.message : 'No se pudo leer la placa KiCad.';
    return Response.json({ error: message }, { status: 422 });
  }
}
