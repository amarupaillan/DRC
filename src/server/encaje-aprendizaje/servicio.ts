import { execFile } from 'node:child_process';
import { createHash,randomUUID } from 'node:crypto';
import { mkdir,readFile,writeFile,lstat,readdir } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PcbQaRun,type PcbQaRun as Run } from '@/contracts/pcbqa';
import { RevisionProducto } from '@/huecos/contexto/construccion';
import { kicadEnv } from '@/server/kicad/locate';
import { stateDir } from '@/server/state';
import { congelarReglas } from '@/server/runs/ejecutar';
import { normalizarDrc } from '@/server/runs/normalizar';
import { EntradaEncaje,Seleccion,type CadMedido,type MedicionEncaje,type RespuestaEncaje } from './tipos';
import { comprobarEncaje } from './geometria';
import { evaluarRegresion,type Observacion } from './regresion';

export class ErrorEncaje extends Error {constructor(public status:number,message:string){super(message);}}
const sha=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex');
const raiz=()=>path.resolve(stateDir());
const almacen=()=>path.join(raiz(),'encaje-aprendizaje');
async function seguro(file:string){const relativo=path.relative(raiz(),file);if(relativo.startsWith('..')||path.isAbsolute(relativo))throw new ErrorEncaje(400,'Ruta fuera del estado.');let actual=raiz();if((await lstat(actual)).isSymbolicLink())throw new ErrorEncaje(409,'Enlace no admitido en estado.');for(const s of relativo.split(path.sep)){actual=path.join(actual,s);if((await lstat(actual)).isSymbolicLink())throw new ErrorEncaje(409,'Enlace no admitido en evidencia.');}return readFile(file);}
const json=async(file:string)=>JSON.parse((await seguro(file)).toString());
async function grupoCorrida(r:Run,vistos=new Set<string>()):Promise<string>{
  if(vistos.has(r.runId)||vistos.size>100)throw new ErrorEncaje(409,'Linaje de revisiones cíclico o excesivo.');vistos.add(r.runId);
  let origen:unknown;try{origen=await json(path.join(raiz(),'pcbqa','runs',r.runId,'origen.json'));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return `proyecto:${r.projectId}`;throw e;}
  const o=z.object({padreRunId:z.string().regex(/^run-\d{14}-[0-9a-f]{6}$/),padreBoardHash:z.string().regex(/^[0-9a-f]{64}$/)}).parse(origen);
  const padre=PcbQaRun.parse(await json(path.join(raiz(),'pcbqa','runs',o.padreRunId,'run.json')));
  if(padre.boardHash!==o.padreBoardHash||sha(await seguro(path.join(raiz(),'pcbqa','runs',o.padreRunId,'board.kicad_pcb')))!==o.padreBoardHash)throw new ErrorEncaje(409,'Linaje CAD inconsistente.');
  return grupoCorrida(padre,vistos);
}
type FuenteCad={bytes:Buffer;boardHash:string;rulesHash:string;grupo:string;run:Run|null;seleccion:z.infer<typeof Seleccion>;isSampleData:boolean;};
async function cargar(entrada:unknown):Promise<FuenteCad>{
  const s=Seleccion.parse(entrada);let bytes:Buffer,boardHash:string,rulesHash:string,grupo:string,run:Run|null=null,isSampleData=false;
  if(s.runId){const dir=path.join(raiz(),'pcbqa','runs',s.runId);run=PcbQaRun.parse(await json(path.join(dir,'run.json')));if(run.runId!==s.runId)throw new ErrorEncaje(409,'Identidad de corrida distinta.');bytes=await seguro(path.join(dir,'board.kicad_pcb'));boardHash=run.boardHash;grupo=`proyecto:${run.projectId}`;isSampleData=run.isSampleData;
    if(run.inputs.board.sha256!==boardHash)throw new ErrorEncaje(409,'Manifest de entrada CAD inconsistente.');
    const pro=run.inputs.project?await seguro(path.join(dir,'board.kicad_pro')):null,dru=run.inputs.customRules?await seguro(path.join(dir,'board.kicad_dru')):null;
    if(pro&&sha(pro)!==run.inputs.project?.sha256||dru&&sha(dru)!==run.inputs.customRules?.sha256)throw new ErrorEncaje(409,'Entradas de reglas alteradas.');
    rulesHash=congelarReglas(bytes.toString(),pro,dru).rulesHash;if(run.rulesHash&&run.rulesHash!==rulesHash)throw new ErrorEncaje(409,'rulesHash no coincide con las reglas del CAD.');
  }else{const dir=path.join(raiz(),'productos',s.productoId!);const rev=RevisionProducto.parse(await json(path.join(dir,'revision.json')));if(rev.id!==s.productoId||!rev.boardHash)throw new ErrorEncaje(409,'Producto sin CAD verificable.');boardHash=rev.boardHash;bytes=await seguro(path.join(dir,'cad','board.kicad_pcb'));grupo=`proyecto:${rev.sesionId}`;isSampleData=rev.isSampleData;
    for(const a of rev.archivos){if(!a.nombre||path.isAbsolute(a.nombre)||a.nombre.split(/[\\/]/).some(p=>p==='..'||p===''))throw new ErrorEncaje(409,'Manifest con ruta inválida.');if(sha(await seguro(path.join(dir,'cad',a.nombre)))!==a.sha256)throw new ErrorEncaje(409,'Un archivo del producto cambió.');}
    const pro=rev.archivos.some(a=>a.nombre==='board.kicad_pro')?await seguro(path.join(dir,'cad','board.kicad_pro')):null,dru=rev.archivos.some(a=>a.nombre==='board.kicad_dru')?await seguro(path.join(dir,'cad','board.kicad_dru')):null;
    rulesHash=congelarReglas(bytes.toString(),pro,dru).rulesHash;if(rev.rulesHash&&rev.rulesHash!==rulesHash)throw new ErrorEncaje(409,'rulesHash no coincide con los archivos del producto.');
    const placa=rev.archivos.find(a=>a.nombre==='board.kicad_pcb');if(!placa||placa.sha256!==boardHash)throw new ErrorEncaje(409,'Manifest sin hash de PCB.');
    try {run=PcbQaRun.parse(await json(path.join(dir,'drc-run.json')));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    if(run&&run.boardHash!==boardHash)throw new ErrorEncaje(409,'DRC pertenece a otro CAD.');
    // El producto y sus corridas deben compartir grupo para evitar fuga entre train y holdout.
    if(run)grupo=`proyecto:${run.projectId}`;
  }
  if(sha(bytes)!==boardHash||s.boardHash&&s.boardHash!==boardHash)throw new ErrorEncaje(409,'Hash CAD distinto. Recarga la revisión.');
  if(bytes.length>20*1024*1024)throw new ErrorEncaje(413,'CAD demasiado grande para esta medición.');
  if(run){if(run.checkType==='pcb_drc'&&['findings','no_findings'].includes(run.result)&&(run.engine.exitCode!==0&&run.engine.exitCode!==5||!run.reports.some(r=>r.kind==='drc')))throw new ErrorEncaje(409,'DRC terminado sin registro de motor completo.');const rdir=path.join(raiz(),'pcbqa','runs',run.runId);for(const r of run.reports){if(!/^[A-Za-z0-9_.-]+$/.test(r.file.name))throw new ErrorEncaje(409,'Nombre de reporte inválido.');let b:Buffer;try{b=await seguro(path.join(rdir,r.file.name));}catch(e){if(s.productoId&&(e as NodeJS.ErrnoException).code==='ENOENT')b=await seguro(path.join(raiz(),'productos',s.productoId,r.file.name));else throw e;}if(sha(b)!==r.file.sha256)throw new ErrorEncaje(409,'Reporte DRC alterado.');
      if(r.kind==='drc'&&run.checkType==='pcb_drc'&&['findings','no_findings'].includes(run.result)){const normal=normalizarDrc(JSON.parse(b.toString()),r.file.name,run.engine.exitCode===0?0:5);if(normal.findings.filter(x=>!x.excluded).length!==run.findings.filter(x=>!x.excluded).length)throw new ErrorEncaje(409,'Hallazgos normalizados distintos del reporte original.');}}
    grupo=await grupoCorrida(run);
    isSampleData=isSampleData||run.isSampleData;
  }
  return {bytes,boardHash,rulesHash,grupo,run,seleccion:s,isSampleData};
}
const CadMotor=z.object({version:z.string().min(1),anchoMm:z.number().finite().positive(),altoMm:z.number().finite().positive(),espesorMm:z.number().finite().positive().nullable(),referencias:z.array(z.string()),lados:z.record(z.string(),z.enum(['superior','inferior'])),huellas:z.number().int().min(0),pads:z.number().int().min(0),pistas:z.number().int().min(0),vias:z.number().int().min(0),metodoMedicion:z.enum(['contorno-poligonizado-kicad','circulo-analitico-cota-superior-1nm']),medicionAnalitica:z.object({tipo:z.literal('circulo'),centroMm:z.tuple([z.number().finite(),z.number().finite()]),radioMm:z.number().finite().positive(),diametroCotaSuperiorMm:z.number().finite().positive(),fuente:z.string(),precisionMm:z.literal(0.000001)}).nullable()}).strict();
async function medir(f:FuenteCad):Promise<CadMedido>{
  await mkdir(almacen(),{recursive:true});const id=randomUUID(),dir=path.join(almacen(),id);await mkdir(dir);await writeFile(path.join(dir,'board.kicad_pcb'),f.bytes,{flag:'wx'});
  const bin=process.env.PCBQA_KICAD_PYTHON||'/Applications/KiCad/KiCad.app/Contents/Frameworks/Python.framework/Versions/Current/bin/python3';
  const args=[path.join(process.cwd(),'src/server/encaje-aprendizaje/medir_cad.py')];const start=Date.now();
  const result=await new Promise<{stdout:string;stderr:string;error:string|null;exitCode:number|null;timedOut:boolean}>(resolve=>execFile(/* turbopackIgnore: true */ bin,args,{cwd:dir,env:kicadEnv(),timeout:20000,maxBuffer:1024*1024,windowsHide:true},(error,stdout,stderr)=>resolve({stdout:String(stdout),stderr:String(stderr),error:error?.message??null,exitCode:error?typeof error.code==='number'?error.code:null:0,timedOut:Boolean(error?.killed)})));
  await writeFile(path.join(dir,'motor.stdout'),result.stdout,{flag:'wx'});await writeFile(path.join(dir,'motor.stderr'),result.stderr,{flag:'wx'});
  let motor:z.infer<typeof CadMotor>|null=null;try{motor=CadMotor.parse(JSON.parse(result.stdout));}catch{/* conserva el error y bytes originales */}
  await writeFile(path.join(dir,'motor.json'),JSON.stringify({motor:'KiCad pcbnew',version:motor?.version??null,argv:['medir_cad.py'],input:{name:'board.kicad_pcb',sha256:f.boardHash},...result,stdout:undefined,stderr:undefined,stdoutSha256:sha(result.stdout),stderrSha256:sha(result.stderr),durationMs:Date.now()-start},null,2),{flag:'wx'});
  if(result.error||!motor)throw new ErrorEncaje(422,'KiCad no pudo medir un contorno único cerrado. Se conservó el diagnóstico; no hay medidas sustitutas.');
  const actual=await cargar(f.seleccion);if(actual.boardHash!==f.boardHash)throw new ErrorEncaje(409,'El CAD cambió durante la medición.');
  const cad:CadMedido={...motor,boardHash:f.boardHash,isSampleData:f.isSampleData,medicionCadId:id,fuente:`encaje-aprendizaje/${id}/motor.stdout (KiCad ${motor.version}; PCB SHA256 ${f.boardHash})`};
  await writeFile(path.join(dir,'cad.json'),JSON.stringify(cad,null,2),{flag:'wx'});return cad;
}
const features=(c:CadMedido)=>[c.anchoMm,c.altoMm,c.huellas,c.pads,c.pistas,c.vias];
const perfil=(r:Run)=>sha(JSON.stringify({checkType:r.checkType,rulesHash:r.rulesHash,engine:r.engine.name,version:r.engine.version,argv:r.engine.argv,coverage:{ignoredChecks:r.coverage.ignoredChecks,includedSeverities:r.coverage.includedSeverities,notChecked:r.coverage.notChecked}}));
type RegistroObservacion={observacion:Observacion;seleccion:z.infer<typeof Seleccion>;cadId:string;cadHash:string;motorHash:string;};
async function registrarObservacion(f:FuenteCad,c:CadMedido){if(!f.run||!f.run.rulesHash||f.run.engine.version!==c.version||f.isSampleData||!['findings','no_findings'].includes(f.run.result)||f.run.checkType!=='pcb_drc')return;
  const r=f.run;const o:Observacion={id:r.runId,grupo:f.grupo,boardHash:f.boardHash,perfil:perfil(r),features:features(c),objetivo:r.findings.filter(x=>!x.excluded).length,isSampleData:false};
  const dir=path.join(almacen(),'observaciones');await mkdir(dir,{recursive:true});const file=path.join(dir,sha(o.perfil+o.boardHash+o.grupo)+'.json');
  try{await writeFile(file,JSON.stringify({observacion:o,seleccion:f.seleccion,cadId:c.medicionCadId,cadHash:sha(await seguro(path.join(almacen(),c.medicionCadId,'cad.json'))),motorHash:sha(await seguro(path.join(almacen(),c.medicionCadId,'motor.stdout')))} satisfies RegistroObservacion,null,2),{flag:'wx'});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
}
async function observaciones(){const dir=path.join(almacen(),'observaciones'),out:Observacion[]=[];const names=await readdir(dir).catch(()=>[]);
  for(const n of names.filter(n=>/^[0-9a-f]{64}\.json$/.test(n))){try{const r=await json(path.join(dir,n)) as RegistroObservacion;const f=await cargar(r.seleccion),o=r.observacion;const c=await json(path.join(almacen(),z.string().uuid().parse(r.cadId),'cad.json')) as CadMedido;
    if(sha(await seguro(path.join(almacen(),r.cadId,'cad.json')))!==r.cadHash||sha(await seguro(path.join(almacen(),r.cadId,'motor.stdout')))!==r.motorHash||sha(await seguro(path.join(almacen(),r.cadId,'board.kicad_pcb')))!==o.boardHash)continue;
    if(!f.run||f.run.engine.version!==c.version||f.isSampleData||f.boardHash!==o.boardHash||f.grupo!==o.grupo||perfil(f.run)!==o.perfil||o.objetivo!==f.run.findings.filter(x=>!x.excluded).length||!['findings','no_findings'].includes(f.run.result)||o.isSampleData||JSON.stringify(o.features)!==JSON.stringify(features(c))||c.boardHash!==f.boardHash)continue;
    out.push(o);
  }catch{/* evidencia ausente/alterada nunca entra al aprendizaje */}}
  return out;
}
async function aprendizaje(f:FuenteCad){return evaluarRegresion(await observaciones(),f.run?perfil(f.run):'sin-drc-comparable');}
async function historial(seleccion:z.infer<typeof Seleccion>,hash:string){const dir=path.join(almacen(),'mediciones'),out:MedicionEncaje[]=[];for(const n of (await readdir(dir).catch(()=>[])).filter(n=>/^[0-9a-f-]{36}\.json$/.test(n))){try{const m=await json(path.join(dir,n)) as MedicionEncaje;if(m.boardHash===hash&&(seleccion.runId?m.entrada.runId===seleccion.runId&&!m.entrada.productoId:m.entrada.productoId===seleccion.productoId&&!m.entrada.runId))out.push(m);}catch{/* corrupción no se presenta como resultado */}}return out.sort((a,b)=>b.creada.localeCompare(a.creada)).slice(0,50);}
export async function consultarEncaje(s:unknown):Promise<RespuestaEncaje>{const f=await cargar(s),cad=await medir(f);return {cad,drcPendiente:!f.run,historial:await historial(f.seleccion,f.boardHash),aprendizaje:(await aprendizaje(f)).resumen};}
export async function ejecutarEncaje(entrada:unknown):Promise<RespuestaEncaje>{const e=EntradaEncaje.parse(entrada),f=await cargar({runId:e.runId,productoId:e.productoId,boardHash:e.boardHash}),cad=await medir(f);
  let resultado:ReturnType<typeof comprobarEncaje>;try{resultado=comprobarEncaje(cad,e);}catch(error){throw new ErrorEncaje(400,(error as Error).message);}
  const medicion:MedicionEncaje={id:randomUUID(),creada:new Date().toISOString(),boardHash:f.boardHash,isSampleData:f.isSampleData,...resultado,entrada:e,cad};
  const dir=path.join(almacen(),'mediciones');await mkdir(dir,{recursive:true});await writeFile(path.join(dir,medicion.id+'.json'),JSON.stringify(medicion,null,2),{flag:'wx'});await registrarObservacion(f,cad);
  return {cad,medicion,drcPendiente:!f.run,historial:await historial(f.seleccion,f.boardHash),aprendizaje:(await aprendizaje(f)).resumen};
}
export const EntradaPriorizar=z.object({accion:z.literal('priorizar'),referenciaRunId:z.string().regex(/^run-\d{14}-[0-9a-f]{6}$/).optional(),candidatas:z.array(Seleccion.refine(x=>Boolean(x.boardHash),'Hash obligatorio')).min(2).max(20)}).strict();
export async function priorizarEncaje(entrada:unknown){const e=EntradaPriorizar.parse(entrada),fuentes:FuenteCad[]=[];
  for(const s of e.candidatas)fuentes.push(await cargar(s));
  if(new Set(fuentes.map(f=>f.boardHash)).size!==fuentes.length)throw new ErrorEncaje(400,'Selecciona CAD distintos, no repeticiones del mismo hash.');
  if(new Set(fuentes.map(f=>f.grupo)).size!==1)throw new ErrorEncaje(409,'Solo se ordenan variantes del mismo proyecto y linaje.');
  const referencia=e.referenciaRunId?await cargar({runId:e.referenciaRunId}):fuentes[0];
  if(!referencia.run||referencia.run.checkType!=='pcb_drc'||!referencia.run.rulesHash||!['findings','no_findings'].includes(referencia.run.result))throw new ErrorEncaje(409,'La referencia necesita DRC terminado, no ERC, tool_error ni not_executed.');
  if(referencia.grupo!==fuentes[0].grupo||fuentes.some(f=>f.rulesHash!==referencia.rulesHash))throw new ErrorEncaje(409,'El perfil de referencia debe compartir proyecto y reglas recalculadas con todas las candidatas.');
  const firma=perfil(referencia.run);
  for(const f of fuentes){
    if(f.run&&(f.run.checkType!=='pcb_drc'||!['findings','no_findings'].includes(f.run.result)||perfil(f.run)!==firma))throw new ErrorEncaje(409,'Las candidatas medidas deben compartir perfil DRC terminado, reglas, cobertura y motor.');
    if(!f.run&&(!f.seleccion.productoId||!e.referenciaRunId))throw new ErrorEncaje(409,'Un producto aún sin DRC requiere referenciaRunId del mismo proyecto y reglas.');
  }
  const candidatas=[];for(const f of fuentes)candidatas.push({f,cad:await medir(f)});
  if(candidatas.some(c=>c.cad.version!==referencia.run!.engine.version))throw new ErrorEncaje(409,'La versión del medidor CAD debe coincidir exactamente con KiCad de referencia.');
  const modelo=await aprendizaje(referencia);
  const orden=candidatas.map(({f,cad},indice)=>{const estimacion=modelo.predecir(features(cad));return {seleccion:f.seleccion,boardHash:f.boardHash,drcPendiente:!f.run,prediccionHallazgos:estimacion,metodo:estimacion===null?'heuristica':'regresion',complejidad:cad.pistas+cad.vias,indice,motivo:estimacion===null?'Sin modelo validado o fuera del rango de entrenamiento. Orden por segmentos + vías.':'Estimación experimental de entradas DRC; requiere volver a medir cada variante.'};});
  // No mezclar escalas en una misma lista: cualquier candidata fuera de dominio devuelve toda la lista a heurística.
  if(orden.some(o=>o.metodo==='heuristica'))for(const o of orden){o.metodo='heuristica';o.prediccionHallazgos=null;o.motivo='Comparación completa por segmentos + vías: modelo no habilitado para todas las candidatas.';}
  orden.sort((a,b)=>(a.prediccionHallazgos??a.complejidad)-(b.prediccionHallazgos??b.complejidad)||a.indice-b.indice);
  return {orden,referenciaRunId:referencia.run.runId,aprendizaje:modelo.resumen,notChecked:['El orden no incorpora ninguna variante al diseño ni sustituye DRC, ERC, encaje o aprobación humana.']};
}
