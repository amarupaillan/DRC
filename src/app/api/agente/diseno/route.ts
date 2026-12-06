import { ZodError } from 'zod';
import { actuarDiseno, conexionDiseno, detalleDiseno, listarDisenos } from '@/huecos/agente/diseno/servicio';
export const runtime='nodejs';
export const dynamic='force-dynamic';
function acceso(request:Request) {
  if(process.env.NODE_ENV==='production') return Response.json({error:'El diseño local está disponible solo en desarrollo.'},{status:404});
  const url=new URL(request.url),origin=request.headers.get('origin');
  if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname) || (origin && origin!==url.origin)) return Response.json({error:'Solo se permite el origen local de la aplicación.'},{status:403});
  return null;
}
export async function GET(request:Request) {
  const denied=acceso(request);if(denied)return denied;
  try {const id=new URL(request.url).searchParams.get('id');return Response.json(id?{sesion:await detalleDiseno(id)}:{sesiones:await listarDisenos(),agente:await conexionDiseno()},{headers:{'Cache-Control':'no-store'}});}
  catch {return Response.json({error:'Sesión no encontrada.'},{status:404});}
}
export async function POST(request:Request) {
  const denied=acceso(request);if(denied)return denied;
  const raw=await request.text();if(Buffer.byteLength(raw)>16*1024)return Response.json({error:'La petición supera 16 KiB.'},{status:413});
  try {return Response.json({sesion:await actuarDiseno(JSON.parse(raw))},{headers:{'Cache-Control':'no-store'}});}
  catch(e){return Response.json({error:e instanceof ZodError?'Revisa los datos de la petición.':e instanceof SyntaxError?'JSON inválido.':(e as Error).message},{status:400});}
}
