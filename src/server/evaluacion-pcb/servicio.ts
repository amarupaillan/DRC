import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat,open,realpath } from 'node:fs/promises';
import path from 'node:path';
import { PcbQaRun,type PcbQaFinding,type PcbQaRun as Run } from '@/contracts/pcbqa';
import { carpetaCorridas,congelarReglas } from '@/server/runs/ejecutar';
import { runIdValido } from '@/server/runs/almacen';
import { normalizarDrc } from '@/server/runs/normalizar';
import { normalizarErc } from '@/huecos/agente/diseno/producto/motor';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import type { ConteosEvaluacion,DominioEvaluacion,EvaluacionPCB,FuenteEvaluacion,ParametroEvaluacion } from './tipos';
export class ErrorEvaluacion extends Error {constructor(public status:number,message:string){super(message);}}
const sha=(v:Buffer|string)=>createHash('sha256').update(v).digest('hex');
const fuentesDominio:Record<DominioEvaluacion,string>={entorno_biblioteca:'Disponibilidad o correspondencia de bibliotecas; no comprueba funcionamiento físico.',metadatos_paridad:'Consistencia de metadatos, correspondencia esquema–PCB y rejilla lógica del esquema; no equivale a un ensayo funcional.',geometria_fabricacion:'Geometría o criterios de fabricación del perfil de esta corrida.',electrico_por_revisar:'Conectividad o restricciones eléctricas declaradas que requieren revisión; no se midió comportamiento bajo carga.',otros:'Control sin clasificación específica; se conserva su significado original.'};
const biblioteca=new Set(['lib_footprint_issues','lib_symbol_issues','footprint_link_issues','lib_footprint_mismatch','lib_symbol_mismatch']);
const geometria=new Set(['copper_edge_clearance','invalid_outline','silk_edge_clearance','hole_to_hole','text_height','text_thickness','silk_overlap','silk_over_copper','annular_width','hole_clearance','drill_out_of_range','track_width','via_diameter','courtyards_overlap','missing_courtyard','malformed_courtyard','solder_mask_bridge','solder_mask_clearance','isolated_copper']);
const electrico=new Set(['shorting_items','clearance','starved_thermal','unconnected_items','pin_to_pin','pin_not_connected','pin_not_driven','power_pin_not_driven','endpoint_off_grid','wire_dangling','label_dangling','global_label_dangling','net_not_bus_member','bus_to_net_conflict','duplicate_reference']);
export function dominioHallazgo(f:PcbQaFinding):DominioEvaluacion {if(f.section==='schematic_parity'||f.ruleCode==='endpoint_off_grid')return'metadatos_paridad';if(biblioteca.has(f.ruleCode))return'entorno_biblioteca';if(geometria.has(f.ruleCode))return'geometria_fabricacion';if(electrico.has(f.ruleCode)||f.section==='unconnected_items')return'electrico_por_revisar';return'otros';}
export function contarHallazgos(fs:Pick<PcbQaFinding,'engineSeverity'|'excluded'>[]):ConteosEvaluacion {const c={errores:0,avisos:0,exclusiones:0,desconocidos:0,total:fs.length};for(const f of fs){const severity=f.engineSeverity.toLowerCase();if(f.excluded||severity==='exclusion')c.exclusiones++;else if(severity==='error')c.errores++;else if(severity==='warning')c.avisos++;else c.desconocidos++;}return c;}
export interface EvidenciaVerificadaEvaluacion {run:FuenteEvaluacion; archivos:FuenteEvaluacion[]; contenidos:Map<string,Buffer>;}
const ptr=(s:string)=>s.replace(/~/g,'~0').replace(/\//g,'~1');
function parametros(run:Run,e:EvidenciaVerificadaEvaluacion):ParametroEvaluacion[]{
 const out:ParametroEvaluacion[]=[];
 const agregar=(clave:string,valor:ParametroEvaluacion['valor'],origen:ParametroEvaluacion['origen'],archivo:string,jsonPointer:string|null,estado:ParametroEvaluacion['estado']='declarado')=>{const fuente=e.archivos.find(f=>f.archivo===archivo);if(fuente)out.push({clave,valor,unidad:null,origen,fuente:{...fuente,jsonPointer},estado});};
 if(run.inputs.project){const name=run.inputs.project.name;const p=JSON.parse(e.contenidos.get(name)!.toString()) as Record<string,unknown>;
  function recorrer(v:unknown,keys:string[]){if(out.length>=2048)return;if(v===null||['number','string','boolean'].includes(typeof v)){agregar(keys.join('.'),v as ParametroEvaluacion['valor'],'project',name,'/'+keys.map(ptr).join('/'));return;}if(v&&typeof v==='object')for(const[k,x]of Object.entries(v))recorrer(x,[...keys,k]);}
  const board=p.board as Record<string,unknown>|undefined;recorrer(board?.design_settings,['board','design_settings']);recorrer(p.net_settings,['net_settings']);recorrer(p.erc,['erc']);const s=p.schematic as Record<string,unknown>|undefined;if(s?.connection_grid_size!==undefined)recorrer(s.connection_grid_size,['schematic','connection_grid_size']);
 }
 const setup=bloquesPlaca(e.contenidos.get(run.inputs.board.name)!.toString()).hijos.find(b=>b.cabeza==='setup');if(setup)agregar('setup',null,'setup',run.inputs.board.name,null);
 if(run.inputs.customRules)agregar('reglas_personalizadas',null,'dru',run.inputs.customRules.name,null);
 // Sin una resolución estructurada por objeto, un default del motor no tiene valor numérico demostrable.
 out.push({clave:'predeterminados_no_resueltos',valor:null,unidad:null,origen:'motor_default',fuente:e.run,estado:'no_determinado'});return out;
}
/** Sólo derivación: el llamador debe haber comprobado entradas/reportes como hace leerEvaluacion. */
export function derivarEvaluacion(run:Run,e:EvidenciaVerificadaEvaluacion):EvaluacionPCB {
 const hallazgos=run.findings.map(f=>{const r=e.archivos.find(x=>x.archivo===f.evidence.reportName)!;const fuente={...r,jsonPointer:f.evidence.jsonPointer};return {...f,dominio:dominioHallazgo(f),medicion:{valor:null,unidad:null,fuente},criterio:{valor:null,operador:null,origen:'no_determinado' as const,fuente,comparacion:'no_determinado' as const},decisionFuncional:'no_evaluada' as const};});
 return {version:'pcbqa.evaluacion.v1',runId:run.runId,boardHash:run.boardHash,rulesHash:run.rulesHash,isSampleData:run.isSampleData,evidencia:{run:e.run,archivos:e.archivos},motor:{...run.engine,checkType:run.checkType,result:run.result},resumen:contarHallazgos(run.findings),dominios:(Object.keys(fuentesDominio)as DominioEvaluacion[]).map(id=>{const fs=hallazgos.filter(f=>f.dominio===id);return{id,...contarHallazgos(fs),findingIds:fs.map(f=>f.findingId),fundamento:fuentesDominio[id]};}),hallazgos,parametros:parametros(run,e),cobertura:run.coverage,limites:['Los dominios organizan hallazgos; no modifican su severidad ni resultado.','Un error de CAD no demuestra por sí solo fallo del producto físico.','Parámetros declarados: clases de red y reglas locales pueden determinar otros límites por objeto.','Los reportes actuales no aportan valores numéricos estructurados de cada infracción: medición y criterio resuelto permanecen null.','No se validaron funcionamiento bajo carga, vídeo, RF, firmware, banco ni fabricación.'],decisionFuncional:'no_evaluada'};
}
/** Lectura sin escrituras ni ejecución de motores, con evidencia/hash y rutas verificadas. */
export async function leerEvaluacion(runId:string):Promise<EvaluacionPCB>{
 if(!runIdValido(runId))throw new ErrorEvaluacion(400,'runId inválido.');
 const base=path.resolve(carpetaCorridas()),dir=path.join(base,runId);let total=0;
 try{if((await lstat(dir)).isSymbolicLink()||await realpath(dir)!==dir)throw Error('Directorio enlazado.');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')throw new ErrorEvaluacion(404,'Corrida no encontrada.');throw new ErrorEvaluacion(422,'La evidencia no tiene una ruta segura.');}
 async function leer(nombre:string,bytes?:number,hash?:string){
  if(!nombre||nombre.includes('\\')||nombre.includes('\0')||path.posix.isAbsolute(nombre)||nombre.split('/').some(p=>!p||p==='.'||p==='..'))throw new ErrorEvaluacion(422,'Nombre de evidencia inválido.');
  const file=path.join(dir,nombre);if(await realpath(file)!==file)throw new ErrorEvaluacion(422,'La evidencia contiene enlaces.');
  const h=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);try{const st=await h.stat();total+=st.size;if(!st.isFile()||st.size>25*1024*1024||total>64*1024*1024)throw new ErrorEvaluacion(422,'La evidencia excede los límites.');const b=await h.readFile();if((bytes!==undefined&&b.length!==bytes)||(hash&&sha(b)!==hash))throw new ErrorEvaluacion(422,'La evidencia no coincide con su hash.');return b;}finally{await h.close();}
 }
 try{
  const runBytes=await leer('run.json'),run=PcbQaRun.parse(JSON.parse(runBytes.toString()));if(run.runId!==runId||run.inputs.board.sha256!==run.boardHash)throw Error('Identidad distinta.');
  const archivos=[run.inputs.board,...(run.inputs.project?[run.inputs.project]:[]),...(run.inputs.customRules?[run.inputs.customRules]:[]),...run.inputs.schematics,...run.reports.map(r=>r.file)];if(archivos.length>512||new Set(archivos.map(f=>f.name)).size!==archivos.length)throw Error('Entradas repetidas o excesivas.');
  const contenidos=new Map<string,Buffer>();for(const f of archivos)contenidos.set(f.name,await leer(f.name,f.bytes,f.sha256));
  const regla=congelarReglas(contenidos.get(run.inputs.board.name)!.toString(),run.inputs.project?contenidos.get(run.inputs.project.name)!:null,run.inputs.customRules?contenidos.get(run.inputs.customRules.name)!:null);if(regla.rulesHash!==run.rulesHash)throw Error('Perfil distinto.');
  if(['findings','no_findings'].includes(run.result)){
   if(run.engine.timedOut||run.toolError||run.engine.exitCode!==0&&run.engine.exitCode!==5)throw Error('Código motor inválido.');const report=run.reports.find(r=>r.kind===(run.checkType==='sch_erc'?'erc':'drc'));if(!report)throw Error('Falta reporte.');
   const raw=JSON.parse(contenidos.get(report.file.name)!.toString());const n=run.checkType==='sch_erc'?normalizarErc(raw,run.engine.exitCode):normalizarDrc(raw,report.file.name,run.engine.exitCode);
   if((run.result==='findings')!==(n.findings.length>0)||raw.kicad_version!==run.engine.version)throw Error('Resultado o versión distinto.');
   const ids=n.findings.map(f=>f.findingId);if(ids.length!==run.findings.length||new Set(run.findings.map(f=>f.findingId)).size!==ids.length)throw Error('Conteo distinto.');
   for(const f of run.findings){const original=n.findings.find(o=>o.findingId===f.findingId);if(!original||['ruleCode','engineSeverity','severity','excluded','section','message','fingerprint','items','location','references','evidence'].some(k=>JSON.stringify(original[k as keyof PcbQaFinding])!==JSON.stringify(f[k as keyof PcbQaFinding]))||JSON.stringify(original.evidence)!==JSON.stringify(f.evidence))throw Error('Hallazgo distinto al reporte.');}
   if(JSON.stringify(n.coverage.ignoredChecks)!==JSON.stringify(run.coverage.ignoredChecks)||JSON.stringify(n.coverage.includedSeverities)!==JSON.stringify(run.coverage.includedSeverities))throw Error('Cobertura distinta.');
  }else if(run.findings.length)throw Error('Resultado incompleto con hallazgos no verificables.');
  return derivarEvaluacion(run,{run:{archivo:'run.json',sha256:sha(runBytes),jsonPointer:null},archivos:archivos.map(f=>({archivo:f.name,sha256:f.sha256,jsonPointer:null})),contenidos});
 }catch(e){if(e instanceof ErrorEvaluacion)throw e;throw new ErrorEvaluacion(422,'No se pudo verificar la integridad de la corrida, sus entradas y reportes.');}
}
