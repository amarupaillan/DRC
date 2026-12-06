import { z } from 'zod';
import { limitesPi4, moverPiezaPi4 } from '@/server/pi4-demo';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Demo local: mueve una pieza de la Pi 4 en una copia, tras la confirmación de una persona. */
export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development') return error(404, 'Demo local.');
  if (!mismoOrigen(request)) return error(403, 'Origen no permitido.');
  const [x0, y0, x1, y1] = limitesPi4();
  const Entrada = z.object({
    ref: z.string().regex(/^[A-Z][A-Z0-9_-]{0,31}$/),
    x: z.number().min(x0).max(x1),
    y: z.number().min(y0).max(y1),
    confirmado: z.literal(true),
  });
  const entrada = Entrada.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return error(400, 'Indica referencia, destino dentro de la placa y confirmación.');
  const { ref, x, y } = entrada.data;
  try {
    const cambio = moverPiezaPi4(ref, x, y);
    return Response.json({ ...cambio, vistaPrevia: `/pcbqa?placa=pi4&pi4Revision=${cambio.revision}` }, { status: 201 });
  } catch (e) {
    return error(422, e instanceof Error ? e.message : 'No se pudo crear la revisión.');
  }
}
