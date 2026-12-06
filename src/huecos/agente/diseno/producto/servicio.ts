import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir, cp, open, unlink, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { z } from 'zod';
import { stateDir } from '@/server/state';
import { kicadEnv, locateKicadCli } from '@/server/kicad/locate';
import { crearCorrida, congelarReglas } from '@/server/runs/ejecutar';
import { parseBoard } from '../../../../../prototipo-vite/src/lib/kicad';
import { ejecutarFijo } from './proceso';
import { PcbQaRun, PCBQA_DRC_ARGV } from '@/contracts/pcbqa';
import { normalizarDrc } from '@/server/runs/normalizar';
import { ConstruccionDiseno, RevisionProducto, FASES_PRODUCTO, LIMITES_PRODUCTO, type FaseProductoId } from '@/huecos/contexto/construccion';
import { graficaProducto } from '@/huecos/panel/geometria-producto';
import { inspeccionarCad } from './inspeccion';
import { InspeccionProductoSchema } from '@/huecos/contexto/inspeccion-producto';

const root=()=>path.join(stateDir(),'productos');
const dir=(id:string)=>path.join(root(),z.string().uuid().parse(id));
const sha=(v:Buffer|string)=>createHash('sha256').update(v).digest('hex');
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
    fases:Object.fromEntries(FASES_PRODUCTO.map(id=>[id,{estado:'not_executed',detalle:id==='electrica'?'Pendiente: no hay modelo SPICE de este producto.':id==='esfuerzo'?'Pendiente: requiere modelos y condiciones de uso. Markov no sustituye una prueba eléctrica.':'No ejecutada.',evidencia:null,notChecked:LIMITES_PRODUCTO,fecha:null}])) as RevisionProducto['fases']};
  await writeFile(path.join(dir(id),'ficha.json'),JSON.stringify(ficha,null,2));await guardar(r);
  try{
    const out=await ejecutar(r,'construir',process.env.PCBQA_NODE||process.execPath,[path.join(process.cwd(),'src/huecos/agente/diseno/producto/herramienta.mjs')],JSON.stringify(ficha));
    if(out.exitCode!==0)throw Error('El constructor no pudo generar el proyecto. Consulta construir.stderr.');
    const python=process.env.PCBQA_KICAD_PYTHON||'/Applications/KiCad/KiCad.app/Contents/Frameworks/Python.framework/Versions/Current/bin/python3';
    const canon=await ejecutar(r,'normalizar-kicad',python,[path.join(process.cwd(),'src/huecos/agente/diseno/producto/kicad_puente.py'),'normalizar']);
    if(canon.exitCode!==0)throw Error('KiCad no pudo abrir el CAD generado. Consulta normalizar-kicad.stderr.');
    await inventario(r);parseBoard(await readFile(path.join(dir(id),'cad/board.kicad_pcb'),'utf8'),'PCB generada');
    fase(r,'construccion','completed',isSampleData?'Prototipo de desarrollo generado con datos de ejemplo. No registra aprobación de producto.':'Proyecto KiCad generado desde el plan aprobado. Ruteo y pruebas pendientes.','construccion.json',LIMITES_PRODUCTO);
  }catch(e){r.error=(e as Error).message;fase(r,'construccion','tool_error',r.error,'proceso-construir.json',LIMITES_PRODUCTO);}
  await guardar(r);return r;
}
export async function detalleProducto(id:string){
  const r=await read(id);if(r.boardHash)await intacta(r);
  const run=PcbQaRun.safeParse(await readJson(path.join(dir(id),'drc-run.json')).catch(()=>null));
  const pcb=r.boardHash?await readFile(path.join(dir(id),'cad/board.kicad_pcb'),'utf8'):null;
  const board=pcb?parseBoard(pcb,r.construccion.tipo==='producto'?r.construccion.receta:r.construccion.fuente):null;
  const grafica=pcb&&board?graficaProducto(pcb,board):null;
  return {revision:r,board,grafica,inspeccion:await readJson(path.join(dir(id),'inspeccion-v2.json')).catch(()=>null),run:run.success?run.data:null,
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
export async function ejecutarProducto(id:string,accion:'ruteo'|'drc'|'erc'|'paridad'|'electrica'){
  const original=await read(id);await intacta(original);const lock=await open(path.join(dir(id),'.lock'),'wx').catch(()=>{throw Error('Esta revisión tiene una operación en curso.');});
  try{
    let r=original;
    if(accion==='ruteo'){
      // El ruteo cambia CAD: siempre crea una hija, incluso si el motor falla.
      const nuevo=randomUUID();await mkdir(dir(nuevo));await cp(path.join(dir(id),'cad'),path.join(dir(nuevo),'cad'),{recursive:true});
      r={...structuredClone(original),id:nuevo,creada:new Date().toISOString(),actividad:[...original.actividad],error:null};
      for(const f of ['ruteo','drc','erc','paridad','electrica'] as const)r.fases[f]={estado:'not_executed',detalle:'Pendiente en esta revisión.',evidencia:null,notChecked:LIMITES_PRODUCTO,fecha:null};
      await writeFile(path.join(dir(nuevo),'origen.json'),JSON.stringify({padre:id,boardHash:original.boardHash,rulesHash:original.rulesHash,accion}));await guardar(r);
    }else if(r.fases[accion].fecha)throw Error('La fase ya tiene un resultado. Conserva su evidencia o crea otra revisión.');
    r.error=null;
    if(r.construccion.tipo==='referencia'&&['erc','paridad','electrica'].includes(accion)){
      fase(r,accion,'not_executed',accion==='electrica'?'Faltan los presupuestos y modelos eléctricos de esta composición.':'El compositor Raspberry no entrega esquema; esta comprobación no se ejecutó.',null,LIMITES_PRODUCTO);
      await guardar(r);return r;
    }
    try{
      if(accion==='ruteo'){
        if(r.construccion.tipo==='referencia')throw Error('El ruteo automático de interfaces rápidas requiere conservar pares y largos. Esta ruta queda pendiente de un adaptador específico.');
        const jar=path.join(os.homedir(),'.cache/drc-freerouting/freerouting-2.6.0.jar');
        if(sha(await readFile(jar))!=='a2929fe37767a71d119f52ac99a1615a9aa2b0538742fa514ddafd72a7785729')throw Error('Falta Freerouting 2.6.0 con hash fijado.');
        const python=process.env.PCBQA_KICAD_PYTHON||'/Applications/KiCad/KiCad.app/Contents/Frameworks/Python.framework/Versions/Current/bin/python3';
        const bridge=path.join(process.cwd(),'src/huecos/agente/diseno/producto/kicad_puente.py');
        const ex=await ejecutar(r,'exportar-dsn',python,[bridge,'exportar']);if(ex.exitCode!==0)throw Error('No se pudo exportar DSN.');
        const java=process.env.PCBQA_JAVA||'/usr/bin/java';const version=await ejecutar(r,'java-version',java,['-version']);if(!/version "25\./.test(version.stderr+version.stdout))throw Error('El ruteo requiere Java 25.');
        const fr=await ejecutar(r,'freerouting',java,['-Djava.awt.headless=true','-jar',jar,'-de','board.dsn','-do','board.ses','--gui.enabled=false','--usage_and_diagnostic_data.disable_analytics=true','--api_server.enabled=false','--router.max_threads=1','--router.autorouter.max_passes=10']);
        if(fr.exitCode!==0)throw Error('Freerouting no completó el ruteo. Consulta su registro.');
        const im=await ejecutar(r,'importar-ses',python,[bridge,'importar']);if(im.exitCode!==0)throw Error('No se pudo importar SES.');
        await inventario(r);if(r.rulesHash!==original.rulesHash)throw Error('El ruteo cambió las reglas; la hija requiere revisión y no cuenta como mejora.');
        fase(r,'ruteo','completed','SES importada y zonas rellenadas en una revisión hija. Falta DRC; no implica que todas las conexiones estén resueltas.','proceso-freerouting.json',LIMITES_PRODUCTO);
      }else if(accion==='drc'){
        const cad=path.join(dir(id),'cad');const run=await crearCorrida({board:{nombre:'board.kicad_pcb',datos:await readFile(path.join(cad,'board.kicad_pcb'))},project:{nombre:'board.kicad_pro',datos:await readFile(path.join(cad,'board.kicad_pro'))},rules:await readFile(path.join(cad,'board.kicad_dru')).then(datos=>({nombre:'board.kicad_dru',datos})).catch(()=>null),projectId:r.sesionId,revisionId:r.id,revisionLabel:'Diseño desde idea'});
        run.run.isSampleData=r.isSampleData;
        await writeFile(path.join(run.dir,'run.json'),JSON.stringify(run.run,null,2));
        await writeFile(path.join(dir(id),'drc-run.json'),JSON.stringify(run.run,null,2));
        fase(r,'drc',run.run.result==='no_findings'?'completed':run.run.result==='findings'?'findings':'tool_error',run.run.result==='no_findings'?'El motor terminó sin entradas en el reporte.':run.run.result==='findings'?`${run.run.findings.length} entradas en el reporte de KiCad.`:run.run.toolError?.message??'No ejecutada.','drc-run.json',[...run.run.coverage.notChecked,'Esta corrida DRC no comprobó paridad esquema–PCB.']);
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
      }else{
        const cli=await locateKicadCli();if(!cli)throw Error('KiCad no está disponible.');
        const cad=path.join(dir(id),'cad'),copia=`${accion}-copia`;await cp(cad,path.join(dir(id),copia),{recursive:true,errorOnExist:true,force:false});
        const version=await ejecutar(r,`${accion}-version`,cli,['version']);if(version.exitCode!==0||!version.stdout.startsWith('10.'))throw Error('Se requiere KiCad 10.');
        if(accion==='paridad'){
          const args=[...PCBQA_DRC_ARGV.slice(0,-1),'--schematic-parity','paridad-copia/board.kicad_pcb'];
          const out=await ejecutar(r,'paridad',cli,args);
          if(![0,5].includes(out.exitCode??-1))throw Error('KiCad no completó la comprobación de paridad.');
          // El vector fijo conserva el nombre de reporte; se archiva sin alterar sus bytes.
          await rename(path.join(dir(id),'drc.json'),path.join(dir(id),'paridad.json'));
          const raw=await readJson(path.join(dir(id),'paridad.json'));
          z.object({schematic_parity:z.array(z.unknown())}).passthrough().parse(raw);
          const parsed=normalizarDrc(raw,'paridad.json');
          if((out.exitCode===0)!==(parsed.findings.length===0))throw Error('El código de KiCad no coincide con su reporte.');
          const cantidad=parsed.findings.filter(f=>f.section==='schematic_parity').length;
          fase(r,'paridad',cantidad?'findings':'completed',cantidad?`${cantidad} diferencias esquema–PCB.`:'El motor terminó sin entradas en la sección de paridad. Otros hallazgos DRC permanecen en el reporte.','paridad.json',LIMITES_PRODUCTO);
        }else{
        const out=await ejecutar(r,'erc',cli,['sch','erc','--format','json','--units','mm','--severity-all','--exit-code-violations','--output','erc.json','erc-copia/board.kicad_sch']);
        if(![0,5].includes(out.exitCode??-1))throw Error('ERC no pudo completar la comprobación.');
        const report=await readJson(path.join(dir(id),'erc.json'));const sections=z.object({sheets:z.array(z.object({violations:z.array(z.unknown())}))}).parse(report);
        const cantidad=sections.sheets.reduce((n,s)=>n+s.violations.length,0);
        if((out.exitCode===0)!==(cantidad===0))throw Error('El código de ERC no coincide con el reporte.');
        fase(r,'erc',cantidad?'findings':'completed',cantidad?`${cantidad} entradas en ERC.`:'El motor terminó sin entradas en ERC.','erc.json',LIMITES_PRODUCTO);
        }
      }
    }catch(e){r.error=(e as Error).message;fase(r,accion,'tool_error',r.error,null,LIMITES_PRODUCTO);}
    // Un fallo de importación puede haber dejado una hija parcial: conservarla con su hash, nunca alterar la base.
    if(accion==='ruteo')await inventario(r);
    await intacta(original);await guardar(r);return r;
  }finally{await lock.close();await unlink(path.join(dir(id),'.lock'));}
}

const permitidos={placa:'cad/board.kicad_pcb',esquema:'cad/board.kicad_sch',proyecto:'cad/board.kicad_pro',bom:'cad/bom.json',topologia:'cad/topologia.json',manifiesto:'manifiesto.json',construccion:'construccion.json',drc:'drc-run.json',erc:'erc.json',paridad:'paridad.json',electrica:'electrica.json',inspeccion:'inspeccion-v2.json',netlist:'inspeccion-v2.net',ruteo:'freerouting.stdout',error:'construir.stderr'};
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
