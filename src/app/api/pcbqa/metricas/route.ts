import { leerMetricas, leerOrigen, leerReglas, runIdValido } from '@/server/runs/almacen';
import { error } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Métricas, reglas congeladas y origen (si la corrida salió de una edición) de una corrida real. */
export async function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get('runId') ?? '';
  if (!runIdValido(runId)) return error(400, 'runId inválido.');
  const [metricas, reglas, origen] = await Promise.all([leerMetricas(runId), leerReglas(runId), leerOrigen(runId)]);
  return Response.json({ metricas, reglas, origen }, { headers: { 'Cache-Control': 'no-store' } });
}
