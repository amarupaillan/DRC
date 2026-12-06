import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_ID_PATTERN, PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { aplicarCambio, aplicarCambioHuella, CambioEdicion, type ResultadoCambio, type VistaPreviaHuella } from '@/huecos/edicion/cambios';
import { dirCorrida, leerCorrida, leerMetricas, runIdValido } from '@/server/runs/almacen';
import { comparar, guardarComparacion } from '@/server/runs/comparar';
import { crearCorrida } from '@/server/runs/ejecutar';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SUFIJO: Record<CambioEdicion['tipo'], string> = {
  recortar_contorno: 'recorte', mover_pista: 'pista', ancho_pista: 'ancho', mover_huella: 'huella', quitar_huella: 'sin-pieza', editar_huella: 'huella',
};
const sha = (contenido: Buffer | string) => createHash('sha256').update(contenido).digest('hex');
const SHA256 = /^[a-f0-9]{64}$/;

type SolicitudEdicion = {
  baseRunId?: unknown;
  revisionId?: unknown;
  cambio?: unknown;
  modo?: unknown;
  boardHash?: unknown;
  previewHash?: unknown;
};

/**
 * Las herramientas existentes aplican cambios sobre una revisión hija. La edición interactiva por
 * ID de huella exige el hash de la base y confirma el hash devuelto al previsualizar el cambio.
 */
export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  const body = (await req.json().catch(() => null)) as SolicitudEdicion | null;
  const baseRunId = String(body?.baseRunId ?? '');
  if (!runIdValido(baseRunId)) return error(400, 'baseRunId debe ser una corrida del servidor.');
  const cambio = CambioEdicion.safeParse(body?.cambio);
  if (!cambio.success) return error(400, `Cambio inválido: ${cambio.error.issues.map((i) => `${i.path.join('.') || 'cambio'}: ${i.message}`).join('; ')}.`);
  const edicionHuella = cambio.data.tipo === 'editar_huella';
  if (edicionHuella) {
    if (body?.modo !== 'previsualizar' && body?.modo !== 'aplicar') return error(400, 'Indica si quieres previsualizar o aplicar el cambio.');
    if (typeof body.boardHash !== 'string' || !SHA256.test(body.boardHash)) return error(400, 'Falta el hash de la placa base.');
    if (body.modo === 'aplicar' && (typeof body.previewHash !== 'string' || !SHA256.test(body.previewHash))) {
      return error(400, 'Previsualiza el cambio antes de aplicarlo.');
    }
  } else if (body?.modo !== undefined) {
    return error(400, 'El modo de previsualización solo está disponible para editar_huella.');
  }
  const base = await leerCorrida(baseRunId);
  if (!base) return error(404, 'La corrida base no existe.');
  const dir = dirCorrida(baseRunId);
  const original = await readFile(path.join(dir, PCBQA_RUN_FILES.board)).catch(() => null);
  if (!original) return error(404, 'La corrida base no tiene placa guardada.');
  if (edicionHuella && (body?.boardHash !== base.boardHash || sha(original) !== base.boardHash)) {
    return error(409, 'La placa base cambió. Vuelve a cargar la revisión y previsualiza el cambio.');
  }

  let r: ResultadoCambio;
  let vistaPrevia: VistaPreviaHuella | undefined;
  try {
    const texto = original.toString('utf8');
    if (cambio.data.tipo === 'editar_huella') {
      const editada = aplicarCambioHuella(texto, cambio.data);
      const previewHash = sha(editada.texto);
      if (body?.modo === 'previsualizar') {
        return Response.json({ previewHash, vistaPrevia: editada.vistaPrevia, descripcion: editada.descripcion }, {
          headers: { 'Cache-Control': 'no-store' },
        });
      }
      if (body?.previewHash !== previewHash) return error(409, 'El cambio no coincide con la vista previa.');
      r = editada;
      vistaPrevia = editada.vistaPrevia;
    } else {
      r = aplicarCambio(texto, cambio.data);
    }
  } catch (e) {
    return error(422, e instanceof Error ? e.message : 'No se pudo aplicar el cambio.');
  }
  const leerOpcional = (f: string) => readFile(path.join(dir, f)).catch(() => null);
  const [project, rules] = await Promise.all([leerOpcional(PCBQA_RUN_FILES.project), leerOpcional(PCBQA_RUN_FILES.rules)]);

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
  return Response.json({ run, comparacion, metricas: { antes: await leerMetricas(baseRunId), despues: metricas }, descripcion: r.descripcion, vistaPrevia }, { status: 201 });
}
