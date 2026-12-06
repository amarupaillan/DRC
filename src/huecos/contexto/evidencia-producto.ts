import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { stateDir } from '@/server/state';
import { PcbQaRun } from '@/contracts/pcbqa';
import { RevisionProducto } from './construccion';

/** Hueco 5: solo resúmenes validados. Nunca lee ni envía el CAD ni los reportes originales al LLM. */
export async function evidenciaProducto(id?:string|null){
  if(!id)return null;const valid=z.string().uuid().safeParse(id);if(!valid.success)return null;
  const dir=path.join(stateDir(),'productos',valid.data);
  try{
    const r=RevisionProducto.parse(JSON.parse(await readFile(path.join(dir,'revision.json'),'utf8')));
    const raw=await readFile(path.join(dir,'drc-run.json'),'utf8').catch(()=>null);
    const parsed=raw?PcbQaRun.safeParse(JSON.parse(raw)):null,run=parsed?.success?parsed.data:null;
    return {revisionId:r.id,boardHash:r.boardHash,rulesHash:r.rulesHash,requisitosHash:r.requisitosHash,isSampleData:r.isSampleData,
      alcance:'Antecedente medido. No establece resultados de una PCB futura ni autoriza cambios.',
      fases:Object.entries(r.fases).map(([id,f])=>({id,estado:f.estado,detalle:f.detalle})),
      hallazgos:(run?.findings??[]).slice(0,8).map(f=>({ruleCode:f.ruleCode,severity:f.severity,message:f.message,
        evidencia:{runId:run!.runId,reportName:f.evidence.reportName,jsonPointer:f.evidence.jsonPointer},location:f.location})),
      hallazgosNoIncluidos:Math.max(0,(run?.findings.length??0)-8),notChecked:[...new Set([...Object.values(r.fases).flatMap(f=>f.notChecked),...(run?.coverage.notChecked??['DRC todavía no ejecutado.'])])]};
  }catch{return null;}
}
