/**
 * GET  /api/contexto/ficha             → { ficha: FichaGuardada | null }  (la más reciente)
 * POST /api/contexto/ficha { respuestas } → 201 { ficha }
 * El servidor reconstruye la ficha desde las respuestas con el mismo árbol que ve la persona.
 */
import { guardarFicha, leerUltimaFicha } from '@/huecos/contexto/almacenFicha';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_CUERPO = 16 * 1024;

export async function GET() {
  return Response.json({ ficha: await leerUltimaFicha() });
}

export async function POST(request: Request) {
  if (!mismoOrigen(request)) return error(403, 'Origen no permitido.');
  const cuerpo = await request.text();
  if (Buffer.byteLength(cuerpo, 'utf8') > MAX_CUERPO) return Response.json({ error: `El cuerpo supera ${MAX_CUERPO} bytes.` }, { status: 413 });
  let datos: unknown;
  try {
    datos = JSON.parse(cuerpo);
  } catch {
    return Response.json({ error: 'El cuerpo no es JSON.' }, { status: 400 });
  }
  const r = await guardarFicha(datos);
  if (!r.ok) return Response.json({ error: r.motivo }, { status: 400 });
  return Response.json({ ficha: r.ficha }, { status: 201 });
}
