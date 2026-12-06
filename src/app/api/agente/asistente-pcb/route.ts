import { z } from 'zod';
import { contextoAsistentePCB } from '@/huecos/contexto/asistente-pcb';
import { consultarAsistentePCB } from '@/huecos/agente/asistente-pcb';
import { ErrorModeloDiseno } from '@/huecos/agente/diseno/modelo';
import { ErrorClaude } from '@/huecos/agente/claude';
import { accesoAgenteLocal } from '../acceso-local';
import { repetirEnsayoPCB } from './ensayo';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stateDir } from '@/server/state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const base = { runId: z.string().max(100), boardHash: z.string().regex(/^[a-f0-9]{64}$/) };
const Solicitud = z.discriminatedUnion('accion', [
  z.object({ ...base, accion: z.literal('consultar'), modo: z.enum(['testear', 'modificar']), objetivo: z.string().trim().min(3).max(2000) }).strict(),
  z.object({ ...base, accion: z.literal('ensayar'), modo: z.literal('testear') }).strict(),
]);

export async function POST(request: Request) {
  const denied = accesoAgenteLocal(request); if (denied) return denied;
  const reader = request.body?.getReader(), partes: Uint8Array[] = [];
  let total = 0;
  if (reader) for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    total += value.byteLength;
    if (total > 12 * 1024) { await reader.cancel(); return Response.json({ error: 'La petición supera 12 KiB.' }, { status: 413 }); }
    partes.push(value);
  }
  try {
    const b = Solicitud.parse(JSON.parse(Buffer.concat(partes).toString('utf8')));
    if (b.accion === 'ensayar') return Response.json(await repetirEnsayoPCB(b.runId, b.boardHash), { headers: { 'Cache-Control': 'no-store' } });
    const paquete = await contextoAsistentePCB(b.runId, b.boardHash, b.modo, b.objetivo);
    const respuesta = await consultarAsistentePCB(paquete);
    const auditoria = path.join(stateDir(), 'asistentes-pcb'); await mkdir(auditoria, { recursive: true });
    await writeFile(path.join(auditoria, `${randomUUID()}.json`), JSON.stringify({ runId: b.runId, boardHash: b.boardHash, modo: b.modo, isSampleData: paquete.revision.isSampleData, objetivoHash: createHash('sha256').update(b.objetivo).digest('hex'), estado: respuesta.estado, hallazgoIds: respuesta.hallazgoIds, accionId: respuesta.accionId, registro: respuesta.registro }, null, 2), { flag: 'wx' });
    return Response.json({ paquete, respuesta }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const codigo = e instanceof ErrorModeloDiseno ? e.codigo : e instanceof ErrorClaude ? e.tipo : 'solicitud_invalida';
    return Response.json({ error: e instanceof Error ? e.message : 'No se pudo consultar el asistente.', codigo, reintentable: e instanceof ErrorModeloDiseno ? e.reintentable : e instanceof ErrorClaude && e.tipo === 'timeout' }, { status: e instanceof ErrorModeloDiseno || e instanceof ErrorClaude ? (codigo === 'timeout' || codigo === 'tiempo_agotado' ? 504 : 502) : 400 });
  }
}
