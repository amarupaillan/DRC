import { PCBQA_ID_PATTERN, PCBQA_REVISION_LABEL_MAX, PCBQA_RUN_UPLOAD_FIELDS as F, PCBQA_UPLOAD_LIMITS } from '@/contracts/pcbqa';
import { listarCorridas } from '@/server/runs/almacen';
import { crearCorrida, type Archivo } from '@/server/runs/ejecutar';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Corridas reales del servidor, de la más nueva a la más vieja. */
export async function GET() {
  return Response.json(await listarCorridas(), { headers: { 'Cache-Control': 'no-store' } });
}

/** Sube una revisión y ejecuta el DRC sobre una copia. Responde 201 con el `PcbQaRun`. */
export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  let form: FormData;
  try { form = await req.formData(); } catch { return error(400, 'El cuerpo no es multipart/form-data.'); }
  const leer = async (campo: 'board' | 'project' | 'rules', ext: string): Promise<Archivo | null | string> => {
    const v = form.get(F[campo]);
    if (v === null || v === '') return null;
    if (typeof v === 'string') return `${campo}: se esperaba un archivo.`;
    if (!v.name.toLowerCase().endsWith(ext)) return `${v.name}: se espera un archivo ${ext}.`;
    if (v.size > PCBQA_UPLOAD_LIMITS[campo]) return `${v.name}: pesa ${v.size} bytes y el límite es ${PCBQA_UPLOAD_LIMITS[campo]}.`;
    return { nombre: v.name.slice(0, 200), datos: Buffer.from(await v.arrayBuffer()) };
  };
  const board = await leer('board', '.kicad_pcb');
  const project = await leer('project', '.kicad_pro');
  const rules = await leer('rules', '.kicad_dru');
  const projectId = String(form.get(F.projectId) ?? '');
  const revisionId = String(form.get(F.revisionId) ?? '');
  const revisionLabel = String(form.get(F.revisionLabel) ?? '');
  const errores = [board, project, rules].filter((x): x is string => typeof x === 'string');
  if (!board) errores.push('Falta la placa (.kicad_pcb).');
  if (!PCBQA_ID_PATTERN.test(projectId)) errores.push('projectId inválido.');
  if (!PCBQA_ID_PATTERN.test(revisionId)) errores.push('revisionId inválido.');
  if (revisionLabel.length > PCBQA_REVISION_LABEL_MAX) errores.push('revisionLabel demasiado largo.');
  if (errores.length) return error(errores.some((e) => e.includes('límite')) ? 413 : 400, errores.join(' '));
  const { run } = await crearCorrida({
    board: board as Archivo, project: project as Archivo | null, rules: rules as Archivo | null,
    projectId, revisionId, revisionLabel,
  });
  return Response.json(run, { status: 201 });
}
