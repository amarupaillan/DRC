import { z } from 'zod';
import { moverPiezaPi4 } from '@/server/pi4-demo';
import { error, mismoOrigen } from '@/server/runs/http';

const Entrada = z.object({
  ref: z.string().regex(/^[A-Z][A-Z0-9_-]{0,31}$/),
  x: z.number().min(101).max(186),
  y: z.number().min(76).max(132),
  confirmado: z.literal(true),
});

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development') return error(404, 'Demo local.');
  if (!mismoOrigen(request)) return error(403, 'Origen no permitido.');
  const entrada = Entrada.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return error(400, 'Indica referencia, destino dentro de la placa y confirmación.');
  const { ref, x, y } = entrada.data;
  try {
    const cambio = moverPiezaPi4(ref, x, y);
    const url = '/pcbqa?pi4Revision=' + cambio.revision;
    return Response.json({ ...cambio, vistaPrevia: url }, { status: 201 });
  } catch (e) {
    return error(422, e instanceof Error ? e.message : 'No se pudo crear la revisión.');
  }
}
