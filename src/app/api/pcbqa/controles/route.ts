import { ejecutarControles, ultimoControl } from '@/huecos/datos-test/controles';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return Response.json(await ultimoControl(), { headers: { 'Cache-Control': 'no-store' } });
}

/** Vuelve a correr las placas de control con el motor real. */
export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  return Response.json(await ejecutarControles(), { status: 201 });
}
