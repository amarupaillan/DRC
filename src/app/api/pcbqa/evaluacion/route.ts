import { accesoAgenteLocal } from '@/app/api/agente/acceso-local';
import { ErrorEvaluacion,leerEvaluacion } from '@/server/evaluacion-pcb/servicio';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
export async function GET(req:Request){
 const bloqueo=accesoAgenteLocal(req);if(bloqueo)return bloqueo;
 const p=new URL(req.url).searchParams;
 if([...p.keys()].some(k=>k!=='runId')||p.getAll('runId').length!==1)return Response.json({error:'Se requiere un único runId.'},{status:400,headers});
 try{return Response.json({evaluacion:await leerEvaluacion(p.get('runId')!)},{headers});}catch(e){return Response.json({error:e instanceof ErrorEvaluacion?e.message:'No se pudo derivar la evaluación.'},{status:e instanceof ErrorEvaluacion?e.status:422,headers});}
}
