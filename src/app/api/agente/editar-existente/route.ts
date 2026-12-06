import { z } from 'zod';
import { prepararEdicion, confirmarEdicion, ErrorEdicion } from '@/huecos/panel/editar-existente';
import { mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const Solicitud = z.object({ modo: z.enum(['previsualizar', 'aplicar']), baseRunId: z.string(), boardHash: hash, cambio: z.unknown(), propuestaHash: hash.optional(), aprobado: z.boolean().optional() });

export async function POST(request: Request) {
  if (!mismoOrigen(request)) return Response.json({ error: 'Origen no permitido.' }, { status: 403 });
  const lector = request.body?.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  if (lector) for (;;) {
    const { value, done } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > 32768) {
      await lector.cancel();
      return Response.json({ error: 'Solicitud demasiado grande.' }, { status: 413 });
    }
    partes.push(value);
  }
  const texto = Buffer.concat(partes).toString('utf8');
  try {
    const b = Solicitud.parse(JSON.parse(texto));
    if (b.modo === 'previsualizar') {
      const p = await prepararEdicion(b.baseRunId, b.boardHash, b.cambio);
      return Response.json({ previewHash: p.previewHash, propuestaHash: p.propuestaHash, descripcion: p.descripcion, requiresHumanApproval: true }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (!b.propuestaHash) return Response.json({ error: 'Previsualiza antes de aprobar.' }, { status: 400 });
    return Response.json(await confirmarEdicion(b.baseRunId, b.boardHash, b.cambio, b.propuestaHash, b.aprobado === true), { status: 201 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'No se pudo editar.' }, { status: e instanceof ErrorEdicion ? e.status : e instanceof z.ZodError || e instanceof SyntaxError ? 400 : 422 });
  }
}
