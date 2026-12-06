import { after } from 'next/server';
import { z } from 'zod';
import { accesoAgenteLocal } from '@/app/api/agente/acceso-local';
import { ErrorEnsayo, SolicitudEnsayos } from '@/server/ensayos-pcb/fuente';
import { consultarAlcance, crearEnsayo, ejecutarEnsayo, leerEnsayo, ultimoEnsayo } from '@/server/ensayos-pcb/servicio';

export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=300;
const headers={'Cache-Control':'no-store'};
const fallo=(e:unknown)=>Response.json({error:e instanceof ErrorEnsayo?e.message:e instanceof z.ZodError?'Selecciona una revisión y su hash válidos.':'No se pudo leer o comprobar la evidencia íntegra de esta revisión.'},{status:e instanceof ErrorEnsayo?e.status:e instanceof z.ZodError?400:422,headers});
export async function GET(req:Request){
  const bloqueo=accesoAgenteLocal(req);if(bloqueo)return bloqueo;
  try{
    const p=new URL(req.url).searchParams;
    if([...p.keys()].some(k=>p.getAll(k).length!==1))throw new ErrorEnsayo(400,'Parámetro repetido.');
    if(p.has('id')){if([...p.keys()].some(k=>k!=='id'))throw new ErrorEnsayo(400,'Parámetros de consulta inválidos.');const ensayo=await leerEnsayo(z.string().uuid().parse(p.get('id')));if(!ensayo)throw new ErrorEnsayo(404,'Ensayo no encontrado.');return Response.json({ensayo},{headers});}
    const raw=Object.fromEntries(p),accion=raw.accion;delete raw.accion;
    const seleccion=SolicitudEnsayos.parse(raw);
    if(accion&&accion!=='alcance'&&accion!=='estado')throw new ErrorEnsayo(400,'Acción de consulta inválida.');
    return Response.json({alcance:await consultarAlcance(seleccion),ensayo:await ultimoEnsayo(seleccion)},{headers});
  }catch(e){return fallo(e);}
}
export async function POST(req:Request){
  const bloqueo=accesoAgenteLocal(req);if(bloqueo)return bloqueo;
  if(!req.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'Se espera application/json.'},{status:415,headers});
  try{
    const lector=req.body?.getReader();if(!lector)throw new ErrorEnsayo(400,'Falta JSON.');let size=0;const chunks:Uint8Array[]=[];
    for(;;){const {done,value}=await lector.read();if(done)break;size+=value.byteLength;if(size>8192){await lector.cancel();throw new ErrorEnsayo(413,'Cuerpo demasiado grande.');}chunks.push(value);}
    let e:unknown;try{e=JSON.parse(Buffer.concat(chunks).toString());}catch{throw new ErrorEnsayo(400,'JSON inválido.');}
    const {ensayo,nuevo}=await crearEnsayo(e);
    if(nuevo)after(async()=>{await ejecutarEnsayo(ensayo.id);});
    return Response.json({ensayo},{status:202,headers});
  }catch(e){return fallo(e);}
}
