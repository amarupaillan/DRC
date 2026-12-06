import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_ID_PATTERN, PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { EdicionImposible, MARGEN_MAX_MM, MARGEN_MIN_MM, recortarContorno } from '@/huecos/edicion/recortar';
import { dirCorrida, leerCorrida, leerMetricas, runIdValido } from '@/server/runs/almacen';
import { comparar, guardarComparacion } from '@/server/runs/comparar';
import { crearCorrida } from '@/server/runs/ejecutar';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Cuerpo `{ baseRunId, cambio: { tipo: 'recortar_contorno', margenMm }, revisionId? }`.
 * Aplica el cambio a una copia de la placa de la corrida base, crea una revisión nueva, ejecuta el DRC
 * y la compara con la base. La revisión original no cambia.
 */
export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  const body = (await req.json().catch(() => null)) as { baseRunId?: unknown; revisionId?: unknown; cambio?: { tipo?: unknown; margenMm?: unknown } } | null;
  const baseRunId = String(body?.baseRunId ?? '');
  if (!runIdValido(baseRunId)) return error(400, 'baseRunId debe ser una corrida del servidor.');
  if (body?.cambio?.tipo !== 'recortar_contorno') return error(400, 'Cambio no soportado. Disponible: recortar_contorno.');
  const margenMm = Number(body.cambio.margenMm);
  if (!(margenMm >= MARGEN_MIN_MM && margenMm <= MARGEN_MAX_MM)) return error(400, `margenMm entre ${MARGEN_MIN_MM} y ${MARGEN_MAX_MM}.`);
  const base = await leerCorrida(baseRunId);
  if (!base) return error(404, 'La corrida base no existe.');
  const dir = dirCorrida(baseRunId);
  const original = await readFile(path.join(dir, PCBQA_RUN_FILES.board)).catch(() => null);
  if (!original) return error(404, 'La corrida base no tiene placa guardada.');
  const leerOpcional = (f: string) => readFile(path.join(dir, f)).catch(() => null);
  const [project, rules] = await Promise.all([leerOpcional(PCBQA_RUN_FILES.project), leerOpcional(PCBQA_RUN_FILES.rules)]);

  let recorte;
  try { recorte = recortarContorno(original.toString('utf8'), margenMm); } catch (e) {
    return error(422, e instanceof EdicionImposible || e instanceof Error ? e.message : 'No se pudo aplicar el cambio.');
  }
  const revisionId = PCBQA_ID_PATTERN.test(String(body.revisionId ?? '')) ? String(body.revisionId) : `${base.revisionId}-recorte`.slice(0, 64);
  const { run, metricas } = await crearCorrida({
    board: { nombre: `${base.revisionId}-recortada.kicad_pcb`, datos: Buffer.from(recorte.texto, 'utf8') },
    project: project ? { nombre: base.inputs.project?.name ?? 'board.kicad_pro', datos: project } : null,
    rules: rules ? { nombre: base.inputs.customRules?.name ?? 'board.kicad_dru', datos: rules } : null,
    projectId: base.projectId, revisionId, revisionLabel: `${base.revisionLabel} · contorno recortado`,
    origen: { padreRunId: base.runId, padreBoardHash: base.boardHash, cambio: { tipo: 'recortar_contorno', margenMm }, descripcion: recorte.descripcion },
  });
  const comparacion = comparar(base, run);
  await guardarComparacion(comparacion);
  return Response.json({ run, comparacion, metricas: { antes: await leerMetricas(baseRunId), despues: metricas }, descripcion: recorte.descripcion }, { status: 201 });
}
