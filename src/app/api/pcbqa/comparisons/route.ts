import { leerCorrida, runIdValido } from '@/server/runs/almacen';
import { comparar, guardarComparacion, listarComparaciones } from '@/server/runs/comparar';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return Response.json(await listarComparaciones(), { headers: { 'Cache-Control': 'no-store' } });
}

/** Cuerpo `{ baseRunId, headRunId }`. Responde la comparación y la guarda. */
export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  const body = (await req.json().catch(() => null)) as { baseRunId?: unknown; headRunId?: unknown } | null;
  const a = String(body?.baseRunId ?? ''), b = String(body?.headRunId ?? '');
  if (!runIdValido(a) || !runIdValido(b)) return error(400, 'baseRunId y headRunId deben ser corridas del servidor.');
  if (a === b) return error(400, 'Elige dos corridas distintas.');
  const [base, head] = await Promise.all([leerCorrida(a), leerCorrida(b)]);
  if (!base || !head) return error(404, 'Una de las corridas no existe en el servidor.');
  const c = comparar(base, head);
  await guardarComparacion(c);
  return Response.json(c, { status: 201 });
}
