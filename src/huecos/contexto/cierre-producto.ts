import type { RevisionProducto } from './construccion';
import type { InspeccionProducto } from './inspeccion-producto';
import type { PcbQaRun } from '@/contracts/pcbqa';

/** Una entrega CAD limpia exige ambos motores y las comprobaciones auxiliares; nunca aprueba el producto. */
export function cierreProducto(r:RevisionProducto,drc:PcbQaRun|null,erc:PcbQaRun|null,inspeccion:InspeccionProducto|null){
  const bloqueos:string[]=[];
  for(const [nombre,run] of [['DRC',drc],['ERC',erc]] as const){
    if(!run||run.boardHash!==r.boardHash||run.rulesHash!==r.rulesHash||run.projectId!==r.sesionId||run.revisionId!==r.id||run.checkType!==(nombre==='DRC'?'pcb_drc':'sch_erc')||run.engine.timedOut||!['findings','no_findings'].includes(run.result))bloqueos.push(`${nombre} pendiente, inválido o de otra revisión.`);
    else if(run.result==='no_findings'&&(run.engine.exitCode!==0||run.toolError!==null||!run.reports.some(p=>p.kind===(nombre==='DRC'?'drc':'erc'))))bloqueos.push(`${nombre} sin evidencia original de finalización válida.`);
    else if(run.result!=='no_findings'||run.findings.length)bloqueos.push(`${nombre} conserva ${run.findings.length} entradas.`);
  }
  for(const f of ['paridad','electrica'] as const)if(r.fases[f].estado!=='completed')bloqueos.push(`${f}: ${r.fases[f].detalle}`);
  if(!inspeccion||inspeccion.boardHash!==r.boardHash)bloqueos.push('Inspección CAD pendiente o de otra revisión.');
  else{
    bloqueos.push(...inspeccion.observaciones.filter(o=>o.estado==='revisar').map(o=>o.titulo));
    const ids=r.construccion.tipo==='producto'?['host-power','decoupling',...(r.construccion.receta==='gps-usb'?['uart','gnss-power','gnss-ground','gnss-clearance']:['sensor'])]:[];
    for(const id of ids)if(!inspeccion.observaciones.some(o=>o.id===id&&o.estado==='coincide')){const motivo=`Inspección pendiente o sin coincidencia: ${id}.`;if(!bloqueos.includes(motivo))bloqueos.push(motivo);}
  }
  return {sinHallazgosCad:bloqueos.length===0,bloqueos,pendientes:inspeccion?.observaciones.filter(o=>o.estado==='pendiente').map(o=>o.titulo)??['Inspección pendiente.'],alcance:'Cierre de comprobaciones CAD. No demuestra funcionamiento, fabricación ni certificación.'};
}
