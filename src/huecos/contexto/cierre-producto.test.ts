import { describe,it,expect } from 'vitest';
import { cierreProducto } from './cierre-producto';
import type { RevisionProducto } from './construccion';
import type { InspeccionProducto } from './inspeccion-producto';
import { PcbQaRun } from '@/contracts/pcbqa';

// Registros sintéticos de contrato; no prueban la función de una placa.
const fase={estado:'completed' as const,detalle:'SAMPLE',evidencia:'SAMPLE.json',notChecked:['SAMPLE'],fecha:'SAMPLE'};
const revision={id:'10000000-0000-4000-a000-000000000001',sesionId:'10000000-0000-4000-a000-000000000002',creada:'SAMPLE',planHash:'SAMPLE',requisitosHash:'SAMPLE',boardHash:'a'.repeat(64),rulesHash:'b'.repeat(64),isSampleData:true,construccion:{tipo:'producto',receta:'gps-usb',anchoMm:85,altoMm:55,controlExterno:false,descripcion:'SAMPLE'},archivos:[],actividad:[],error:null,fases:{construccion:fase,ruteo:fase,drc:fase,erc:fase,paridad:fase,electrica:fase,esfuerzo:{...fase,estado:'not_executed'}}} satisfies RevisionProducto;
const run=(tipo:'pcb_drc'|'sch_erc')=>PcbQaRun.parse({contractVersion:'pcbqa.v1',runId:'SAMPLE',projectId:revision.sesionId,revisionId:revision.id,revisionLabel:'SAMPLE',checkType:tipo,result:'no_findings',engine:{name:'kicad-cli',version:'SAMPLE',argv:[],exitCode:0,timedOut:false,durationMs:1},inputs:{board:{name:'board.kicad_pcb',sha256:revision.boardHash,bytes:1},project:null,customRules:null,schematics:[]},boardHash:revision.boardHash,rulesHash:revision.rulesHash,reports:[{kind:tipo==='pcb_drc'?'drc':'erc',file:{name:tipo==='pcb_drc'?'drc.json':'erc.json',sha256:'c'.repeat(64),bytes:1}}],findings:[],coverage:{ruleCodesReported:[],ignoredChecks:[],includedSeverities:[],notChecked:['SAMPLE']},toolError:null,notExecutedReason:null,isSampleData:true,startedAt:'SAMPLE',finishedAt:'SAMPLE'});
const inspeccion={version:'pcbqa.inspeccion-cad.v2',creada:'SAMPLE',boardHash:revision.boardHash,esquemaHash:'a'.repeat(64),netlistHash:'a'.repeat(64),engineVersion:'SAMPLE',medidas:{anchoMm:85,altoMm:55,componentes:4,segmentos:1,vias:1,viasGnd:1,rellenosGnd:2},observaciones:['host-power','decoupling','uart','gnss-power','gnss-ground','gnss-clearance'].map(id=>({id,titulo:id,estado:'coincide' as const,detalle:'SAMPLE',fuente:'SAMPLE',puntero:'/SAMPLE'})),notChecked:['SAMPLE']} satisfies InspeccionProducto;
describe('Cierre CAD del producto',()=>{
  it('exige DRC, ERC y todas las comprobaciones auxiliares de la revisión',()=>{
    expect(cierreProducto(revision,run('pcb_drc'),null,inspeccion).sinHallazgosCad).toBe(false);
    expect(cierreProducto(revision,run('pcb_drc'),run('pcb_drc'),inspeccion).sinHallazgosCad).toBe(false);
    expect(cierreProducto(revision,run('pcb_drc'),run('sch_erc'),null).sinHallazgosCad).toBe(false);
    expect(cierreProducto(revision,run('pcb_drc'),run('sch_erc'),{...inspeccion,observaciones:[]}).sinHallazgosCad).toBe(false);
    expect(cierreProducto({...revision,fases:{...revision.fases,paridad:{...fase,estado:'not_executed'}}},run('pcb_drc'),run('sch_erc'),inspeccion).sinHallazgosCad).toBe(false);
  });
  it('rechaza resultados de otra PCB, reglas, revisión y errores de herramienta',()=>{
    for(const cambio of [{reports:[]},{engine:{...run('sch_erc').engine,exitCode:5}},{boardHash:'SAMPLE'},{rulesHash:'SAMPLE'},{revisionId:'SAMPLE'},{result:'tool_error' as const},{engine:{...run('sch_erc').engine,timedOut:true}}])expect(cierreProducto(revision,run('pcb_drc'),{...run('sch_erc'),...cambio},inspeccion).sinHallazgosCad).toBe(false);
  });
  it('mantiene visibles las observaciones de revisión y los pendientes físicos',()=>{
    const obs={id:'SAMPLE',titulo:'SAMPLE: RF sin medir',estado:'pendiente' as const,detalle:'SAMPLE',fuente:'SAMPLE',puntero:'/SAMPLE'};
    const r=cierreProducto(revision,run('pcb_drc'),run('sch_erc'),{...inspeccion,observaciones:[...inspeccion.observaciones,obs]});
    expect(r.sinHallazgosCad).toBe(true);expect(r.pendientes).toContain(obs.titulo);
    expect(cierreProducto(revision,run('pcb_drc'),run('sch_erc'),{...inspeccion,observaciones:[...inspeccion.observaciones,{...obs,estado:'revisar'}]}).sinHallazgosCad).toBe(false);
    expect(r.alcance).toContain('No demuestra funcionamiento');
  });
});
