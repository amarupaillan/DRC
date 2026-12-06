import { AccionBiblioteca, ConsultaBiblioteca, ErrorBiblioteca, cambiarArchivoProyecto, listarBiblioteca } from '@/server/runs/biblioteca';
import { error, mismoOrigen } from '@/server/runs/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'no-store' };

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  if ([...params.keys()].some((key) => params.getAll(key).length > 1)) return error(400, 'Parámetros repetidos.');
  const consulta = ConsultaBiblioteca.safeParse(Object.fromEntries(params));
  if (!consulta.success) return error(400, 'Consulta de biblioteca inválida.');
  return Response.json(await listarBiblioteca(consulta.data), { headers });
}

export async function POST(req: Request) {
  if (!mismoOrigen(req)) return error(403, 'Origen no permitido.');
  // Cuerpo pequeño y acotado antes de parsear; jamás acepta rutas de archivos.
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return error(415, 'Se espera application/json.');
  const lector = req.body?.getReader();
  if (!lector) return error(400, 'Falta el cuerpo JSON.');
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > 4096) { await lector.cancel(); return error(413, 'Cuerpo demasiado grande.'); }
    partes.push(value);
  }
  let cuerpo: unknown;
  try { cuerpo = JSON.parse(Buffer.concat(partes).toString('utf8')); }
  catch { return error(400, 'JSON inválido.'); }
  const accion = AccionBiblioteca.safeParse(cuerpo);
  if (!accion.success) return error(400, 'Acción o identificador inválidos.');
  try { return Response.json({ proyecto: await cambiarArchivoProyecto(accion.data) }, { headers }); }
  catch (e) {
    if (e instanceof ErrorBiblioteca) return error(e.status, e.message);
    return error(500, 'No se pudo actualizar la biblioteca; los archivos de diseño están conservados.');
  }
}
