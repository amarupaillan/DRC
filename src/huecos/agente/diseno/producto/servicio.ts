import { AutorizacionCiclo,validarAlcanceCiclo } from '@/huecos/contexto/ciclo-producto';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir, cp, open, unlink, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { z } from 'zod';
import { stateDir } from '@/server/state';
import { kicadEnv, locateKicadCli } from '@/server/kicad/locate';
import { congelarReglas } from '@/server/runs/ejecutar';
import { parseBoard } from '../../../../../prototipo-vite/src/lib/kicad';
import { ejecutarFijo } from './proceso';
import { PcbQaRun } from '@/contracts/pcbqa';
import { ConstruccionDiseno, RevisionProducto, FASES_PRODUCTO, LIMITES_PRODUCTO, limitesConstruccion, type FaseProductoId } from '@/huecos/contexto/construccion';
import { graficaProducto } from '@/huecos/panel/geometria-producto';
import { inspeccionarCad } from './inspeccion';
import { InspeccionProductoSchema } from '@/huecos/contexto/inspeccion-producto';
import { PropuestaReparacion,EstadoReparacion,prepararPaqueteReparacion,medirSeparacionC1,objetivoReparacionMedido,puedeIncorporarReparacion,type OperacionReparacion } from '@/huecos/contexto/reparaciones-producto';
import { comparar } from '@/server/runs/comparar';
import { correrMotorProducto } from './motor';
import { restaurarVersionHuella } from './bibliotecas';
import { cierreProducto } from '@/huecos/contexto/cierre-producto';

const root=()=>path.join(stateDir(),'productos');
const dir=(id:string)=>path.join(root(),z.string().uuid().parse(id));
const sha=(v:Buffer|string)=>createHash('sha256').update(v).digest('hex');
const reparacionesRoot=()=>path.join(stateDir(),'reparaciones-producto');
const reparacionDir=(id:string)=>path.join(reparacionesRoot(),z.string().uuid().parse(id));
const readJson=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const read=(id:string)=>readJson(path.join(dir(id),'revision.json')).then(RevisionProducto.parse);
async function guardar(r:RevisionProducto){await writeFile(path.join(dir(r.id),'revision.tmp'),JSON.stringify(r,null,2));await rename(path.join(dir(r.id),'revision.tmp'),path.join(dir(r.id),'revision.json'));}
function fase(r:RevisionProducto,id:FaseProductoId,estado:RevisionProducto['fases'][FaseProductoId]['estado'],detalle:string,evidencia:string|null=null,notChecked:string[]=[]){
  const fecha=new Date().toISOString();r.fases[id]={estado,detalle,evidencia,notChecked,fecha};r.actividad.push({fecha,origen:id==='construccion'?'constructor local':id==='ruteo'?'Freerouting + KiCad':'KiCad',texto:detalle,estado});
}
async function archivos(base:string,prefix=''):Promise<{nombre:string;sha256:string;bytes:number}[]>{
  const out=[];for(const e of await readdir(path.join(base,prefix),{withFileTypes:true})){if(e.isSymbolicLink())throw Error('No se admiten enlaces en artefactos.');const name=path.posix.join(prefix,e.name);
    if(e.isDirectory())out.push(...await archivos(base,name));else{const b=await readFile(path.join(base,name));out.push({nombre:name,sha256:sha(b),bytes:b.length});}}
  return out;
}
async function inventario(r:RevisionProducto){
  const bytes=await readFile(path.join(dir(r.id),'cad/board.kicad_pcb'));r.boardHash=sha(bytes);
  const pro=await readFile(path.join(dir(r.id),'cad/board.kicad_pro'));
  const dru=await readFile(path.join(dir(r.id),'cad/board.kicad_dru')).catch(()=>null);
  r.rulesHash=congelarReglas(bytes.toString('utf8'),pro,dru).rulesHash;
  r.archivos=await archivos(path.join(dir(r.id),'cad'));
  await writeFile(path.join(dir(r.id),'manifiesto.json'),JSON.stringify({boardHash:r.boardHash,rulesHash:r.rulesHash,archivos:r.archivos},null,2));
}
async function intacta(r:RevisionProducto){if(!r.boardHash||sha(await readFile(path.join(dir(r.id),'cad/board.kicad_pcb')))!==r.boardHash)throw Error('La revisión fue modificada fuera del sistema.');
  for(const a of r.archivos)if(sha(await readFile(path.join(dir(r.id),'cad',a.nombre)))!==a.sha256)throw Error('Un archivo del proyecto cambió. Crea una revisión nueva.');}
