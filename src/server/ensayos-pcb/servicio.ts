import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { correrMotorProducto } from '@/huecos/agente/diseno/producto/motor';
import { crearCorrida } from '@/server/runs/ejecutar';
import { comparar, guardarComparacion } from '@/server/runs/comparar';
import { stateDir } from '@/server/state';
import { cargarFuente, ErrorEnsayo, leerSeguro, sha, verificarOriginales, type FuenteEnsayo } from './fuente';
import { etapa, etapasIniciales, exportarNetlist, fichaGuardada, inspeccionarFuente, LIMITES_SUITE, medirGeometria, repetirEncaje, tieneEsquema } from './etapas';
import type { AlcanceEnsayos, EnsayoId, EtapaEnsayo, SeleccionEnsayos, SuiteEnsayos } from './tipos';

const raiz=()=>path.join(stateDir(),'ensayos-pcb');
export function directorioEnsayo(id:string){return path.join(raiz(),z.string().uuid().parse(id));}
const now=()=>new Date().toISOString();
const MAX_AGE=10*60*1000;
type Trabajo={pid:number;creado:string;seleccion:SeleccionEnsayos;slot:number;};
const enProceso=new Set<string>();
const sigueVivo=(pid:number)=>{try{process.kill(pid,0);return true;}catch{return false;}};
async function guardar(s:SuiteEnsayos){s.actualizada=now();const file=path.join(directorioEnsayo(s.id),'estado.json'),tmp=`${file}.${randomUUID()}.tmp`;await writeFile(tmp,JSON.stringify(s,null,2),{flag:'wx'});await rename(tmp,file);}
async function liberar(id:string,slot:number){
  const file=path.join(raiz(),`.slot-${slot}.json`);
  try{const lock=JSON.parse(await readFile(file,'utf8'));if(lock.id===id)await unlink(file);}catch{/* Ya liberado o nunca reservado. */}
}
async function reservar(id:string):Promise<number>{
  await mkdir(raiz(),{recursive:true});
  for(let slot=0;slot<2;slot++){
    const file=path.join(raiz(),`.slot-${slot}.json`);
    try{const lock=JSON.parse(await leerSeguro(file).then(b=>b.toString()));if(!sigueVivo(lock.pid)||Date.now()-Date.parse(lock.creado)>MAX_AGE)await unlink(file);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')continue;}
    try{const lock=await open(file,'wx');try{await lock.writeFile(JSON.stringify({id,pid:process.pid,creado:now()}));}finally{await lock.close();}return slot;}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
  }
  throw new ErrorEnsayo(429,'Ya hay dos suites en curso. Espera a que termine una antes de iniciar otra.');
}
export async function leerEnsayo(id:string):Promise<SuiteEnsayos|null>{
  const dir=directorioEnsayo(id);let s:SuiteEnsayos;
  try{s=JSON.parse((await leerSeguro(path.join(dir,'estado.json'))).toString());}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}
  if(s.id!==id||s.version!=='pcbqa.suite-ensayos.v1')throw new ErrorEnsayo(409,'Registro de ensayo inválido.');
  if(s.estado==='queued'||s.estado==='running'){
    const t=JSON.parse((await leerSeguro(path.join(dir,'trabajo.json'))).toString()) as Trabajo;
    if(!sigueVivo(t.pid)||Date.now()-Date.parse(s.actualizada)>MAX_AGE){
      s.estado='tool_error';s.error='El servidor interrumpió el ensayo o se agotó su ventana de diez minutos. No se reintentó ni se dio por completado.';s.terminada=now();
      s.etapas=s.etapas.map(e=>e.estado==='queued'||e.estado==='running'?{...e,estado:'tool_error',detalle:s.error!}:e);
      await guardar(s);await liberar(id,t.slot);
    }
  }
  return s;
}
export async function ultimoEnsayo(seleccion:{runId?:string;productoId?:string;boardHash?:string}):Promise<SuiteEnsayos|null>{
  const ids=(await readdir(raiz()).catch(()=>[])).filter(n=>z.string().uuid().safeParse(n).success);
  const suites:SuiteEnsayos[]=[];
  for(const id of ids){const s=await leerEnsayo(id);if(s&&(!seleccion.boardHash||s.boardHash===seleccion.boardHash)&&(seleccion.runId?s.baseRunId===seleccion.runId:s.productoId===seleccion.productoId))suites.push(s);}
  return suites.sort((a,b)=>b.creada.localeCompare(a.creada))[0]??null;
}
export async function consultarAlcance(entrada:unknown):Promise<AlcanceEnsayos>{
  const f=await cargarFuente(entrada);await verificarOriginales(f);const etapas=etapasIniciales(f),ficha=await fichaGuardada(f);
  if(ficha){const i=etapas.findIndex(e=>e.id==='encaje');etapas[i]=etapa('encaje','queued',`Ficha guardada ${ficha.id}: se repetirán sus cotas y fuentes sobre este mismo hash.`,{evidencia:`encaje-aprendizaje/mediciones/${ficha.id}.json`});}
  return {seleccion:f.seleccion,etapas,transporte:f.proyectoCompleto?'proyecto_completo':'pcb_pro_reglas',isSampleData:f.isSampleData,notChecked:LIMITES_SUITE};
}
export async function crearEnsayo(entrada:unknown):Promise<{ensayo:SuiteEnsayos;nuevo:boolean}>{
  const f=await cargarFuente(entrada);await verificarOriginales(f);
  // Repetir un clic o montar la misma pantalla conserva la tarea en curso.
  const anterior=await ultimoEnsayo(f.seleccion);
  if(anterior&&(anterior.estado==='queued'||anterior.estado==='running'))return {ensayo:anterior,nuevo:false};
  const id=randomUUID(),slot=await reservar(id),dir=directorioEnsayo(id);
  try{
    await mkdir(dir);await mkdir(path.join(dir,'cad'));
    for(const a of f.archivos){const dst=path.join(dir,'cad',a.nombre);await mkdir(path.dirname(dst),{recursive:true});await writeFile(dst,await leerSeguro(path.join(f.cad,a.nombre)),{flag:'wx'});}
    await verificarOriginales(f);
    const ensayo:SuiteEnsayos={version:'pcbqa.suite-ensayos.v1',id,baseRunId:f.base?.runId??null,productoId:f.producto?.id??null,boardHash:f.boardHash,rulesHash:f.rulesHash,isSampleData:f.isSampleData,estado:'queued',etapas:etapasIniciales(f),run:null,comparacion:null,transporte:f.proyectoCompleto?'proyecto_completo':'pcb_pro_reglas',notChecked:[...LIMITES_SUITE,...(!f.proyectoCompleto?['Solo se transportan PCB, proyecto y reglas disponibles. No se copiaron esquema ni bibliotecas locales.']:[])],creada:now(),actualizada:now(),terminada:null,error:null,originalesIntactos:null,entradas:f.archivos};
    await writeFile(path.join(dir,'trabajo.json'),JSON.stringify({pid:process.pid,creado:ensayo.creada,seleccion:f.seleccion,slot} satisfies Trabajo),{flag:'wx'});
    await guardar(ensayo);return {ensayo,nuevo:true};
  }catch(e){await liberar(id,slot);throw e;}
}

