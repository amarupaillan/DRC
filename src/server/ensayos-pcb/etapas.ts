import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { inspeccionarCad } from '@/huecos/agente/diseno/producto/inspeccion';
import { ejecutarFijo } from '@/huecos/agente/diseno/producto/proceso';
import { kicadEnv, locateKicadCli } from '@/server/kicad/locate';
import { consultarEncaje, ejecutarEncaje } from '@/server/encaje-aprendizaje/servicio';
import { EntradaEncaje, type CadMedido, type MedicionEncaje } from '@/server/encaje-aprendizaje/tipos';
import { stateDir } from '@/server/state';
import { ENSAYOS_PCB, type EtapaEnsayo, type EnsayoId } from './tipos';
import { leerSeguro, sha, type FuenteEnsayo } from './fuente';

export const LIMITES_SUITE=[
  'Los resultados corresponden a esta revisión y sus archivos; ausencia de hallazgos no significa aprobación.',
  'No se comprobó funcionamiento físico, potencia bajo carga, SI, RF, temperatura, firmware ni certificación.',
  'SPICE y Monte Carlo requieren modelos, escenarios, distribuciones y criterios declarados para esta topología. No se sustituyen por DRC.',
  'Los ensayos locales continúan mientras el servidor esté en marcha; una interrupción se conserva como error y no se reintenta automáticamente.',
];
export function etapa(id:EnsayoId,estado:EtapaEnsayo['estado'],detalle:string,extra:Partial<EtapaEnsayo>={}):EtapaEnsayo{return {id,titulo:ENSAYOS_PCB.find(x=>x[0]===id)![1],estado,detalle,runId:null,evidencia:null,findings:null,notChecked:[],...extra};}
export const tieneEsquema=(f:FuenteEnsayo)=>Boolean(f.proyectoCompleto&&f.archivos.some(a=>a.nombre==='board.kicad_sch'));
export function etapasIniciales(f:FuenteEnsayo):EtapaEnsayo[]{
  const esquema=tieneEsquema(f),estatica=f.producto?.construccion.tipo==='producto'&&esquema;
  return ENSAYOS_PCB.map(([id])=>{
    if(['erc','paridad','netlist'].includes(id)&&!esquema)return etapa(id,'not_executed','No hay esquema raíz y sus bibliotecas en el proyecto transportado. Importa o crea un proyecto completo para este ensayo.',{notChecked:['Conexiones y reglas del esquema sin comprobar.']});
    if(id==='estatica'&&!estatica)return etapa(id,'not_executed','No hay un protocolo de pinout y topología documentado para esta revisión. La inspección de GPS/TMP36 no se atribuye a otra placa.',{notChecked:['Presupuesto eléctrico, polaridad y correspondencia con piezas físicas pendientes.']});
    if(id==='encaje')return etapa(id,'not_executed','Requiere una ficha de envolvente, tolerancias y alturas guardada para este mismo hash. Se buscará antes de ejecutar.',{notChecked:['El contorno CAD no demuestra que la placa montada quepa en la carcasa.']});
    if(id==='spice')return etapa(id,'not_executed','Esta revisión no tiene un modelo SPICE y un escenario verificado conectados al ensayo. No se simula una fixture ajena.',{notChecked:['Respuesta eléctrica bajo condiciones de uso sin simular.']});
    if(id==='montecarlo')return etapa(id,'not_executed','Faltan distribuciones con fuente, semilla, criterios y un modelo aplicable a este CAD.',{notChecked:['Tolerancias, estrés y probabilidad de fallo sin estimar.']});
    if(id==='laboratorio')return etapa(id,'not_executed','Pendiente de banco: protocolo, placa física, instrumentos, condiciones y mediciones.',{notChecked:['No se realizó ningún ensayo físico ni evaluación normativa.']});
    return etapa(id,'queued',id==='drc'&&esquema?'DRC y paridad se ejecutan juntos sobre una copia del proyecto completo.':'Preparado para ejecutar sobre una copia de esta revisión.');
  });
}

