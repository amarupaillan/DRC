import { z } from 'zod';
import { accesoAgenteLocal } from '@/app/api/agente/acceso-local';
import { consultarEncaje,ejecutarEncaje,priorizarEncaje,ErrorEncaje } from '@/server/encaje-aprendizaje/servicio';
import { Seleccion } from '@/server/encaje-aprendizaje/tipos';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
const fallo=(e:unknown)=>Response.json({error:e instanceof ErrorEncaje?e.message:e instanceof z.ZodError?'Entrada dimensional inválida.':'No se pudo leer evidencia íntegra de la revisión.'},{status:e instanceof ErrorEncaje?e.status:e instanceof z.ZodError?400:422,headers});
export async function GET(req:Request){const bloqueo=accesoAgenteLocal(req);if(bloqueo)return bloqueo;try{const p=new URL(req.url).searchParams;if([...p.keys()].some(k=>p.getAll(k).length!==1))throw new ErrorEncaje(400,'Parámetro repetido.');return Response.json(await consultarEncaje(Seleccion.parse(Object.fromEntries(p))),{headers});}catch(e){return fallo(e);}}
export async function POST(req:Request){const bloqueo=accesoAgenteLocal(req);if(bloqueo)return bloqueo;
  if(!req.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'Se espera application/json.'},{status:415,headers});
  try{const lector=req.body?.getReader();if(!lector)throw new ErrorEncaje(400,'Falta JSON.');let size=0;const chunks:Uint8Array[]=[];for(;;){const {done,value}=await lector.read();if(done)break;size+=value.byteLength;if(size>192*1024){await lector.cancel();throw new ErrorEncaje(413,'Cuerpo demasiado grande.');}chunks.push(value);}let e:unknown;try{e=JSON.parse(Buffer.concat(chunks).toString());}catch{throw new ErrorEncaje(400,'JSON inválido.');}return Response.json(await (e&&typeof e==='object'&&'accion' in e&&e.accion==='priorizar'?priorizarEncaje(e):ejecutarEncaje(e)),{headers});}catch(e){return fallo(e);}}
