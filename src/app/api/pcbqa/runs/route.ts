import { PCBQA_ID_PATTERN, PCBQA_REVISION_LABEL_MAX, PCBQA_RUN_UPLOAD_FIELDS as F, PCBQA_UPLOAD_LIMITS } from '@/contracts/pcbqa';
import { listarCorridas } from '@/server/runs/almacen';
import { crearCorrida, type Archivo } from '@/server/runs/ejecutar';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';

/** Suma de los límites de cada archivo más un margen para los campos y separadores del multipart. */
const LIMITE_TOTAL = PCBQA_UPLOAD_LIMITS.board + PCBQA_UPLOAD_LIMITS.project + PCBQA_UPLOAD_LIMITS.rules + 64 * 1024;

/** Lee el cuerpo cortando apenas supera el límite. `null` si lo supera. */
async function leerConLimite(req: Request, limite: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!req.body) return new Uint8Array();
  const lector = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > limite) { await lector.cancel().catch(() => {}); return null; }
    partes.push(value);
  }
  const todo = new Uint8Array(total);
  let k = 0;
  for (const p of partes) { todo.set(p, k); k += p.byteLength; }
  return todo;
}
export const runtime = 'nodejs';

/** Corridas reales del servidor, de la más nueva a la más vieja. */
export async function GET() {
  return Response.json(await listarCorridas(), { headers: { 'Cache-Control': 'no-store' } });
}

/** Sube una revisión y ejecuta el DRC sobre una copia. Responde 201 con el `PcbQaRun`. */
export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  // El tamaño total se controla ANTES de leer el multipart: primero el encabezado, después mientras se lee.
  const declarado = Number(req.headers.get('content-length') ?? NaN);
  if (Number.isFinite(declarado) && declarado > LIMITE_TOTAL) return error(413, `La subida pesa ${declarado} bytes y el límite total es ${LIMITE_TOTAL}.`);
  const cuerpo = await leerConLimite(req, LIMITE_TOTAL);
  if (cuerpo === null) return error(413, `La subida supera el límite total de ${LIMITE_TOTAL} bytes.`);
  let form: FormData;
  try { form = await new Request(req.url, { method: 'POST', headers: req.headers, body: new Blob([cuerpo as Uint8Array<ArrayBuffer>]) }).formData(); } catch { return error(400, 'El cuerpo no es multipart/form-data.'); }
  const desconocidos = [...form.keys()].filter((k) => !(Object.values(F) as string[]).includes(k));
  if (desconocidos.length) return error(400, `Campos no esperados: ${desconocidos.slice(0, 5).join(', ')}.`);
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
