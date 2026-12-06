import { z } from 'zod';
import { error, mismoOrigen } from '@/server/runs/http';
import { corridaDesdeReferencia, REFERENCIAS_EDITABLES } from '@/server/runs/referencia';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const Cuerpo = z.object({ referencia: z.enum(REFERENCIAS_EDITABLES) }).strict();

/**
 * Abre una referencia del repo como corrida editable: ejecuta el DRC real sobre una copia.
 * 201 si creó la corrida, 200 si ya existía una con la misma placa. Cuerpo: `{ run, creada }`.
 */
export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  let datos: unknown;
  try { datos = await req.json(); } catch { return error(400, 'El cuerpo no es JSON.'); }
  const p = Cuerpo.safeParse(datos);
  if (!p.success) return error(400, `Referencia no permitida. Valores aceptados: ${REFERENCIAS_EDITABLES.join(', ')}.`);
  try {
    const { run, creada } = await corridaDesdeReferencia(p.data.referencia);
    return Response.json({ run, creada }, { status: creada ? 201 : 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return error(500, `No se pudo abrir la referencia: ${e instanceof Error ? e.message : String(e)}`);
  }
}
