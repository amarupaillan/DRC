import { z } from 'zod';
import { Cambio } from '@/huecos/edicion/cambios';
import { editarPi4, limitesPi4, moverPiezaPi4, REVISION_PI4 } from '@/server/pi4-demo';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Demo local: edita la Pi 4 en una copia, tras la confirmación de una persona.
 * - `{ ref, x, y, confirmado }`: mueve una pieza a una posición absoluta, partiendo del original.
 * - `{ base, cambio, confirmado }`: aplica un cambio del catálogo (lo que propuso el chat) sobre la revisión `base`.
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development') return error(404, 'Demo local.');
  if (!mismoOrigen(request)) return error(403, 'Origen no permitido.');
  const cuerpo = await request.json().catch(() => null);
  const Edicion = z.object({ base: z.string().regex(REVISION_PI4).nullable().default(null), cambio: Cambio, confirmado: z.literal(true) });
  const edicion = Edicion.safeParse(cuerpo);
  if (edicion.success) {
    try {
      const r = editarPi4(edicion.data.base, edicion.data.cambio);
      return Response.json({ ...r, vistaPrevia: `/pcbqa?placa=pi4&pi4Revision=${r.revision}` }, { status: 201 });
    } catch (e) {
      return error(422, e instanceof Error ? e.message : 'No se pudo crear la revisión.');
    }
  }
  const [x0, y0, x1, y1] = limitesPi4();
  const Entrada = z.object({
    ref: z.string().regex(/^[A-Z][A-Z0-9_-]{0,31}$/),
    x: z.number().min(x0).max(x1),
    y: z.number().min(y0).max(y1),
    confirmado: z.literal(true),
  });
  const entrada = Entrada.safeParse(cuerpo);
  if (!entrada.success) return error(400, 'Indica el cambio (o referencia y destino dentro de la placa) y la confirmación.');
  const { ref, x, y } = entrada.data;
  try {
    const cambio = moverPiezaPi4(ref, x, y);
    return Response.json({ ...cambio, vistaPrevia: `/pcbqa?placa=pi4&pi4Revision=${cambio.revision}` }, { status: 201 });
  } catch (e) {
    return error(422, e instanceof Error ? e.message : 'No se pudo crear la revisión.');
  }
}
