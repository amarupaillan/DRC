import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';import{createHash}from'node:crypto';
import {describe,it,expect,vi}from'vitest';
const st=vi.hoisted(()=>({cargadas:true,ejecuciones:0}));
vi.mock('@/server/kicad/locate',()=>({kicadEnv:()=>({}),locateKicadCli:async()=>'/motor-fijo-sample'}));
vi.mock('@/server/runs/verificar-reglas',()=>({verificarReglas:async()=>st.cargadas?{estado:'cargadas',reglas:1}:{estado:'no_cargadas',reglas:1,reglasQueFallan:['SAMPLE'],pistas:[],mensaje:'SAMPLE regla no compilada'}}));
vi.mock('./proceso',()=>({ejecutarFijo:async(_bin:string,args:string[],op:{cwd:string})=>{
 const version=args[0]==='version';if(!version){st.ejecuciones++;await writeFile(path.join(op.cwd,'drc.json'),JSON.stringify({kicad_version:'10.0.8',ignored_checks:[],included_severities:['error','warning','exclusion'],violations:[],unconnected_items:[],schematic_parity:[]}));}
 return {exitCode:0,stdout:version?'10.0.8':'',stderr:'',timedOut:false,outputTruncated:false,spawnFailed:false,durationMs:1};}}));
import {correrMotorProducto}from'./motor';import{congelarReglas}from'@/server/runs/ejecutar';
describe('guardia de compilación de reglas del producto',()=>{
 it('exige canario positivo antes de correr DRC y conserva la negativa',async()=>{
  const temporal=await mkdtemp(path.join(os.tmpdir(),'pcbqa-reglas-producto-'));vi.stubEnv('PCBQA_STATE_DIR',temporal);
  try{const cad=path.join(temporal,'cad');await mkdir(cad);const pcb=await readFile('pcbqa/fixtures/demo-separacion/A/board.kicad_pcb').catch(()=>Buffer.from('(kicad_pcb (version 20240108) (generator pcbnew))'));const pro=Buffer.from('{}'),dru=Buffer.from('(version 1)\n(rule "SAMPLE" (constraint clearance (min 0.2mm)))');
    for(const [file,bytes]of[['board.kicad_pcb',pcb],['board.kicad_pro',pro],['board.kicad_dru',dru]]as const)await writeFile(path.join(cad,file),bytes);
    const origen={id:'SAMPLE',sesionId:'SAMPLE',boardHash:createHash('sha256').update(pcb).digest('hex'),rulesHash:congelarReglas(pcb.toString(),pro,dru).rulesHash,isSampleData:true};
    st.cargadas=false;st.ejecuciones=0;const negativo=await correrMotorProducto(cad,origen,'drc');expect(negativo.run.result).toBe('tool_error');expect(negativo.run.toolError?.kind).toBe('input_invalid');expect(st.ejecuciones).toBe(0);expect(JSON.parse(await readFile(path.join(negativo.dir,'reglas-verificacion.json'),'utf8')).estado).toBe('no_cargadas');
    st.cargadas=true;const positivo=await correrMotorProducto(cad,origen,'drc');expect(positivo.run.result).toBe('no_findings');expect(st.ejecuciones).toBe(1);expect(JSON.parse(await readFile(path.join(positivo.dir,'reglas-verificacion.json'),'utf8')).estado).toBe('cargadas');
  }finally{vi.unstubAllEnvs();await rm(temporal,{recursive:true,force:true});}
 });
});