/** La suite sólo orquesta adaptadores; cada resultado conserva su evidencia original. */
export async function ejecutarEnsayo(id:string):Promise<SuiteEnsayos>{
  if(enProceso.has(id))throw new ErrorEnsayo(409,'Este ensayo ya está ejecutándose.');
  const s=await leerEnsayo(id);if(!s)throw new ErrorEnsayo(404,'Ensayo no encontrado.');
  if(s.estado==='completed'||s.estado==='tool_error')return s;
  const dir=directorioEnsayo(id),t=JSON.parse((await leerSeguro(path.join(dir,'trabajo.json'))).toString()) as Trabajo;
  if(t.pid!==process.pid)throw new ErrorEnsayo(409,'La tarea pertenece a otro proceso local.');
  enProceso.add(id);
  const set=async(e:EtapaEnsayo)=>{s.etapas=s.etapas.map(x=>x.id===e.id?e:x);await guardar(s);};
  const empezar=async(id:EnsayoId)=>set(etapa(id,'running','Ejecutando sobre la copia aislada.'));
  let f:FuenteEnsayo|null=null;
  try{
    f=await cargarFuente(t.seleccion);await verificarOriginales(f);s.estado='running';await guardar(s);
    // El manifiesto transportado es la entrada. No copiar archivos nuevos aparecidos en la fuente.
    for(const a of s.entradas)if(sha(await leerSeguro(path.join(dir,'cad',a.nombre)))!==a.sha256)throw new ErrorEnsayo(409,'La copia aislada no coincide con el manifiesto.');
    const esquema=tieneEsquema(f);
    await empezar('drc');if(esquema)await empezar('paridad');
    const identidad=f.producto??{id:f.base!.revisionId,sesionId:f.base!.projectId,boardHash:f.boardHash,rulesHash:f.rulesHash,isSampleData:f.isSampleData};
    const motor=f.proyectoCompleto?await correrMotorProducto(path.join(dir,'cad'),identidad,esquema?'paridad':'drc'):await crearCorrida({board:{nombre:'board.kicad_pcb',datos:f.board},project:f.project?{nombre:'board.kicad_pro',datos:f.project}:null,rules:f.rules?{nombre:'board.kicad_dru',datos:f.rules}:null,projectId:f.base!.projectId,revisionId:f.base!.revisionId,revisionLabel:f.base!.revisionLabel});
    const run={...motor.run,isSampleData:f.isSampleData};
    if(!f.proyectoCompleto)run.coverage.notChecked=[...new Set([...f.base!.coverage.notChecked,...run.coverage.notChecked])];
    await writeFile(path.join(motor.dir,'run.json'),JSON.stringify(run,null,2));
    await writeFile(path.join(motor.dir,'ensayo-origen.json'),JSON.stringify({suiteId:s.id,baseRunId:f.base?.runId??null,boardHash:s.boardHash,transporte:s.transporte,creado:now()},null,2),{flag:'wx'});
    s.run=run;
    const motorEstado=run.result,fallo=run.toolError?.message??run.notExecutedReason;
    const cantidad=run.findings.filter(x=>x.section!=='schematic_parity').length;
    await set(etapa('drc',motorEstado==='findings'||motorEstado==='no_findings'?(cantidad?'findings':'no_findings'):motorEstado,fallo??`${cantidad} entradas de reglas y continuidad. No equivale a aprobación.`,{runId:run.runId,evidencia:`pcbqa/runs/${run.runId}/run.json`,findings:['findings','no_findings'].includes(run.result)?cantidad:null,notChecked:run.coverage.notChecked}));
    if(esquema){const n=run.findings.filter(x=>x.section==='schematic_parity').length;await set(etapa('paridad',motorEstado==='findings'||motorEstado==='no_findings'?(n?'findings':'no_findings'):motorEstado,fallo??`${n} diferencias declaradas entre esquema y PCB. Comparte la corrida DRC con --schematic-parity.`,{runId:run.runId,evidencia:`pcbqa/runs/${run.runId}/drc.json`,findings:['findings','no_findings'].includes(run.result)?n:null,notChecked:run.coverage.notChecked}));}
    if(f.base){
      const coberturaIgual=JSON.stringify(f.base.engine.argv)===JSON.stringify(run.engine.argv)&&JSON.stringify(f.base.coverage.ignoredChecks)===JSON.stringify(run.coverage.ignoredChecks)&&JSON.stringify(f.base.coverage.includedSeverities)===JSON.stringify(run.coverage.includedSeverities);
      if(coberturaIgual){s.comparacion={...comparar(f.base,run),isSampleData:s.isSampleData};await guardarComparacion(s.comparacion);}
      else s.notChecked.push('La corrida anterior y esta suite tienen distinto alcance o argumentos. No se clasifican hallazgos como corregidos entre ambas.');
    }
    if(esquema&&f.proyectoCompleto){
      await empezar('erc');const erc=await correrMotorProducto(path.join(dir,'cad'),identidad,'erc');
      await set(etapa('erc',erc.run.result,erc.run.toolError?.message??erc.run.notExecutedReason??`${erc.run.findings.length} entradas ERC. Comprueba conexiones declaradas; no comportamiento eléctrico.`,{runId:erc.run.runId,evidencia:`pcbqa/runs/${erc.run.runId}/run.json`,findings:['findings','no_findings'].includes(erc.run.result)?erc.run.findings.length:null,notChecked:erc.run.coverage.notChecked}));
      await empezar('netlist');
      try{
        const n=await exportarNetlist(dir,f.boardHash);
        await set(etapa('netlist','no_findings','KiCad exportó la netlist de esta copia. Es un inventario de conexiones declaradas, no una aprobación.',{evidencia:`ensayos-pcb/${s.id}/netlist-motor.json`,notChecked:['La exportación no verifica que la pieza física ni el circuito funcionen.']}));
        if(f.producto?.construccion.tipo==='producto'){
          await empezar('estatica');try{const informe=await inspeccionarFuente(f,dir,n.netlist,n.version),revisar=informe.observaciones.filter(x=>x.estado==='revisar'),pendientes=informe.observaciones.filter(x=>x.estado==='pendiente');await set(etapa('estatica',revisar.length?'findings':'no_findings',`${revisar.length} observaciones para revisar; ${pendientes.length} aspectos pendientes. Se contrastaron pads y netlist con el pinout documentado.`,{evidencia:`ensayos-pcb/${s.id}/inspeccion.json`,findings:revisar.length,notChecked:[...informe.notChecked,...pendientes.map(x=>`${x.titulo}: ${x.detalle}`)]}));}catch(e){await set(etapa('estatica','tool_error',(e as Error).message));}
        }
      }catch(e){await set(etapa('netlist','tool_error',(e as Error).message,{evidencia:`ensayos-pcb/${s.id}/netlist-motor.json`}));if(f.producto?.construccion.tipo==='producto')await set(etapa('estatica','not_executed','No se pudo exportar una netlist válida para contrastar pinout y conexiones.'));}
    }
    await empezar('geometria');
    try{const cad=await medirGeometria(f);await writeFile(path.join(dir,'geometria.json'),JSON.stringify(cad,null,2),{flag:'wx'});await set(etapa('geometria','no_findings',`Contorno CAD cerrado: ${cad.anchoMm} × ${cad.altoMm} mm. Espesor ${cad.espesorMm===null?'no declarado':`${cad.espesorMm} mm`}. Son medidas, no una prueba de encaje.`,{evidencia:`ensayos-pcb/${s.id}/geometria.json`,notChecked:['Altura de piezas, conectores, cables y tolerancias no se infieren del contorno.']}));}catch(e){await set(etapa('geometria','tool_error',(e as Error).message));}
    const ficha=await fichaGuardada(f);
    if(ficha){await empezar('encaje');try{const m=await repetirEncaje(ficha);await writeFile(path.join(dir,'encaje.json'),JSON.stringify({fichaOrigenId:ficha.id,...m},null,2),{flag:'wx'});await set(etapa('encaje',m.estado==='fuera_limites'?'findings':m.estado==='no_medido'?'not_executed':'no_findings',m.estado==='no_medido'?`Faltan datos: ${m.faltantes.join('; ')}`:`${m.estado}: se repitió la ficha guardada con sus fuentes y tolerancias.`,{evidencia:`ensayos-pcb/${s.id}/encaje.json`,findings:m.estado==='no_medido'?null:m.comprobaciones.filter(c=>c.estado==='fuera_limites').length,notChecked:[...m.notChecked,...m.faltantes]}));}catch(e){await set(etapa('encaje','tool_error',(e as Error).message));}}
    await verificarOriginales(f);s.originalesIntactos=true;
    s.estado=s.etapas.some(e=>e.estado==='tool_error')?'tool_error':'completed';s.error=s.estado==='tool_error'?'Una o más herramientas no completaron su ensayo. Consulta cada etapa.':null;
  }catch(e){s.estado='tool_error';s.error=(e as Error).message;s.etapas=s.etapas.map(x=>x.estado==='running'||x.estado==='queued'?{...x,estado:'tool_error',detalle:s.error!}:x);if(f)try{await verificarOriginales(f);s.originalesIntactos=true;}catch{s.originalesIntactos=false;}}
  finally{s.terminada=now();s.notChecked=[...new Set([...s.notChecked,...s.etapas.filter(e=>e.estado==='not_executed'||e.estado==='tool_error').map(e=>`${e.titulo}: ${e.detalle}`)])];await guardar(s);await liberar(id,t.slot);enProceso.delete(id);}
  return s;
}