async function ejecutar(r:RevisionProducto,nombre:string,bin:string,args:string[],stdin?:string){
  const env=kicadEnv();const node=process.env.PCBQA_NODE||process.execPath;
  env.PATH=[path.dirname(node),'/usr/bin','/bin','/usr/sbin','/sbin','/usr/local/bin','/opt/homebrew/bin'].join(path.delimiter);
  const result=await ejecutarFijo(bin,args,{cwd:dir(r.id),timeoutMs:nombre==='freerouting'?120000:60000,maxOutputBytes:2*1024*1024,env:env as Record<string,string>,stdin});
  await writeFile(path.join(dir(r.id),`${nombre}.stdout`),result.stdout);await writeFile(path.join(dir(r.id),`${nombre}.stderr`),result.stderr);
  await writeFile(path.join(dir(r.id),`proceso-${nombre}.json`),JSON.stringify({...result,stdout:undefined,stderr:undefined,bin,args,stdoutSha256:sha(result.stdout),stderrSha256:sha(result.stderr)},null,2));
  if(result.timedOut||result.outputTruncated||result.spawnFailed)throw Error(`${nombre}: ${result.timedOut?'tiempo agotado':result.outputTruncated?'salida excesiva':result.spawnError}`);
  return result;
}
export async function crearProducto(sesionId:string,planHash:string,requisitosHash:string,ficha:ConstruccionDiseno,isSampleData=false){
  await mkdir(root(),{recursive:true});const id=randomUUID();await mkdir(dir(id));
  const r:RevisionProducto={id,sesionId,planHash,requisitosHash,creada:new Date().toISOString(),boardHash:null,rulesHash:null,isSampleData,construccion:ConstruccionDiseno.parse(ficha),archivos:[],actividad:[],error:null,
    fases:Object.fromEntries(FASES_PRODUCTO.map(id=>[id,{estado:'not_executed',detalle:id==='electrica'?'Pendiente: no hay modelo SPICE de este producto.':id==='esfuerzo'?'Pendiente: requiere modelos y condiciones de uso. Markov no sustituye una prueba eléctrica.':'No ejecutada.',evidencia:null,notChecked:limitesConstruccion(ficha),fecha:null}])) as RevisionProducto['fases']};
  await writeFile(path.join(dir(id),'ficha.json'),JSON.stringify(ficha,null,2));await guardar(r);
  try{
    const out=await ejecutar(r,'construir',process.env.PCBQA_NODE||process.execPath,[path.join(process.cwd(),'src/huecos/agente/diseno/producto/herramienta.mjs')],JSON.stringify(ficha));
    if(out.exitCode!==0)throw Error('El constructor no pudo generar el proyecto. Consulta construir.stderr.');
    const python=process.env.PCBQA_KICAD_PYTHON||'/Applications/KiCad/KiCad.app/Contents/Frameworks/Python.framework/Versions/Current/bin/python3';
    const canon=await ejecutar(r,'normalizar-kicad',python,[path.join(process.cwd(),'src/huecos/agente/diseno/producto/kicad_puente.py'),'normalizar']);
    if(canon.exitCode!==0)throw Error('KiCad no pudo abrir el CAD generado. Consulta normalizar-kicad.stderr.');
    if(ficha.tipo==='referencia'&&ficha.camara){const camara=await ejecutar(r,'comprobar-camara',process.env.PCBQA_NODE||process.execPath,[path.join(process.cwd(),'src/huecos/agente/diseno/producto/camara.mjs')]);if(camara.exitCode!==0)throw Error('El CAD de cámara normalizado no conserva el pinout o el cobre de referencia.');}
    await inventario(r);parseBoard(await readFile(path.join(dir(id),'cad/board.kicad_pcb'),'utf8'),'PCB generada');
    fase(r,'construccion','completed',isSampleData?'Prototipo de desarrollo generado con datos de ejemplo. No registra aprobación de producto.':'Proyecto KiCad generado desde el plan aprobado. Ruteo y pruebas pendientes.','construccion.json',limitesConstruccion(r.construccion));
  }catch(e){r.error=(e as Error).message;fase(r,'construccion','tool_error',r.error,'proceso-construir.json',limitesConstruccion(r.construccion));}
  await guardar(r);return r;
}
export async function detalleProducto(id:string){
  const r=await read(id);if(r.boardHash)await intacta(r);
  const run=PcbQaRun.safeParse(await readJson(path.join(dir(id),'drc-run.json')).catch(()=>null));
  const pcb=r.boardHash?await readFile(path.join(dir(id),'cad/board.kicad_pcb'),'utf8'):null;
  const board=pcb?parseBoard(pcb,r.construccion.tipo==='producto'?r.construccion.receta:r.construccion.fuente):null;
  const grafica=pcb&&board?graficaProducto(pcb,board):null;
  const reparacion=await detalleReparacion(id);
  const ercRun=PcbQaRun.safeParse(await readJson(path.join(dir(id),'erc-run.json')).catch(()=>null));
  const inspeccion=InspeccionProductoSchema.safeParse(await readJson(path.join(dir(id),'inspeccion-v2.json')).catch(()=>null));
  return {revision:r,board,grafica,...reparacion,ciclo:await readJson(path.join(dir(id),'ciclo-producto.json')).catch(()=>null),cierre:cierreProducto(r,run.success?run.data:null,ercRun.success?ercRun.data:null,inspeccion.success?inspeccion.data:null),ercRun:ercRun.success?ercRun.data:null,recomprobacion:await readJson(path.join(dir(id),'recomprobacion.json')).catch(()=>null),inspeccion:inspeccion.success?inspeccion.data:null,run:run.success?run.data:null,
    bom:await readJson(path.join(dir(id),'cad/bom.json')).catch(()=>[]),erc:await readJson(path.join(dir(id),'erc.json')).catch(()=>null)};
}

