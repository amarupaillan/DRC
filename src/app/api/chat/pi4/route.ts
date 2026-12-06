import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { ErrorClaude } from '@/huecos/agente/claude';
import { responderChat } from '@/huecos/agente/chat';
import { leerSesion, olvidarSesion, soltarTurno, tomarTurno } from '@/huecos/agente/sesiones';
import { validarAcciones } from '@/huecos/contexto/chat';
import { contextoPi4, REVISION_PI4 } from '@/server/pi4-demo';
import { error, mismoOrigen } from '@/server/runs/http';
import { stateDir } from '@/server/state';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 130;

/** Una sesión del agente para la Pi 4, aparte de las corridas: la placa de referencia no tiene corrida de DRC. */
const PROYECTO = 'raspberry-pi4';

const Peticion = z.object({
  revision: z.string().regex(REVISION_PI4).nullable().default(null),
  mensaje: z.string().trim().min(1).max(2000),
  historial: z.array(z.object({ rol: z.enum(['persona', 'agente']), texto: z.string().max(4000) })).max(20).default([]),
});

const local = (req: Request) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.get('host') ?? '');
const registro = () => path.join(stateDir(), 'pcbqa', 'chat', `${PROYECTO}.jsonl`);
async function anotar(linea: unknown) {
  await mkdir(path.dirname(registro()), { recursive: true });
  await appendFile(registro(), `${JSON.stringify(linea)}\n`);
}
const soloDesarrollo = () => process.env.NODE_ENV !== 'development';

/** Conversación vigente de la Pi 4 (desde el último reinicio) y su sesión. */
export async function GET(req: Request) {
  if (soloDesarrollo()) return error(404, 'Demo local.');
  if (!local(req)) return error(403, 'El chat solo acepta peticiones del panel local.');
  const lineas = (await readFile(registro(), 'utf8').catch(() => '')).split('\n').filter(Boolean)
    .map((l) => { try { return JSON.parse(l) as Record<string, unknown>; } catch { return null; } }).filter((x): x is Record<string, unknown> => !!x);
  const desde = lineas.map((l) => !!l.reinicio).lastIndexOf(true) + 1;
  const intercambios = lineas.slice(desde).filter((l) => l.respuesta).slice(-30);
  return Response.json({ sesion: await leerSesion(PROYECTO), intercambios }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(req: Request) {
  if (soloDesarrollo()) return error(404, 'Demo local.');
  if (!local(req) || !mismoOrigen(req)) return error(403, 'El chat solo acepta peticiones del panel local.');
  await olvidarSesion(PROYECTO);
  await anotar({ reinicio: new Date().toISOString() });
  return Response.json({ ok: true });
}

/**
 * Un mensaje sobre la Pi 4 → respuesta del agente (skill knowledge-drc, sesión persistente). El paquete lo
 * arma el servidor con las piezas de la revisión pedida; el agente solo propone mover o quitar piezas.
 * Responde como Server-Sent Events: `paso`, `fin` o `error`.
 */
export async function POST(req: Request) {
  if (soloDesarrollo()) return error(404, 'Demo local.');
  if (!local(req) || !mismoOrigen(req)) return error(403, 'El chat solo acepta peticiones del panel local.');
  const p = Peticion.safeParse(await req.json().catch(() => null));
  if (!p.success) return error(400, `Petición inválida: ${p.error.issues[0]?.message}.`);
  let paquete: ReturnType<typeof contextoPi4>;
  try { paquete = contextoPi4(p.data.revision); } catch { return error(404, 'La revisión de la Pi 4 no existe.'); }
  if (!tomarTurno(PROYECTO)) return error(409, 'El agente ya está respondiendo otro mensaje sobre la Pi 4.');

  const codificar = new TextEncoder();
  const cuerpo = new ReadableStream<Uint8Array>({
    async start(c) {
      const enviar = (evento: string, datos: unknown) => c.enqueue(codificar.encode(`event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`));
      try {
        const { texto, contexto } = paquete;
        const r = await responderChat({ projectId: PROYECTO }, contexto, { ...p.data, adjuntos: [], seleccionado: null },
          (crudas) => validarAcciones(crudas, texto, contexto), { alPaso: (t) => enviar('paso', { texto: t }) });
        await anotar({ fecha: new Date().toISOString(), revision: p.data.revision, mensaje: p.data.mensaje, respuesta: r });
        enviar('fin', r);
      } catch (e) {
        enviar('error', { error: e instanceof ErrorClaude || e instanceof Error ? e.message : 'El agente falló.' });
      } finally {
        soltarTurno(PROYECTO);
        c.close();
      }
    },
  });
  return new Response(cuerpo, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' } });
}
