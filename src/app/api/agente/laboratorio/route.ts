import { ZodError } from 'zod';
import { actuarLaboratorio, archivoLaboratorio, detalleLaboratorio, listarLaboratorio } from '@/huecos/agente/laboratorio/servicio';
import { EJEMPLO_LAB } from '@/huecos/contexto/laboratorio';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function acceso(request: Request) {
  if (process.env.NODE_ENV === 'production') return Response.json({ error: 'Laboratorio local disponible solo en desarrollo.' }, { status: 404 });
  const url = new URL(request.url), origin = request.headers.get('origin');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || (origin && origin !== url.origin)) return Response.json({ error: 'Solo se permite el origen local de la aplicación.' }, { status: 403 });
  return null;
}
export async function GET(request: Request) {
  const error = acceso(request); if (error) return error;
  try {
    const q = new URL(request.url).searchParams, id = q.get('id'), nombre = q.get('archivo');
    if (!id) return Response.json({ revisiones: await listarLaboratorio() }, { headers: { 'Cache-Control': 'no-store' } });
    if (nombre) {
      const f = await archivoLaboratorio(id, nombre);
      return new Response(new Uint8Array(f.bytes), { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${f.nombre}"`, 'Cache-Control': 'no-store' } });
    }
    return Response.json(await detalleLaboratorio(id), { headers: { 'Cache-Control': 'no-store' } });
  } catch { return Response.json({ error: 'No se encontró la revisión o el artefacto solicitado, o su hash cambió.' }, { status: 404 }); }
}
export async function POST(request: Request) {
  const error = acceso(request); if (error) return error;
  const body = await request.text();
  if (Buffer.byteLength(body) > 16 * 1024) return Response.json({ error: 'La petición supera 16 KiB.' }, { status: 413 });
  try {
    const raw=JSON.parse(body);
    if(raw?.accion==='crear'&&(raw.modo!==EJEMPLO_LAB.modo||raw.idea!==EJEMPLO_LAB.idea))return Response.json({error:'Este generador solo crea el divisor de ejemplo. Para otro producto inicia «Diseñar desde una idea»; no se creará una placa sustituta.'},{status:400});
    const r = await actuarLaboratorio(raw);
    return Response.json(await detalleLaboratorio(r.id), { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ error: e instanceof ZodError ? e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') : e instanceof SyntaxError ? 'JSON inválido.' : (e as Error).message }, { status: 400 });
  }
}