/** Exportación de netlist de KiCad y revisión documentada; no declara aptitud funcional. */
export async function inspeccionarProducto(id:string){
  const r=await read(id);await intacta(r);
  if(r.construccion.tipo!=='producto')throw Error('Esta inspección requiere el esquema del constructor de producto.');
  const lockPath=path.join(dir(id),'.lock'),lock=await open(lockPath,'wx').catch(()=>{throw Error('La revisión tiene otra operación en curso.');});
  try{
    const existente=await readJson(path.join(dir(id),'inspeccion-v2.json')).catch(()=>null);
    if(existente){if(existente.boardHash!==r.boardHash)throw Error('La inspección no pertenece a este hash de placa.');return r;}
    const cli=await locateKicadCli();if(!cli)throw Error('KiCad no está disponible.');
    await cp(path.join(dir(id),'cad'),path.join(dir(id),'inspeccion-copia-v2'),{recursive:true,errorOnExist:true,force:false});
    const version=await ejecutar(r,'inspeccion-v2-version',cli,['version']);if(version.exitCode!==0||!version.stdout.startsWith('10.'))throw Error('La inspección requiere KiCad 10.');
    const out=await ejecutar(r,'inspeccion-v2-netlist',cli,['sch','export','netlist','--format','kicadsexpr','--output','inspeccion-v2.net','inspeccion-copia-v2/board.kicad_sch']);
    if(out.exitCode!==0)throw Error('KiCad no pudo exportar la netlist para inspección.');
    const [pcb,sch,netlist]=await Promise.all(['cad/board.kicad_pcb','cad/board.kicad_sch','inspeccion-v2.net'].map(file=>readFile(path.join(dir(id),file),'utf8')));
    const informe=InspeccionProductoSchema.parse(inspeccionarCad(pcb,sch,netlist,version.stdout.trim()));
    await writeFile(path.join(dir(id),'inspeccion-v2.json'),JSON.stringify(informe,null,2),{flag:'wx'});
    r.actividad.push({fecha:informe.creada,origen:'Inspección de CAD y netlist',estado:'observado',texto:`${informe.observaciones.filter(o=>o.estado==='revisar').length} observaciones para revisar; ${informe.observaciones.filter(o=>o.estado==='pendiente').length} aspectos pendientes. No equivale a validación física.`});
    await intacta(r);await guardar(r);return r;
  }finally{await lock.close();await unlink(lockPath);}
}
export async function ejecutarProducto(id:string,accion:'ruteo'|'drc'|'erc'|'paridad'|'electrica'){return ejecutarProductoInterno(id,accion);}

/** Repite la verificación después de corregir la serialización, sin alterar un byte de PCB/esquema/reglas. */
export async function recomprobarProducto(id:string,progreso:(etapa:string)=>Promise<void>=async()=>{}){
  const base=await read(id);await intacta(base);if(base.construccion.tipo!=='producto')throw Error('La recuperación de bibliotecas solo admite recetas de producto.');
  const lockPath=path.join(dir(id),'.lock'),lock=await open(lockPath,'wx').catch(()=>{throw Error('La revisión tiene otra operación en curso.');});
  let r:RevisionProducto;
  try{
    const nuevo=randomUUID();await mkdir(dir(nuevo));await cp(path.join(dir(id),'cad'),path.join(dir(nuevo),'cad'),{recursive:true});
    r={...structuredClone(base),id:nuevo,creada:new Date().toISOString(),error:null};
    const pcb=await readFile(path.join(dir(nuevo),'cad/board.kicad_pcb'),'utf8'),version=pcb.match(/\(version (\d+)\)/)?.[1];if(!version)throw Error('Falta la versión del PCB.');
    const cambios:{nombre:string;antes:string;despues:string;cambio:string}[]=[];
    for(const file of base.archivos.filter(f=>/^DRC\.pretty\/[A-Za-z0-9_]+\.kicad_mod$/.test(f.nombre))){const target=path.join(dir(nuevo),'cad',file.nombre),antes=await readFile(target,'utf8'),despues=restaurarVersionHuella(antes,version);if(antes!==despues){await writeFile(target,despues);cambios.push({nombre:file.nombre,antes:file.sha256,despues:sha(despues),cambio:`Cabecera de formato ${version}; cuerpo conservado.`});}}
    await inventario(r);
    const reglasOrigen=congelarReglas(pcb,await readFile(path.join(dir(id),'cad/board.kicad_pro')),await readFile(path.join(dir(id),'cad/board.kicad_dru')).catch(()=>null));
    if(r.boardHash!==base.boardHash||r.rulesHash!==reglasOrigen.rulesHash)throw Error('La recuperación alteró la PCB o las reglas.');
    for(const f of base.archivos.filter(f=>!cambios.some(c=>c.nombre===f.nombre)))if(r.archivos.find(n=>n.nombre===f.nombre)?.sha256!==f.sha256)throw Error('La recuperación alteró un archivo ajeno a las cabeceras.');
    for(const ensayo of ['drc','erc','paridad','electrica'] as const)r.fases[ensayo]={estado:'not_executed',detalle:'Pendiente de nueva comprobación con el proyecto completo.',evidencia:null,notChecked:limitesConstruccion(r.construccion),fecha:null};
    await writeFile(path.join(dir(nuevo),'origen.json'),JSON.stringify({padre:id,accion:'recuperar_bibliotecas_y_recomprobar',boardHash:base.boardHash,rulesHashHistorico:base.rulesHash,rulesHashActual:r.rulesHash,recetaDeHashCambio:base.rulesHash!==r.rulesHash,cambios},null,2));
    r.actividad.push({fecha:new Date().toISOString(),origen:'Corrección de serialización',estado:'observado',texto:`${cambios.length} cabeceras de biblioteca recuperadas en una revisión hija. PCB, esquema y reglas conservados por hash.`});await guardar(r);await intacta(base);
  }finally{await lock.close();await unlink(lockPath);}
  for(const ensayo of ['drc','erc','paridad','electrica'] as const){await progreso(ensayo);r=await ejecutarProducto(r.id,ensayo);if(r.fases[ensayo].estado==='tool_error')break;}
  if(!r.error){await progreso('inspeccion');await inspeccionarProducto(r.id);r=await read(r.id);}
  const [a,b]=await Promise.all([id,r.id].map(id=>readJson(path.join(dir(id),'drc-run.json')).then(PcbQaRun.parse).catch(()=>null)));
  const ercAntes=await readJson(path.join(dir(id),'erc.json')).catch(()=>null),ercDespues=await readJson(path.join(dir(r.id),'erc.json')).catch(()=>null);
  const cantidadErc=(v:unknown)=>{const p=z.object({sheets:z.array(z.object({violations:z.array(z.unknown())}))}).safeParse(v);return p.success?p.data.sheets.reduce((n,s)=>n+s.violations.length,0):null;};
  const comparacion=a&&b?comparar(a,b):null;if(comparacion){comparacion.isSampleData=r.isSampleData;for(const i of comparacion.items)if(i.status==='resolved'&&a!.findings.find(f=>f.findingId===i.baseFindingId)?.excluded)i.status='excluded';}
  await intacta(base);
  await writeFile(path.join(dir(r.id),'recomprobacion.json'),JSON.stringify({revisionOrigen:id,revisionCandidata:r.id,boardHash:r.boardHash,rulesHash:r.rulesHash,rulesHashHistorico:base.rulesHash,recetaDeHashCambio:base.rulesHash!==r.rulesHash,originalIntacto:true,pcbEsquemaReglasConservados:true,comparacionDrc:comparacion,erc:{antes:cantidadErc(ercAntes),despues:cantidadErc(ercDespues)},isSampleData:r.isSampleData},null,2));
  return r;
}

