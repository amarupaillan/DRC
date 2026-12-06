/**
 * POST /api/agente/autonomo  { runId, alcance, pasosMax? }  →  NDJSON, un evento por línea.
 * El agente prueba cambios del catálogo en copias, corre el DRC real y se queda con lo que mejora
 * sin empeorar. El resultado es una revisión nueva; la original no cambia y una persona decide.
 */
import { z } from 'zod';
import { agenteOcupado, PASOS_MAX, resolverAutonomo, type Evento } from '@/huecos/agente/autonomo';
import { leerCorrida, runIdValido } from '@/server/runs/almacen';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// 300 s es el máximo que acepta Vercel (plan hobby); en local `next dev` no aplica límite.
export const maxDuration = 300;

const Cuerpo = z.object({
  runId: z.string(),
  alcance: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('todos') }),
    z.object({ tipo: z.literal('errores') }),
    z.object({ tipo: z.literal('regla'), ruleCode: z.string().regex(/^[a-z0-9_]{1,64}$/) }),
    z.object({ tipo: z.literal('hallazgo'), findingId: z.string().max(128) }),
  ]).default({ tipo: 'todos' }),
  pasosMax: z.number().int().min(1).max(PASOS_MAX).optional(),
});

export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  const cuerpo = Cuerpo.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) return error(400, `Cuerpo inválido: ${cuerpo.error.issues.map((i) => `${i.path.join('.') || 'cuerpo'}: ${i.message}`).join('; ')}.`);
  const { runId, alcance, pasosMax } = cuerpo.data;
  if (!runIdValido(runId)) return error(400, 'runId debe ser una corrida del servidor.');
  if (agenteOcupado()) return error(409, 'El agente ya está trabajando en otra revisión. Espera a que termine.');
  const base = await leerCorrida(runId);
  if (!base) return error(404, 'La corrida no existe.');
  if (base.result === 'tool_error' || base.result === 'not_executed') return error(422, 'La corrida no tiene un resultado del motor: no hay con qué comparar.');

  const codificar = new TextEncoder();
  const corte = new AbortController();
  req.signal.addEventListener('abort', () => corte.abort());
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const emitir = (e: Evento) => { try { ctrl.enqueue(codificar.encode(`${JSON.stringify(e)}\n`)); } catch { /* el cliente se fue */ } };
      try { await resolverAutonomo(base, alcance, { pasosMax, emitir, senal: corte.signal }); } catch { /* ya se emitió como evento */ }
      try { ctrl.close(); } catch { /* cerrado */ }
    },
    cancel() { corte.abort(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}
