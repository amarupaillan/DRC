/**
 * GET  /api/agente/simplificar?runId=…  →  anatomía de la revisión: piezas con rol, riesgo, qué
 *      revelaría que hacía falta y las protegidas por defecto (paso 1 del algoritmo).
 * POST /api/agente/simplificar  { runId, protegidas, intentosMax?, generacionesMax?, margenContornoMm? }
 *      →  NDJSON, un evento por línea. Quita piezas en copias, el DRC real decide, y cada generación
 *      que quita algo queda como revisión nueva. La original no cambia y una persona decide.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { leerAnatomia } from '@/huecos/edicion/anatomia';
import { GENERACIONES_MAX, INTENTOS_MAX, simplificadorOcupado, simplificarPlaca, type EventoSimplificar } from '@/huecos/agente/simplificar';
import { dirCorrida, leerCorrida, runIdValido } from '@/server/runs/almacen';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 900;

export async function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get('runId') ?? '';
  if (!runIdValido(runId)) return error(400, 'runId debe ser una corrida del servidor.');
  const texto = await readFile(path.join(dirCorrida(runId), PCBQA_RUN_FILES.board), 'utf8').catch(() => null);
  if (!texto) return error(404, 'La corrida no tiene placa guardada.');
  try {
    return Response.json({ runId, anatomia: leerAnatomia(texto), ocupado: simplificadorOcupado() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return error(422, `No se pudo leer la placa: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const Cuerpo = z.object({
  runId: z.string(),
  protegidas: z.array(z.string().max(64)).max(2000),
  intentosMax: z.number().int().min(1).max(INTENTOS_MAX).optional(),
  generacionesMax: z.number().int().min(1).max(GENERACIONES_MAX).optional(),
  margenContornoMm: z.number().min(0.25).max(20).nullable().optional(),
});

export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  const cuerpo = Cuerpo.safeParse(await req.json().catch(() => null));
  if (!cuerpo.success) return error(400, `Cuerpo inválido: ${cuerpo.error.issues.map((i) => `${i.path.join('.') || 'cuerpo'}: ${i.message}`).join('; ')}.`);
  const { runId, ...opciones } = cuerpo.data;
  if (!runIdValido(runId)) return error(400, 'runId debe ser una corrida del servidor.');
  if (simplificadorOcupado()) return error(409, 'Ya hay una simplificación en curso. Espera a que termine.');
  const base = await leerCorrida(runId);
  if (!base) return error(404, 'La corrida no existe.');
  if (base.isSampleData) return error(422, 'La revisión es de ejemplo: no tiene placa en el servidor.');
  if (base.result === 'tool_error' || base.result === 'not_executed') return error(422, 'La corrida no tiene un resultado del motor: no hay con qué comparar.');

  const codificar = new TextEncoder();
  const corte = new AbortController();
  req.signal.addEventListener('abort', () => corte.abort());
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const emitir = (e: EventoSimplificar) => { try { ctrl.enqueue(codificar.encode(`${JSON.stringify(e)}\n`)); } catch { /* el cliente se fue */ } };
      try { await simplificarPlaca(base, { ...opciones, emitir, senal: corte.signal }); } catch { /* ya se emitió como evento */ }
      try { ctrl.close(); } catch { /* cerrado */ }
    },
    cancel() { corte.abort(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}