async function ejecutarProductoInterno(id:string,accion:'ruteo'|'drc'|'erc'|'paridad'|'electrica',reparacion?:{id:string;operacion:OperacionReparacion}){
  const original=await read(id);await intacta(original);const lock=await open(path.join(dir(id),'.lock'),'wx').catch(()=>{throw Error('Esta revisión tiene una operación en curso.');});
  try{
    let r=original;
    if(accion==='ruteo'){
      // El ruteo cambia CAD: siempre crea una hija, incluso si el motor falla.
      const nuevo=randomUUID();await mkdir(dir(nuevo));await cp(path.join(dir(id),'cad'),path.join(dir(nuevo),'cad'),{recursive:true});
      r={...structuredClone(original),id:nuevo,creada:new Date().toISOString(),actividad:[...original.actividad],error:null};
      for(const f of ['ruteo','drc','erc','paridad','electrica'] as const)r.fases[f]={estado:'not_executed',detalle:'Pendiente en esta revisión.',evidencia:null,notChecked:limitesConstruccion(r.construccion),fecha:null};
      await writeFile(path.join(dir(nuevo),'origen.json'),JSON.stringify({padre:id,boardHash:original.boardHash,rulesHash:original.rulesHash,accion:reparacion?'reparacion':accion,...(reparacion?{propuestaId:reparacion.id,operacion:reparacion.operacion}:{} )}));await guardar(r);
    }else if(r.fases[accion].fecha)throw Error('La fase ya tiene un resultado. Conserva su evidencia o crea otra revisión.');
    r.error=null;
    if(r.construccion.tipo==='referencia'&&(accion==='electrica'||!r.construccion.camara&&['erc','paridad'].includes(accion))){
      fase(r,accion,'not_executed',accion==='electrica'?'Faltan los presupuestos y modelos eléctricos de esta composición.':'El compositor Raspberry no entrega esquema; esta comprobación no se ejecutó.',null,limitesConstruccion(r.construccion));
      await guardar(r);return r;
    }
    try{
      if(accion==='ruteo'){
        if(r.construccion.tipo==='referencia'&&!r.construccion.camara)throw Error('El ruteo automático de interfaces rápidas requiere conservar pares y largos. Esta ruta queda pendiente de un adaptador específico.');
        const jar=path.join(os.homedir(),'.cache/drc-freerouting/freerouting-2.6.0.jar');
        if(sha(await readFile(jar))!=='a2929fe37767a71d119f52ac99a1615a9aa2b0538742fa514ddafd72a7785729')throw Error('Falta Freerouting 2.6.0 con hash fijado.');
        const python=process.env.PCBQA_KICAD_PYTHON||'/Applications/KiCad/KiCad.app/Contents/Frameworks/Python.framework/Versions/Current/bin/python3';
        const bridge=path.join(process.cwd(),'src/huecos/agente/diseno/producto/kicad_puente.py');
        if(reparacion?.operacion.tipo==='mover_c1_gnss'){
          await writeFile(path.join(dir(r.id),'operacion-reparacion.json'),JSON.stringify({boardHash:original.boardHash,operacion:reparacion.operacion}),{flag:'wx'});
          const cambio=await ejecutar(r,'reparar-c1',python,[bridge,'reparar-c1']);if(cambio.exitCode!==0)throw Error('El operador no pudo aplicar el movimiento aprobado de C1.');
        }
        const ex=await ejecutar(r,'exportar-dsn',python,[bridge,'exportar']);if(ex.exitCode!==0)throw Error('No se pudo exportar DSN.');
        const java=process.env.PCBQA_JAVA||'/usr/bin/java';const version=await ejecutar(r,'java-version',java,['-version']);if(!/version "25\./.test(version.stderr+version.stdout))throw Error('El ruteo requiere Java 25.');
        const fr=await ejecutar(r,'freerouting',java,['-Djava.awt.headless=true','-jar',jar,'-de','board.dsn','-do','board.ses','--gui.enabled=false','--usage_and_diagnostic_data.disable_analytics=true','--api_server.enabled=false','--router.max_threads=1','--router.autorouter.max_passes=10']);
        if(fr.exitCode!==0)throw Error('Freerouting no completó el ruteo. Consulta su registro.');
        if(r.construccion.tipo==='referencia'&&r.construccion.camara)await writeFile(path.join(dir(r.id),'ficha.json'),JSON.stringify(r.construccion),{flag:'wx'});
        const im=await ejecutar(r,'importar-ses',python,[bridge,r.construccion.tipo==='referencia'&&r.construccion.camara?'importar-camara':'importar']);if(im.exitCode!==0)throw Error('No se pudo importar SES.');
        if(r.construccion.tipo==='referencia'&&r.construccion.camara){const camara=await ejecutar(r,'comprobar-camara',process.env.PCBQA_NODE||process.execPath,[path.join(process.cwd(),'src/huecos/agente/diseno/producto/camara.mjs')]);if(camara.exitCode!==0)throw Error('La hija ruteada cambió el cobre protegido CSI. Se conserva como ensayo fallido, no como mejora.');}
        await inventario(r);if(r.rulesHash!==original.rulesHash)throw Error('El ruteo cambió las reglas; la hija requiere revisión y no cuenta como mejora.');
        fase(r,'ruteo','completed','SES importada y zonas rellenadas en una revisión hija. Falta DRC; no implica que todas las conexiones estén resueltas.','proceso-freerouting.json',limitesConstruccion(r.construccion));
      }else if(accion==='drc'||accion==='erc'||accion==='paridad'){
        const out=await correrMotorProducto(path.join(dir(id),'cad'),r,accion),run=out.run;
        await writeFile(path.join(dir(id),`${accion}-run.json`),JSON.stringify(run,null,2));
        if(run.reports.some(p=>p.file.name===out.reportName))await cp(path.join(out.dir,out.reportName),path.join(dir(id),`${accion}.json`));
        if(run.result==='not_executed'){r.error=run.notExecutedReason??'Comprobación no ejecutada.';fase(r,accion,'not_executed',r.error,`${accion}-run.json`,run.coverage.notChecked);}
        else if(run.result==='tool_error'){r.error=run.toolError?.message??'El motor no completó la comprobación.';fase(r,accion,'tool_error',r.error,`${accion}-run.json`,run.coverage.notChecked);}
        else{
          const cantidad=accion==='paridad'?run.findings.filter(f=>f.section==='schematic_parity').length:run.findings.length;
          fase(r,accion,cantidad?'findings':'completed',cantidad?`${cantidad} entradas en ${accion.toUpperCase()}.`:accion==='paridad'?'El motor terminó sin diferencias de paridad. Los demás hallazgos se conservan en el reporte.':`El motor terminó sin entradas en ${accion.toUpperCase()}.`,`${accion}-run.json`,run.coverage.notChecked);
        }
      }else if(accion==='electrica'){
        if(r.construccion.tipo!=='producto')throw Error('La portadora Raspberry requiere sus presupuestos eléctricos específicos.');
        const pcb=parseBoard(await readFile(path.join(dir(id),'cad/board.kicad_pcb'),'utf8'),'board.kicad_pcb');
        const net=(ref:string,pin:string)=>{const pads=pcb.pads.filter(p=>p.ref===ref&&p.num===pin);return pads.length===1?pads[0].net.replace(/^\//,''):null;};
        const gps=r.construccion.receta==='gps-usb';
        const reglas=[{id:'rail-range',valor:3.3,min:2.7,max:gps?3.6:5.5,unidad:'V',fuente:gps?'gps-sam-m8q':'tmp36',cumple:3.3>=2.7&&3.3<=(gps?3.6:5.5)},
          {id:'rail-topology',fuente:'xiao-esp32c3',cumple:net('U1','12')==='3V3'&&net('U1','13')==='GND'},
          ...(gps?[{id:'uart-cross',fuente:'gps-sam-m8q + xiao-esp32c3',cumple:net('U1','8')==='GNSS_TX'&&net('U2','13')==='GNSS_TX'&&net('U1','7')==='HOST_TX'&&net('U2','14')==='HOST_TX'},
            {id:'gnss-supply',fuente:'gps-layout',cumple:['2','3','17'].every(p=>net('U2',p)==='3V3')},
            {id:'gnss-ground',fuente:'gps-layout tabla 1',cumple:['1','4','5','6','10','11','15','16','20'].every(p=>net('U2',p)==='GND')}]:[{id:'adc-topology',fuente:'tmp36 + xiao-esp32c3',cumple:net('U2','2')==='TEMP_ADC'&&net('U1','1')==='TEMP_ADC'&&net('U2','1')==='3V3'&&net('U2','3')==='GND'}])];
        const notChecked=[...LIMITES_PRODUCTO,'Comprobación estática de rangos y topología; no ejecuta SPICE, no mide el riel y no verifica estabilidad, ruido ni corriente de arranque.'];
        await writeFile(path.join(dir(id),'electrica.json'),JSON.stringify({motor:'pcbqa-static-product-v2',boardHash:r.boardHash,origen:'Pads del PCB; no se lee bom.json. La tensión es una hipótesis nominal del plan, no una medida.',reglas,notChecked,fuentes:'catálogo documentado incluido en el plan aprobado'},null,2));
        fase(r,'electrica',reglas.every(r=>r.cumple)?'completed':'findings','Comprobación estática de rangos nominales y conexiones; no es una prueba eléctrica bajo carga.','electrica.json',notChecked);
      }
    }catch(e){r.error=(e as Error).message;fase(r,accion,'tool_error',r.error,null,limitesConstruccion(r.construccion));}
    // Un fallo de importación puede haber dejado una hija parcial: conservarla con su hash, nunca alterar la base.
    if(accion==='ruteo')await inventario(r);
    await intacta(original);await guardar(r);return r;
  }finally{await lock.close();await unlink(path.join(dir(id),'.lock'));}
}

async function operadorHash(){return sha(Buffer.concat(await Promise.all(['src/huecos/agente/diseno/producto/kicad_puente.py','src/huecos/agente/diseno/producto/servicio.ts','src/huecos/agente/diseno/producto/motor.ts','src/huecos/agente/diseno/producto/bibliotecas.ts','src/huecos/agente/diseno/producto/inspeccion.ts','src/huecos/panel/geometria-producto.ts','src/huecos/contexto/reparaciones-producto.ts','src/huecos/contexto/ciclo-producto.ts'].map(file=>readFile(path.join(process.cwd(),file))))));}
function huellaPropuesta(raw:unknown){const normal=PropuestaReparacion.parse({...raw as object,hash:'0'.repeat(64)});return sha(JSON.stringify({...normal,hash:undefined}));}
async function detalleReparacion(id:string){
  const index=await readJson(path.join(dir(id),'reparacion-propuesta.json')).catch(()=>null);
  const proposalId=z.string().uuid().safeParse(index?.id);
  const propuesta=proposalId.success?PropuestaReparacion.parse(await readJson(path.join(reparacionDir(proposalId.data),'propuesta.json'))):null;
  const resultado=EstadoReparacion.safeParse(propuesta?await readJson(path.join(reparacionDir(propuesta.id),'resultado.json')).catch(()=>null):await readJson(path.join(dir(id),'reparacion-resultado.json')).catch(()=>null));
  return {propuestaReparacion:propuesta,resultadoReparacion:resultado.success?resultado.data:null};
}

export async function proponerReparacionProducto(id:string){
  const r=await read(id);await intacta(r);
  if(r.construccion.tipo!=='producto')throw Error('El compositor todavía no tiene operadores de reparación de interfaces rápidas.');
  for(const f of ['drc','erc','paridad','electrica'] as const)if(!['completed','findings'].includes(r.fases[f].estado))throw Error(`Falta un resultado real de ${f} en la base antes de preparar una reparación.`);
  await inspeccionarProducto(id);
  const inspeccion=InspeccionProductoSchema.parse(await readJson(path.join(dir(id),'inspeccion-v2.json')));
  const run=PcbQaRun.parse(await readJson(path.join(dir(id),'drc-run.json')));
  if(run.boardHash!==r.boardHash||!['findings','no_findings'].includes(run.result))throw Error('El DRC no respalda el hash de esta revisión.');
  const pcb=await readFile(path.join(dir(id),'cad/board.kicad_pcb'),'utf8'),board=parseBoard(pcb,'board.kicad_pcb'),grafica=graficaProducto(pcb,board);
  const paquete=prepararPaqueteReparacion(board,grafica,inspeccion,run.findings.filter(f=>f.section==='unconnected_items'&&!f.excluded).length);
  if(!paquete)return null;
  const motorHash=await operadorHash(),previa=await detalleReparacion(id),anterior=previa.propuestaReparacion;
  if(anterior&&anterior.operadorHash===motorHash&&anterior.boardHash===r.boardHash&&previa.resultadoReparacion?.estado!=='error')return anterior;
  const datos={version:'pcbqa.reparacion-producto.v1' as const,id:randomUUID(),creada:new Date().toISOString(),revisionOrigen:id,boardHash:r.boardHash!,rulesHash:r.rulesHash,planHash:r.planHash,requisitosHash:r.requisitosHash,operadorHash:motorHash,isSampleData:r.isSampleData,...paquete};
  const propuesta=PropuestaReparacion.parse({...datos,hash:huellaPropuesta(datos)});
  await mkdir(reparacionDir(propuesta.id),{recursive:true});
  await writeFile(path.join(reparacionDir(propuesta.id),'propuesta.json'),JSON.stringify(propuesta,null,2),{flag:'wx'});
  await writeFile(path.join(dir(id),'reparacion-propuesta.tmp'),JSON.stringify({id:propuesta.id,hash:propuesta.hash}));await rename(path.join(dir(id),'reparacion-propuesta.tmp'),path.join(dir(id),'reparacion-propuesta.json'));
  return propuesta;
}

export async function aplicarReparacionProducto(id:string,propuestaId:string,proposalHash:string,aprobada:boolean,progreso:(etapa:string)=>Promise<void>=async()=>{},politica?:{autorizacion:AutorizacionCiclo;intento:number}){
  if(politica)AutorizacionCiclo.parse(politica.autorizacion);
  if(aprobada!==true)throw Error('La reparación requiere aprobación humana de la propuesta concreta.');
  const p=PropuestaReparacion.parse(await readJson(path.join(reparacionDir(propuestaId),'propuesta.json')));
  const base=await read(id);await intacta(base);
  if(politica)validarAlcanceCiclo(p,politica.autorizacion,politica.intento);
  if(p.revisionOrigen!==id||p.boardHash!==base.boardHash||p.rulesHash!==base.rulesHash||p.planHash!==base.planHash||p.requisitosHash!==base.requisitosHash||p.hash!==proposalHash||p.hash!==huellaPropuesta(p))throw Error('La propuesta no corresponde al diseño vigente. Prepara y revisa otra propuesta.');
  if(p.operadorHash!==await operadorHash())throw Error('El operador cambió. Prepara y revisa una propuesta actualizada.');
  const lockFile=path.join(reparacionDir(p.id),'.lock'),lock=await open(lockFile,'wx').catch(()=>{throw Error('Esta reparación ya está en curso.');});
  try{
    const anterior:EstadoReparacion|null=await readJson(path.join(reparacionDir(p.id),'resultado-final.json')).catch(()=>null);
    if(anterior)return {revision:anterior.estado==='objetivo_medido'?await read(anterior.revisionCandidata!):base,resultado:anterior};
    const resultado:EstadoReparacion={propuestaId:p.id,revisionOrigen:id,revisionCandidata:null,estado:'en_curso',etapa:'copia',detalle:'Aprobación registrada. Se modifica exclusivamente una revisión hija.',actualizada:new Date().toISOString(),isSampleData:base.isSampleData,aprobacion:politica?{fecha:politica.autorizacion.fecha,tipo:politica.autorizacion.tipo,politicaId:politica.autorizacion.id}:{fecha:new Date().toISOString(),tipo:base.isSampleData?'ensayo_de_desarrollo':'humana'}};
    const registrar=async(etapa:string,detalle:string)=>{resultado.etapa=etapa;resultado.detalle=detalle;resultado.actualizada=new Date().toISOString();await writeFile(path.join(reparacionDir(p.id),'resultado.tmp'),JSON.stringify(resultado,null,2));await rename(path.join(reparacionDir(p.id),'resultado.tmp'),path.join(reparacionDir(p.id),'resultado.json'));await progreso(etapa);};
    let candidata:RevisionProducto|null=null;
    try{
      await registrar('ruteo','Aplicando la operación aprobada y ruteando una copia.');
      candidata=await ejecutarProductoInterno(id,'ruteo',{id:p.id,operacion:p.operacion});resultado.revisionCandidata=candidata.id;
      if(candidata.fases.ruteo.estado==='tool_error')throw Error(candidata.error??'El ruteo no terminó.');
      for(const ensayo of ['drc','erc','paridad','electrica'] as const){await registrar(ensayo,`Repitiendo ${ensayo} en la revisión candidata.`);candidata=await ejecutarProducto(candidata.id,ensayo);if(candidata.fases[ensayo].estado==='tool_error')throw Error(candidata.error??`${ensayo} no terminó.`);}
      await registrar('inspeccion','Contrastando la candidata y comparando con la base.');await inspeccionarProducto(candidata.id);candidata=await read(candidata.id);
      const [a,b]=await Promise.all([id,candidata.id].map(id=>readJson(path.join(dir(id),'drc-run.json')).then(PcbQaRun.parse)));
      const cmp=comparar(a,b);cmp.isSampleData=base.isSampleData;
      // La comparación compartida se complementa con límites del operador, sin cambiar contratos ni reglas.
      for(const item of cmp.items)if(item.status==='resolved'&&a.findings.find(f=>f.findingId===item.baseFindingId)?.excluded)item.status='excluded';
      const motivos=[...cmp.notComparableReasons];if(cmp.engineVersionChanged)motivos.push('La versión exacta de KiCad cambió.');
      if(a.boardHash!==base.boardHash||b.boardHash!==candidata.boardHash)motivos.push('Las corridas no corresponden a los hashes comparados.');
      if(JSON.stringify(a.coverage.ignoredChecks)!==JSON.stringify(b.coverage.ignoredChecks)||JSON.stringify(a.coverage.includedSeverities)!==JSON.stringify(b.coverage.includedSeverities))motivos.push('Cambió la cobertura DRC.');
      const inspeccionA=InspeccionProductoSchema.parse(await readJson(path.join(dir(id),'inspeccion-v2.json'))),inspeccionB=InspeccionProductoSchema.parse(await readJson(path.join(dir(candidata.id),'inspeccion-v2.json')));
      const pcbB=await readFile(path.join(dir(candidata.id),'cad/board.kicad_pcb'),'utf8'),boardB=parseBoard(pcbB,'board.kicad_pcb'),graficaB=graficaProducto(pcbB,boardB);
      const despues=p.objetivo.tipo==='separacion_gnss'?medirSeparacionC1(graficaB):b.findings.filter(f=>f.section==='unconnected_items'&&!f.excluded).length;
      const regresiones=cmp.items.filter(i=>i.status==='new').map(i=>`Nuevo hallazgo DRC: ${i.ruleCode}.`);
      const invariantes:string[]=[];
      for(const file of base.archivos.filter(f=>f.nombre!=='board.kicad_pcb')){if(candidata.archivos.find(f=>f.nombre===file.nombre)?.sha256!==file.sha256)regresiones.push(`Cambió el archivo conservado ${file.nombre}.`);}
      if(!regresiones.some(x=>x.startsWith('Cambió el archivo')))invariantes.push('Esquema, bibliotecas, BOM, proyecto y demás archivos conservados.');
      if(base.rulesHash!==candidata.rulesHash)motivos.push('rules_changed: las reglas no coinciden.');else invariantes.push('Mismas reglas y exclusiones.');
      if(candidata.fases.paridad.estado!=='completed')regresiones.push('La paridad no terminó sin diferencias.');
      if(candidata.fases.electrica.estado!=='completed')regresiones.push('La estática detectó diferencias o no terminó.');
      for(const o of inspeccionA.observaciones.filter(o=>o.estado==='coincide'))if(inspeccionB.observaciones.find(x=>x.id===o.id)?.estado!=='coincide')regresiones.push(`La candidata dejó de coincidir: ${o.titulo}.`);
      if(p.objetivo.tipo==='separacion_gnss'&&inspeccionB.observaciones.find(o=>o.id==='gnss-clearance')?.estado!=='coincide')regresiones.push('La inspección de separación GNSS sigue requiriendo revisión.');
      const erc=(raw:unknown)=>z.object({sheets:z.array(z.object({violations:z.array(z.object({type:z.string(),description:z.string(),severity:z.string()})).default([])}))}).parse(raw).sheets.flatMap(s=>s.violations).map(v=>JSON.stringify([v.type,v.description,v.severity])).sort();
      const ercA=erc(await readJson(path.join(dir(id),'erc.json'))),ercB=erc(await readJson(path.join(dir(candidata.id),'erc.json')));
      if(JSON.stringify(ercA)!==JSON.stringify(ercB))regresiones.push('Cambió el conjunto de hallazgos ERC; requiere revisión.');
      const objetivo=objetivoReparacionMedido(p.objetivo,despues);
      if(!objetivo)regresiones.push('El objetivo de la operación no se alcanzó con una medición válida.');
      resultado.comparacion={comparable:cmp.comparable&&motivos.length===0,motivos,resolved:cmp.items.filter(i=>i.status==='resolved').length,new:cmp.items.filter(i=>i.status==='new').length,moved:cmp.items.filter(i=>i.status==='moved').length,excluded:cmp.items.filter(i=>i.status==='excluded').length,objetivoAntes:p.objetivo.antes,objetivoDespues:despues,unidad:p.objetivo.unidad,regresiones,invariantes};
      await writeFile(path.join(dir(candidata.id),'comparacion-drc.json'),JSON.stringify(cmp,null,2),{flag:'wx'});
      resultado.estado=puedeIncorporarReparacion(objetivo,resultado.comparacion.comparable,regresiones)?'objetivo_medido':'rechazada';
      await intacta(base);invariantes.push('El original conserva sus hashes.');
      await registrar('comparacion',resultado.estado==='objetivo_medido'?'El objetivo acotado fue medido en la candidata, sin las regresiones comprobadas. No implica validación física.':'La candidata no cumple los criterios de incorporación. Se mantiene la revisión anterior.');
    }catch(e){resultado.estado='error';await registrar('error',(e as Error).message);}
    await writeFile(path.join(reparacionDir(p.id),'resultado-final.json'),JSON.stringify(resultado,null,2),{flag:'wx'});
    await writeFile(path.join(dir(id),'reparacion-resultado.json'),JSON.stringify(resultado,null,2));
    if(candidata)await writeFile(path.join(dir(candidata.id),'reparacion-resultado.json'),JSON.stringify(resultado,null,2));
    return {revision:resultado.estado==='objetivo_medido'?candidata!:base,resultado};
  }finally{await lock.close();await unlink(lockFile);}
}

const permitidos={preservacionCobre:'preservacion-cobre.json',camara:'cad/camara.json',esquemaComposicion:'cad/esquema-composicion.json',ciclo:'ciclo-producto.json',recomprobacion:'recomprobacion.json',ercNormalizado:'erc-run.json',placa:'cad/board.kicad_pcb',esquema:'cad/board.kicad_sch',proyecto:'cad/board.kicad_pro',bom:'cad/bom.json',topologia:'cad/topologia.json',manifiesto:'manifiesto.json',construccion:'construccion.json',drc:'drc-run.json',erc:'erc.json',paridad:'paridad.json',electrica:'electrica.json',inspeccion:'inspeccion-v2.json',netlist:'inspeccion-v2.net',reparacion:'reparacion-resultado.json',comparacion:'comparacion-drc.json',movimiento:'movimiento-c1.json',ruteo:'freerouting.stdout',error:'construir.stderr'};
export async function archivoProducto(id:string,key:string){
  const r=await read(id);if(r.boardHash)await intacta(r);
  if(key==='proyecto-zip'){
    const lista=await archivos(path.join(dir(id),'cad'));const entries=[];let total=0;
    for(const a of lista){total+=a.bytes;if(total>64*1024*1024)throw Error('Proyecto demasiado grande.');entries.push({nombre:a.nombre,bytes:await readFile(path.join(dir(id),'cad',a.nombre))});}
    return {nombre:'proyecto-kicad.zip',bytes:zip(entries),tipo:'application/zip'};
  }
  if(!Object.hasOwn(permitidos,key))throw Error('Archivo no permitido.');
  const file=path.join(dir(id),permitidos[key as keyof typeof permitidos]);if((await stat(file)).size>25*1024*1024)throw Error('Artefacto demasiado grande.');
  return {nombre:path.basename(file),bytes:await readFile(file),tipo:'application/octet-stream'};
}
/** ZIP sin compresión, nombres del servidor y CRC32; sin dependencias ni comandos externos. */
function zip(entries:{nombre:string;bytes:Buffer}[]){
  const data:Buffer[]=[],central:Buffer[]=[];let offset=0;
  for(const e of entries){const name=Buffer.from(e.nombre);let crc=0xffffffff;for(const b of e.bytes){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;
    const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt32LE(crc,14);h.writeUInt32LE(e.bytes.length,18);h.writeUInt32LE(e.bytes.length,22);h.writeUInt16LE(name.length,26);
    data.push(h,name,e.bytes);const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(e.bytes.length,20);c.writeUInt32LE(e.bytes.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);central.push(c,name);offset+=h.length+name.length+e.bytes.length;
  }
  const end=Buffer.alloc(22),cd=Buffer.concat(central);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...data,cd,end]);
}