/** Exportación independiente: el nombre del usuario y el CAD nunca llegan al shell. */
export async function exportarNetlist(dir:string,boardHash:string){
  const cwd=path.join(dir,'cad'),bin=await locateKicadCli();
  const argv=['sch','export','netlist','--format','kicadsexpr','--output','conexiones.net','board.kicad_sch'];
  if(!bin){await writeFile(path.join(dir,'netlist-motor.json'),JSON.stringify({motor:'kicad-cli',version:null,argv,boardHash,exitCode:null,timedOut:false,durationMs:null,reporte:null,error:'No se encontró KiCad.'},null,2),{flag:'wx'});throw Error('No se encontró KiCad para exportar la netlist.');}
  const config=path.join(dir,'perfil-netlist');await mkdir(config);
  for(const table of ['fp-lib-table','sym-lib-table'])await writeFile(path.join(config,table),`(${table==='fp-lib-table'?'fp':'sym'}_lib_table (version 7))`,{flag:'wx'});
  const env={...kicadEnv(),KICAD_CONFIG_HOME:config,KICAD_CACHE_HOME:path.join(dir,'cache-netlist')};
  const version=await ejecutarFijo(bin,['version'],{cwd,env,timeoutMs:10000,maxOutputBytes:4096});
  const proceso=version.exitCode===0&&/^10\./.test(version.stdout.trim())?await ejecutarFijo(bin,argv,{cwd,env,timeoutMs:30000,maxOutputBytes:2*1024*1024}):null;
  const stdout=proceso?.stdout??version.stdout,stderr=proceso?.stderr??version.stderr;
  await writeFile(path.join(dir,'netlist.stdout'),stdout,{flag:'wx'});await writeFile(path.join(dir,'netlist.stderr'),stderr,{flag:'wx'});
  const raw=proceso?.exitCode===0&&!proceso.timedOut&&!proceso.outputTruncated?await readFile(path.join(cwd,'conexiones.net')).catch(()=>null):null;
  await writeFile(path.join(dir,'netlist-motor.json'),JSON.stringify({motor:'kicad-cli',version:version.stdout.trim(),argv,boardHash,esquema:{nombre:'cad/board.kicad_sch',sha256:sha(await readFile(path.join(cwd,'board.kicad_sch')))},exitCode:proceso?.exitCode??version.exitCode,timedOut:proceso?.timedOut??version.timedOut,durationMs:proceso?.durationMs??version.durationMs,stdoutSha256:sha(stdout),stderrSha256:sha(stderr),reporte:raw?{nombre:'cad/conexiones.net',sha256:sha(raw),bytes:raw.length}:null},null,2),{flag:'wx'});
  if(!raw||raw.length>25*1024*1024||!raw.toString().trimStart().startsWith('(export'))throw Error('KiCad no produjo una netlist válida; consulta el registro netlist-motor.json.');
  return {netlist:raw.toString(),version:version.stdout.trim()};
}
export async function inspeccionarFuente(f:FuenteEnsayo,dir:string,netlist:string,version:string){
  if(f.producto?.construccion.tipo!=='producto')throw Error('No hay un protocolo estático documentado para esta composición.');
  const pcb=await readFile(path.join(dir,'cad/board.kicad_pcb'),'utf8'),sch=await readFile(path.join(dir,'cad/board.kicad_sch'),'utf8');
  const informe=inspeccionarCad(pcb,sch,netlist,version);
  await writeFile(path.join(dir,'inspeccion.json'),JSON.stringify(informe,null,2),{flag:'wx'});
  return informe;
}
export async function fichaGuardada(f:FuenteEnsayo):Promise<MedicionEncaje|null>{
  const dir=path.join(stateDir(),'encaje-aprendizaje','mediciones');
  const nombres=(await readdir(dir).catch(()=>[])).filter(n=>z.string().uuid().safeParse(n.slice(0,-5)).success&&n.endsWith('.json'));
  const candidatas:MedicionEncaje[]=[];
  for(const n of nombres){try{
    const m=JSON.parse((await leerSeguro(path.join(dir,n))).toString()) as MedicionEncaje;
    const e=EntradaEncaje.parse(m.entrada);
    if(m.boardHash===f.boardHash&&e.boardHash===f.boardHash&&(e.runId===f.seleccion.runId&&Boolean(e.runId)||e.productoId===f.producto?.id&&Boolean(e.productoId)))candidatas.push({...m,entrada:e});
  }catch{/* Un registro inválido no es una ficha aplicable. */}}
  return candidatas.sort((a,b)=>b.creada.localeCompare(a.creada))[0]??null;
}
export async function medirGeometria(f:FuenteEnsayo):Promise<CadMedido>{
  const seleccion=f.producto?{productoId:f.producto.id,boardHash:f.boardHash}:f.seleccion;
  return (await consultarEncaje(seleccion)).cad;
}
export async function repetirEncaje(m:MedicionEncaje){return (await ejecutarEncaje(m.entrada)).medicion!;}
