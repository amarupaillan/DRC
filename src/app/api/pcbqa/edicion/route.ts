import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_ID_PATTERN, PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { aplicarCambio, Cambio, EdicionImposible } from '@/huecos/edicion/cambios';
import { dirCorrida, leerCorrida, leerMetricas, runIdValido } from '@/server/runs/almacen';
import { comparar, guardarComparacion } from '@/server/runs/comparar';
import { crearCorrida } from '@/server/runs/ejecutar';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SUFIJO: Record<Cambio['tipo'], string> = { recortar_contorno: 'recorte', mover_pista: 'pista', ancho_pista: 'ancho', mover_huella: 'huella' };

/**
 * Cuerpo `{ baseRunId, cambio, revisionId? }`. `cambio` es uno de: recortar_contorno, mover_pista,
 * ancho_pista, mover_huella. Aplica el cambio a una copia de la placa de la corrida base, crea una
 * revisión nueva, ejecuta el DRC y la compara con la base. La revisión original no cambia.
 */
export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  const body = (await req.json().catch(() => null)) as { baseRunId?: unknown; revisionId?: unknown; cambio?: unknown } | null;
  const baseRunId = String(body?.baseRunId ?? '');
  if (!runIdValido(baseRunId)) return error(400, 'baseRunId debe ser una corrida del servidor.');
  const cambio = Cambio.safeParse(body?.cambio);
  if (!cambio.success) return error(400, `Cambio inválido: ${cambio.error.issues.map((i) => `${i.path.join('.') || 'cambio'}: ${i.message}`).join('; ')}.`);
  const base = await leerCorrida(baseRunId);
  if (!base) return error(404, 'La corrida base no existe.');
  const dir = dirCorrida(baseRunId);
  const original = await readFile(path.join(dir, PCBQA_RUN_FILES.board)).catch(() => null);
  if (!original) return error(404, 'La corrida base no tiene placa guardada.');
  const leerOpcional = (f: string) => readFile(path.join(dir, f)).catch(() => null);
  const [project, rules] = await Promise.all([leerOpcional(PCBQA_RUN_FILES.project), leerOpcional(PCBQA_RUN_FILES.rules)]);

  let r;
  try { r = aplicarCambio(original.toString('utf8'), cambio.data); } catch (e) {
    return error(422, e instanceof EdicionImposible || e instanceof Error ? e.message : 'No se pudo aplicar el cambio.');
  }
  const revisionId = PCBQA_ID_PATTERN.test(String(body?.revisionId ?? '')) ? String(body!.revisionId) : `${base.revisionId}-${SUFIJO[cambio.data.tipo]}`.slice(0, 64);
  const { run, metricas } = await crearCorrida({
    board: { nombre: `${revisionId}.kicad_pcb`, datos: Buffer.from(r.texto, 'utf8') },
    project: project ? { nombre: base.inputs.project?.name ?? 'board.kicad_pro', datos: project } : null,
    rules: rules ? { nombre: base.inputs.customRules?.name ?? 'board.kicad_dru', datos: rules } : null,
    projectId: base.projectId, revisionId, revisionLabel: `${base.revisionLabel} · ${SUFIJO[cambio.data.tipo]}`.slice(0, 120),
    origen: { padreRunId: base.runId, padreBoardHash: base.boardHash, cambio: cambio.data, descripcion: r.descripcion },
  });
  const comparacion = comparar(base, run);
  await guardarComparacion(comparacion);
  return Response.json({ run, comparacion, metricas: { antes: await leerMetricas(baseRunId), despues: metricas }, descripcion: r.descripcion }, { status: 201 });
}
