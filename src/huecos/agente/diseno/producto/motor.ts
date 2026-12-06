import { createHash,randomBytes } from 'node:crypto';
import { mkdir,readFile,writeFile,readdir,lstat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PcbQaRun,PCBQA_CONTRACT_VERSION,PCBQA_DRC_ARGV,PCBQA_REVISION_LABEL_MAX,type PcbQaFinding } from '@/contracts/pcbqa';
import { congelarReglas,carpetaCorridas } from '@/server/runs/ejecutar';
import { normalizarDrc } from '@/server/runs/normalizar';
import { kicadEnv,locateKicadCli } from '@/server/kicad/locate';
import { medirTexto } from '@/huecos/metricas/medir';
import { verificarReglas } from '@/server/runs/verificar-reglas';
import { ejecutarFijo } from './proceso';

const sha=(v:Buffer|string)=>createHash('sha256').update(v).digest('hex');
const ficha=(name:string,b:Buffer)=>({name,sha256:sha(b),bytes:b.length});
const bases=['No se comprobó funcionamiento bajo carga, RF, firmware ni banco.','No implica aprobación para fabricar ni certificación.'];
const cabecera=z.object({kicad_version:z.string(),ignored_checks:z.array(z.object({key:z.string(),description:z.string()})),included_severities:z.array(z.string())});
export function normalizarErc(reporte:unknown,exitCode:0|5){
  const r=cabecera.extend({sheets:z.array(z.object({violations:z.array(z.unknown())}))}).parse(reporte),findings:PcbQaFinding[]=[];
  for(const [i,s] of r.sheets.entries())for(const [j,f] of normalizarDrc({...r,violations:s.violations},'erc.json').findings.entries())findings.push({...f,section:'erc',findingId:`sheets/${i}/violations/${j}`,evidence:{...f.evidence,jsonPointer:`/sheets/${i}/violations/${j}`}});
  if((exitCode===0)!==(findings.length===0))throw Error('El código ERC contradice las entradas del reporte.');
  return {findings,coverage:{ruleCodesReported:[...new Set(findings.map(f=>f.ruleCode))],ignoredChecks:r.ignored_checks,includedSeverities:r.included_severities,notChecked:[...bases,'ERC comprueba conexiones declaradas, no continuidad geométrica ni comportamiento eléctrico.']}};
}

/** La guarda de reglas decidió no ejecutar el DRC: no es un fallo del motor ni un resultado. */
class NoEjecutado extends Error {}

/** Único transporte del adaptador de producto: copia completa y acotada, sin configurar KiCad globalmente. */
/** Nombre legible en el panel: la idea del producto y qué se midió, dentro del límite del contrato. */
export function etiquetaCorrida(origen:{construccion?:{tipo:string;descripcion?:string;fuente?:string}},tipo:string){
  const medida=tipo==='paridad'?'DRC con paridad':tipo==='erc'?'ERC':'proyecto completo';
  // Portadora Raspberry compuesta: la referencia de la que salen los bloques.
  if(origen.construccion?.tipo==='referencia'&&origen.construccion.fuente)return `Raspberry · ${origen.construccion.fuente} · ${medida}`;
  const idea=origen.construccion?.tipo==='producto'?origen.construccion.descripcion?.replace(/\s+/g,' ').trim():'';
  if(!idea)return `Producto · ${medida}`;
  const max=PCBQA_REVISION_LABEL_MAX-medida.length-3;
  return `${idea.length>max?`${idea.slice(0,max-1).trimEnd()}…`:idea} · ${medida}`;
}

