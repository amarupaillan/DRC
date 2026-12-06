import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { stateDir } from '@/server/state';
import { PcbQaRun } from '@/contracts/pcbqa';
import { RevisionProducto } from './construccion';
import { InspeccionProductoSchema } from './inspeccion-producto';
import { PropuestaReparacion,EstadoReparacion } from './reparaciones-producto';
import { cierreProducto } from './cierre-producto';

/** Hueco 5: solo resúmenes validados. Nunca lee ni envía el CAD ni los reportes originales al LLM. */
export async function evidenciaProducto(id?:string|null){
  if(!id)return null;const valid=z.string().uuid().safeParse(id);if(!valid.success)return null;
  const dir=path.join(stateDir(),'productos',valid.data);
  try{
    const r=RevisionProducto.parse(JSON.parse(await readFile(path.join(dir,'revision.json'),'utf8')));
    const raw=await readFile(path.join(dir,'drc-run.json'),'utf8').catch(()=>null);
    const parsed=raw?PcbQaRun.safeParse(JSON.parse(raw)):null,run=parsed?.success?parsed.data:null;
    const ercRaw=await readFile(path.join(dir,'erc-run.json'),'utf8').catch(()=>null),ercParsed=ercRaw?PcbQaRun.safeParse(JSON.parse(ercRaw)):null,erc=ercParsed?.success?ercParsed.data:null;
    const inspeccionRaw=await readFile(path.join(dir,'inspeccion-v2.json'),'utf8').catch(()=>null);
    const validada=inspeccionRaw?InspeccionProductoSchema.safeParse(JSON.parse(inspeccionRaw)):null;
    const inspeccion=validada?.success&&validada.data.boardHash===r.boardHash?validada.data:null;
    const index=JSON.parse(await readFile(path.join(dir,'reparacion-propuesta.json'),'utf8').catch(()=>'null'));
    const propuestaId=z.string().uuid().safeParse(index?.id);
    const propuesta=propuestaId.success?PropuestaReparacion.safeParse(JSON.parse(await readFile(path.join(stateDir(),'reparaciones-producto',propuestaId.data,'propuesta.json'),'utf8').catch(()=>'null'))):null;
    const p=propuesta?.success&&propuesta.data.boardHash===r.boardHash?propuesta.data:null;
    const estado=EstadoReparacion.safeParse(JSON.parse(await readFile(p?path.join(stateDir(),'reparaciones-producto',p.id,'resultado.json'):path.join(dir,'reparacion-resultado.json'),'utf8').catch(()=>'null')));
    const resultado=estado.success&&(estado.data.revisionOrigen===r.id||estado.data.revisionCandidata===r.id)?estado.data:null;
    return {revisionId:r.id,boardHash:r.boardHash,rulesHash:r.rulesHash,requisitosHash:r.requisitosHash,isSampleData:r.isSampleData,
      alcance:'Antecedente medido. No establece resultados de una PCB futura ni autoriza cambios.',
      cierre:cierreProducto(r,run,erc,inspeccion),
      erc:erc?{runId:erc.runId,result:erc.result,hallazgos:erc.findings.slice(0,8).map(f=>({ruleCode:f.ruleCode,severity:f.severity,message:f.message,evidencia:{reportName:f.evidence.reportName,jsonPointer:f.evidence.jsonPointer}})),noIncluidos:Math.max(0,erc.findings.length-8)}:null,
      reparacion:p||resultado?{propuesta:p?{id:p.id,hash:p.hash,titulo:p.titulo,objetivo:p.objetivo,requiresHumanApproval:p.requiresHumanApproval}:null,resultado:resultado?{estado:resultado.estado,detalle:resultado.detalle,revisionOrigen:resultado.revisionOrigen,revisionCandidata:resultado.revisionCandidata,comparacion:resultado.comparacion??null}:null}:null,
      fases:Object.entries(r.fases).map(([id,f])=>({id,estado:f.estado,detalle:f.detalle})),
      inspeccion:inspeccion?{version:inspeccion.version,alcance:'Comparación documental de CAD y netlist; no es una prueba funcional.',observaciones:inspeccion.observaciones.filter(o=>o.estado!=='coincide').slice(0,8).map(o=>({titulo:o.titulo,estado:o.estado,detalle:o.detalle,fuente:o.fuente,evidencia:{reportName:'inspeccion-v2.json',jsonPointer:o.puntero},location:o.ubicacion??null}))}:null,
      hallazgos:(run?.findings??[]).slice(0,8).map(f=>({ruleCode:f.ruleCode,severity:f.severity,message:f.message,
        evidencia:{runId:run!.runId,reportName:f.evidence.reportName,jsonPointer:f.evidence.jsonPointer},location:f.location})),
      hallazgosNoIncluidos:Math.max(0,(run?.findings.length??0)-8),notChecked:[...new Set([...Object.values(r.fases).flatMap(f=>f.notChecked),...(run?.coverage.notChecked??['DRC todavía no ejecutado.']),...(erc?.coverage.notChecked??['ERC normalizado todavía no disponible.']),...(inspeccion?.notChecked??[])])]};
  }catch{return null;}
}
