/**
 * POST /api/agente/decisiones  { paquete, respuesta, decision, motivo }  →  201 Decision
 * GET  /api/agente/decisiones?runId=&findingId=  →  { decisiones, ilegibles, carpeta }
 * Solo se decide sobre respuestas que pasan la validación: se vuelve a validar acá.
 */
import type { NextRequest } from 'next/server';
import { guardarDecision, listarDecisiones } from '@/huecos/aprendizaje/almacen';
import { validarRespuesta } from '@/huecos/agente/validar';
import { validarPaquete } from '@/huecos/contexto/paquete';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_CUERPO = 96 * 1024;

export async function POST(request: Request) {
  const cuerpo = await request.text();
  if (Buffer.byteLength(cuerpo, 'utf8') > MAX_CUERPO) return Response.json({ error: `El cuerpo supera ${MAX_CUERPO} bytes.` }, { status: 413 });
  let datos: Record<string, unknown>;
  try {
    datos = JSON.parse(cuerpo);
  } catch {
    return Response.json({ error: 'El cuerpo no es JSON.' }, { status: 400 });
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return Response.json({ error: 'El cuerpo debe ser un objeto JSON.' }, { status: 400 });

  const paquete = validarPaquete(datos.paquete);
  if (!paquete.ok) return Response.json({ error: paquete.motivo }, { status: 400 });
  if (datos.decision !== 'aprobada' && datos.decision !== 'rechazada') {
    return Response.json({ error: 'La decisión debe ser «aprobada» o «rechazada».' }, { status: 400 });
  }
  const motivo = typeof datos.motivo === 'string' ? datos.motivo.trim() : '';
  if (!motivo) return Response.json({ error: 'Falta el motivo de la decisión.' }, { status: 400 });
  if (motivo.length > 2000) return Response.json({ error: 'El motivo supera 2000 caracteres.' }, { status: 400 });

  const v = validarRespuesta(paquete.paquete, datos.respuesta);
  if (v.estado !== 'aceptada') {
    return Response.json({ error: 'La respuesta no pasa la validación; no se guarda una decisión sobre ella.', motivos: v.motivos }, { status: 422 });
  }

  const d = await guardarDecision({ decision: datos.decision, motivo, paquete: paquete.paquete, respuesta: v.respuesta });
  return Response.json(d, { status: 201 });
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const lectura = await listarDecisiones({ runId: q.get('runId') ?? undefined, findingId: q.get('findingId') ?? undefined });
  return Response.json({ ...lectura, carpeta: 'stateDir/pcbqa/aprendizaje' });
}
