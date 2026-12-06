import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PCBQA_ID_PATTERN, PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { ErrorClaude } from '@/huecos/agente/claude';
import { responderChat } from '@/huecos/agente/chat';
import { leerUltimaFicha } from '@/huecos/contexto/almacenFicha';
import { armarContextoChat, validarAcciones } from '@/huecos/contexto/chat';
import { leerSesion, olvidarSesion, soltarTurno, tomarTurno } from '@/huecos/agente/sesiones';
import { dirCorrida, leerCorrida, leerMetricas, runIdValido } from '@/server/runs/almacen';
import { error, mismoOrigen } from '@/server/runs/http';
import { stateDir } from '@/server/state';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 130;

const Peticion = z.object({
  runId: z.string().refine(runIdValido, 'runId inválido'),
  mensaje: z.string().trim().min(1).max(2000),
  historial: z.array(z.object({ rol: z.enum(['persona', 'agente']), texto: z.string().max(4000) })).max(20).default([]),
  adjuntos: z.array(z.string().max(64)).max(20).default([]),
  seleccionado: z.string().max(64).nullable().default(null),
});

const local = (req: Request) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.get('host') ?? '');
const registro = (projectId: string) => path.join(stateDir(), 'pcbqa', 'chat', `${projectId}.jsonl`);
async function anotar(projectId: string, linea: unknown) {
  await mkdir(path.dirname(registro(projectId)), { recursive: true });
  await appendFile(registro(projectId), `${JSON.stringify(linea)}\n`);
}
const proyecto = (req: Request) => {
  const id = new URL(req.url).searchParams.get('projectId') ?? '';
  return PCBQA_ID_PATTERN.test(id) ? id : null;
};

/** Historial de la conversación vigente del proyecto (desde el último reinicio) y su sesión. */
export async function GET(req: Request) {
  if (!local(req)) return error(403, 'El chat solo acepta peticiones del panel local.');
  const projectId = proyecto(req);
  if (!projectId) return error(400, 'projectId inválido.');
  const lineas = (await readFile(registro(projectId), 'utf8').catch(() => '')).split('\n').filter(Boolean)
    .map((l) => { try { return JSON.parse(l) as Record<string, unknown>; } catch { return null; } }).filter((x): x is Record<string, unknown> => !!x);
  const desde = lineas.map((l) => !!l.reinicio).lastIndexOf(true) + 1;
  const intercambios = lineas.slice(desde).filter((l) => l.respuesta).slice(-30);
  return Response.json({ sesion: await leerSesion(projectId), intercambios }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Nueva conversación: el proyecto olvida su sesión; la próxima pregunta abre otra. */
export async function DELETE(req: Request) {
  if (!local(req) || !mismoOrigen(req)) return error(403, 'El chat solo acepta peticiones del panel local.');
  const projectId = proyecto(req);
  if (!projectId) return error(400, 'projectId inválido.');
  await olvidarSesion(projectId);
  await anotar(projectId, { reinicio: new Date().toISOString() });
  return Response.json({ ok: true });
}

/**
 * Un mensaje del chat → respuesta del agente (sesión persistente del proyecto, skill knowledge-drc).
 * Responde como Server-Sent Events: `paso` mientras trabaja, `fin` con la respuesta o `error`.
 */
export async function POST(req: Request) {
  if (!local(req) || !mismoOrigen(req)) return error(403, 'El chat solo acepta peticiones del panel local.');
  const p = Peticion.safeParse(await req.json().catch(() => null));
  if (!p.success) return error(400, `Petición inválida: ${p.error.issues[0]?.message}.`);
  const run = await leerCorrida(p.data.runId);
  if (!run) return error(404, 'La revisión no existe en el servidor.');
  const placa = await readFile(path.join(dirCorrida(run.runId), PCBQA_RUN_FILES.board), 'utf8').catch(() => null);
  if (!placa) return error(404, 'La revisión no tiene placa guardada.');
  if (!tomarTurno(run.projectId)) return error(409, 'El agente ya está respondiendo otro mensaje de este proyecto.');

  const codificar = new TextEncoder();
  const cuerpo = new ReadableStream<Uint8Array>({
    async start(c) {
      const enviar = (evento: string, datos: unknown) => c.enqueue(codificar.encode(`event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`));
      try {
        const contexto = armarContextoChat(run, placa, await leerMetricas(run.runId), p.data, await leerUltimaFicha().catch(() => null));
        const r = await responderChat(run, contexto, p.data, (crudas) => validarAcciones(crudas, placa, contexto), { alPaso: (texto) => enviar('paso', { texto }) });
        await anotar(run.projectId, { fecha: new Date().toISOString(), runId: run.runId, mensaje: p.data.mensaje, respuesta: r });
        enviar('fin', r);
      } catch (e) {
        const mensaje = e instanceof ErrorClaude || e instanceof Error ? e.message : 'El agente falló.';
        enviar('error', { error: mensaje });
      } finally {
        soltarTurno(run.projectId);
        c.close();
      }
    },
  });
  return new Response(cuerpo, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' } });
}
