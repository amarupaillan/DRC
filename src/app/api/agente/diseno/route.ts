import { ZodError } from 'zod';
import { actuarDiseno, conexionDiseno, detalleDiseno, listarDisenos, contextoDiseno } from '@/huecos/agente/diseno/servicio';
import { detalleProducto, archivoProducto } from '@/huecos/agente/diseno/producto/servicio';
import { accesoAgenteLocal as acceso } from '../acceso-local';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request) {
  const denied=acceso(request);if(denied)return denied;
  try {
    const params=new URL(request.url).searchParams,producto=params.get('producto');
    if(params.get('contexto')){
      try{return Response.json({contexto:await contextoDiseno(params.get('contexto')!)},{headers:{'Cache-Control':'no-store'}});}
      catch(e){return Response.json({error:(e as Error).message},{status:400});}
    }
    if(producto){
      const key=params.get('archivo');
      if(key){const a=await archivoProducto(producto,key);return new Response(new Uint8Array(a.bytes),{headers:{'Content-Type':a.tipo,'Content-Disposition':`attachment; filename="${a.nombre}"`,'Cache-Control':'no-store'}});}
      return Response.json(await detalleProducto(producto),{headers:{'Cache-Control':'no-store'}});
    }
    const id=params.get('id');return Response.json(id?{sesion:await detalleDiseno(id)}:{sesiones:await listarDisenos(),agente:await conexionDiseno()},{headers:{'Cache-Control':'no-store'}});
  }
  catch {return Response.json({error:'Sesión no encontrada.'},{status:404});}
}
export async function POST(request:Request) {
  const denied=acceso(request);if(denied)return denied;
  const raw=await request.text();if(Buffer.byteLength(raw)>16*1024)return Response.json({error:'La petición supera 16 KiB.'},{status:413});
  try {return Response.json({sesion:await actuarDiseno(JSON.parse(raw))},{headers:{'Cache-Control':'no-store'}});}
  catch(e){return Response.json({error:e instanceof ZodError?'Revisa los datos de la petición.':e instanceof SyntaxError?'JSON inválido.':(e as Error).message},{status:400});}
}