export async function correrMotorProducto(cad:string,origen:{sesionId:string;id:string;boardHash:string|null;rulesHash:string|null;isSampleData:boolean;construccion?:{tipo:string;descripcion?:string;fuente?:string}},tipo:'drc'|'erc'|'paridad'){
  const runId=`run-${new Date().toISOString().replace(/[-:TZ.]/g,'').slice(0,14)}-${randomBytes(3).toString('hex')}`,dir=path.join(carpetaCorridas(),runId);await mkdir(dir,{recursive:true});
  const entradas:{nombre:string;sha256:string;bytes:number}[]=[];let total=0;
  async function copiar(rel=''){
    for(const e of await readdir(path.join(cad,rel),{withFileTypes:true})){
      if(e.isSymbolicLink())throw Error('El proyecto contiene un enlace simbólico.');
      const nombre=path.posix.join(rel,e.name),src=path.join(cad,nombre),dst=path.join(dir,nombre);
      if(e.isDirectory()){await mkdir(dst);await copiar(nombre);continue;}
      const size=(await lstat(src)).size;total+=size;if(total>64*1024*1024||entradas.length>=512)throw Error('El proyecto excede los límites de la copia.');
      const bytes=await readFile(src);await writeFile(dst,bytes,{flag:'wx'});entradas.push({nombre,sha256:sha(bytes),bytes:bytes.length});
    }
  }
  await copiar();
  const pcb=await readFile(path.join(dir,'board.kicad_pcb')),pro=await readFile(path.join(dir,'board.kicad_pro')),dru=await readFile(path.join(dir,'board.kicad_dru')).catch(()=>null);
  const reglas=congelarReglas(pcb.toString('utf8'),pro,dru);
  if(sha(pcb)!==origen.boardHash||reglas.rulesHash!==origen.rulesHash)throw Error('La copia del motor no coincide con la revisión o sus reglas.');
  await writeFile(path.join(dir,'reglas.json'),JSON.stringify(reglas,null,2));
  const manifest=Buffer.from(JSON.stringify({version:'pcbqa.entradas-producto.v1',boardHash:sha(pcb),archivos:entradas},null,2));await writeFile(path.join(dir,'entradas-proyecto.json'),manifest);
  const config=path.join(dir,'perfil');await mkdir(config);for(const table of ['fp-lib-table','sym-lib-table'])await writeFile(path.join(config,table),`(${table==='fp-lib-table'?'fp':'sym'}_lib_table (version 7))`);
  const env={...kicadEnv(),KICAD_CONFIG_HOME:config,KICAD_CACHE_HOME:path.join(dir,'cache')};
  const args=tipo==='erc'?['sch','erc','--format','json','--units','mm','--severity-all','--exit-code-violations','--output','erc.json','board.kicad_sch']:tipo==='paridad'?[...PCBQA_DRC_ARGV.slice(0,-1),'--schematic-parity','board.kicad_pcb']:[...PCBQA_DRC_ARGV];
  const name=tipo==='erc'?'erc.json':'drc.json',bin=await locateKicadCli(),startedAt=new Date().toISOString();
  const base={contractVersion:PCBQA_CONTRACT_VERSION,runId,projectId:origen.sesionId,revisionId:origen.id,revisionLabel:etiquetaCorrida(origen,tipo),checkType:tipo==='erc'?'sch_erc' as const:'pcb_drc' as const,inputs:{board:ficha('board.kicad_pcb',pcb),project:ficha('board.kicad_pro',pro),customRules:dru?ficha('board.kicad_dru',dru):null,schematics:entradas.filter(f=>f.nombre.endsWith('.kicad_sch')).map(f=>({name:f.nombre,sha256:f.sha256,bytes:f.bytes}))},boardHash:sha(pcb),rulesHash:reglas.rulesHash,isSampleData:origen.isSampleData,startedAt,finishedAt:null as string|null,notExecutedReason:null};
  const engine={name:'kicad-cli' as const,version:'desconocida',argv:args,exitCode:null as number|null,timedOut:false,durationMs:null as number|null};
  let run:PcbQaRun,failureKind:NonNullable<PcbQaRun['toolError']>['kind']='engine_not_found';const reports:PcbQaRun['reports']=[{kind:'inputs_manifest',file:ficha('entradas-proyecto.json',manifest)}];
  try{
    if(!bin)throw Error('No se encontró KiCad.');
    failureKind='engine_failed_to_start';
    const version=await ejecutarFijo(bin,['version'],{cwd:dir,env,timeoutMs:10000,maxOutputBytes:4096});await writeFile(path.join(dir,'version.json'),JSON.stringify(version,null,2));
    if(version.exitCode!==0||!/^10\./.test(version.stdout.trim()))throw Error('Se requiere KiCad 10 con versión registrada.');engine.version=version.stdout.trim();
    if(tipo!=='erc'&&dru?.toString('utf8').trim()){
      // #29: KiCad descarta en silencio un .kicad_dru que no entiende; el canario del motor confirma que cargó.
      const v=await verificarReglas(bin,engine.version,dru),vb=Buffer.from(JSON.stringify(v,null,2));
      await writeFile(path.join(dir,'reglas-verificacion.json'),vb);reports.push({kind:'rules_verification',file:ficha('reglas-verificacion.json',vb)});
      if(v.estado==='no_cargadas'){failureKind='input_invalid';throw Error(v.mensaje);}
      if(v.estado==='sin_verificar')throw new NoEjecutado(`${v.mensaje} DRC/paridad no se consideran ejecutados; se conservan el archivo de reglas y su hash.`);
    }
    const p=await ejecutarFijo(bin,args,{cwd:dir,env,timeoutMs:60000,maxOutputBytes:2*1024*1024});Object.assign(engine,{exitCode:p.exitCode,timedOut:p.timedOut,durationMs:p.durationMs});
    await writeFile(path.join(dir,'motor.stdout'),p.stdout);await writeFile(path.join(dir,'motor.stderr'),p.stderr);await writeFile(path.join(dir,'proceso.json'),JSON.stringify({...p,bin,argv:args,stdout:undefined,stderr:undefined,stdoutSha256:sha(p.stdout),stderrSha256:sha(p.stderr)},null,2));
    failureKind=p.spawnFailed?'engine_failed_to_start':p.exitCode===3?'input_invalid':'unexpected_exit_code';
    if(p.timedOut||p.outputTruncated||p.spawnFailed)throw Error(p.timedOut?'Tiempo de KiCad agotado.':p.outputTruncated?'Salida de KiCad excesiva.':p.spawnError??'No arrancó KiCad.');
    if(p.exitCode!==0&&p.exitCode!==5)throw Error(`KiCad terminó con código ${p.exitCode}.`);
    failureKind='report_missing';
    if((await lstat(path.join(dir,name))).size>25*1024*1024)throw Error('Reporte de KiCad demasiado grande.');
    failureKind='report_invalid';
    const bytes=await readFile(path.join(dir,name));reports.unshift({kind:tipo==='erc'?'erc':'drc',file:ficha(name,bytes)});
    const raw=JSON.parse(bytes.toString('utf8')),h=cabecera.parse(raw);if(h.kicad_version!==engine.version)throw Error('La versión del reporte difiere del motor.');
    if(!['error','warning','exclusion'].every(s=>h.included_severities.includes(s)))throw Error('El reporte no incluye todas las severidades requeridas.');
    if(tipo!=='erc')z.object({violations:z.array(z.unknown()),unconnected_items:z.array(z.unknown()),schematic_parity:z.array(z.unknown())}).parse(raw);
    const n=tipo==='erc'?normalizarErc(raw,p.exitCode):normalizarDrc(raw,name,p.exitCode);
    if(tipo!=='erc')n.coverage.notChecked.push(tipo==='paridad'?'Se comprobó paridad esquema–PCB; no funcionamiento eléctrico.':'Esta corrida DRC no comprobó paridad esquema–PCB.');
    run=PcbQaRun.parse({...base,engine,reports,...n,result:n.findings.length?'findings':'no_findings',toolError:null,finishedAt:new Date().toISOString()});
  }catch(e){if(e instanceof NoEjecutado)run=PcbQaRun.parse({...base,engine,reports,result:'not_executed',findings:[],coverage:{ruleCodesReported:[],ignoredChecks:[],includedSeverities:[],notChecked:[...bases,e.message]},toolError:null,notExecutedReason:e.message,finishedAt:new Date().toISOString()});
    else run=PcbQaRun.parse({...base,engine,reports,result:'tool_error',findings:[],coverage:{ruleCodesReported:[],ignoredChecks:[],includedSeverities:[],notChecked:[...bases,'La herramienta no completó una comprobación válida.']},toolError:{kind:engine.timedOut?'timeout':failureKind,message:(e as Error).message},finishedAt:new Date().toISOString()});}
  await writeFile(path.join(dir,'run.json'),JSON.stringify(run,null,2));
  try{await writeFile(path.join(dir,'metricas.json'),JSON.stringify(medirTexto(pcb.toString('utf8'),sha(pcb)),null,2));}catch{/* Una métrica ausente nunca altera el resultado del motor. */}
  return {run,dir,reportName:name};
}
