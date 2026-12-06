import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { crearCorrida } from '@/server/runs/ejecutar';
import { dirCorrida } from '@/server/runs/almacen';
import { locateKicadCli } from '@/server/kicad/locate';
import { consultarAlcance, crearEnsayo, directorioEnsayo, ejecutarEnsayo, leerEnsayo } from './servicio';

const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
async function origen(){
  const bytes=await readFile('pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb');
  const {run}=await crearCorrida({board:{nombre:'SAMPLE.kicad_pcb',datos:bytes},projectId:'TEST-SUITE-SAMPLE',revisionId:'A'});
  const sample={...run,isSampleData:true};
  await writeFile(path.join(dirCorrida(run.runId),'run.json'),JSON.stringify(sample,null,2));
  return sample;
}
describe('suite por revisión: motores, cobertura e interrupciones',()=>{
  it('reconoce esquema de una importación completa sólo con manifiesto enlazado y hashes intactos',async ctx=>{
    if(!await locateKicadCli()){ctx.skip();return;}
    const tmp=await mkdtemp(path.join(os.tmpdir(),'pcbqa-suite-manifiesto-'));vi.stubEnv('PCBQA_STATE_DIR',tmp);
    try{
      const board=await readFile('pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb'),project=Buffer.from('{}'),sch=Buffer.from('(kicad_sch (version 20250114) (generator eeschema))');
      const {run}=await crearCorrida({board:{nombre:'source.kicad_pcb',datos:board},project:{nombre:'source.kicad_pro',datos:project},projectId:'TEST-IMPORT-SAMPLE',revisionId:'SAMPLE'});
      const dir=dirCorrida(run.runId);await writeFile(path.join(dir,'board.kicad_sch'),sch);
      const m=Buffer.from(JSON.stringify({version:'pcbqa.entradas-producto.v1',boardHash:run.boardHash,archivos:[['board.kicad_pcb',board],['board.kicad_pro',project],['board.kicad_sch',sch]].map(([nombre,b])=>({nombre,sha256:sha(b as Buffer),bytes:(b as Buffer).length}))}));
      await writeFile(path.join(dir,'entradas-proyecto.json'),m);
      await writeFile(path.join(dir,'run.json'),JSON.stringify({...run,isSampleData:true,inputs:{...run.inputs,schematics:[{name:'board.kicad_sch',sha256:sha(sch),bytes:sch.length}]},reports:[...run.reports,{kind:'inputs_manifest',file:{name:'entradas-proyecto.json',sha256:sha(m),bytes:m.length}}]}));
      const seleccion={runId:run.runId,boardHash:run.boardHash},a=await consultarAlcance(seleccion);
      expect(a.transporte).toBe('proyecto_completo');
      expect(a.etapas.filter(e=>['erc','paridad','netlist'].includes(e.id)).every(e=>e.estado==='queued')).toBe(true);
      expect(a.etapas.find(e=>e.id==='estatica')?.estado).toBe('not_executed');
      await writeFile(path.join(dir,'board.kicad_sch'),sch.toString()+'\n; cambio');
      await expect(consultarAlcance(seleccion)).rejects.toThrow(/Cambió un archivo/);
      await writeFile(path.join(dir,'board.kicad_sch'),sch);
      await writeFile(path.join(dir,'entradas-proyecto.json'),m.toString()+' ');
      await expect(consultarAlcance(seleccion)).rejects.toThrow(/manifiesto.*cambió/);
    }finally{vi.unstubAllEnvs();await rm(tmp,{recursive:true,force:true});}
  },30000);
  it('ejecuta el PCB disponible, declara esquema/modelos faltantes y conserva fuente y registro',async ctx=>{
    if(!await locateKicadCli()){ctx.skip();return;}
    const tmp=await mkdtemp(path.join(os.tmpdir(),'pcbqa-suite-real-'));vi.stubEnv('PCBQA_STATE_DIR',tmp);
    try{
      const base=await origen(),seleccion={runId:base.runId,boardHash:base.boardHash};
      const boardAntes=await readFile(path.join(dirCorrida(base.runId),'board.kicad_pcb')),registroAntes=await readFile(path.join(dirCorrida(base.runId),'run.json'));
      await expect(consultarAlcance({...seleccion,boardHash:'0'.repeat(64)})).rejects.toThrow(/hash/);
      const alcance=await consultarAlcance(seleccion);
      expect(alcance.etapas).toHaveLength(10);
      expect(alcance.etapas.filter(e=>['erc','paridad','netlist','spice','montecarlo','laboratorio'].includes(e.id)).every(e=>e.estado==='not_executed'&&Boolean(e.detalle))).toBe(true);
      const primero=await crearEnsayo(seleccion),repetido=await crearEnsayo(seleccion);
      expect(primero.nuevo).toBe(true);expect(repetido.nuevo).toBe(false);expect(repetido.ensayo.id).toBe(primero.ensayo.id);
      const suite=await ejecutarEnsayo(primero.ensayo.id);
      expect(suite.originalesIntactos).toBe(true);expect(suite.isSampleData).toBe(true);
      expect(suite.run?.runId).not.toBe(base.runId);expect(suite.run?.boardHash).toBe(base.boardHash);
      expect(suite.etapas.find(e=>e.id==='drc')?.estado).toBe('findings');
      expect(suite.etapas.find(e=>e.id==='erc')?.estado).toBe('not_executed');
      expect(suite.etapas.find(e=>e.id==='spice')?.estado).toBe('not_executed');
      expect(suite.comparacion?.comparable).toBe(true);
      expect(suite.notChecked.join(' ')).toContain('bibliotecas locales');
      expect(sha(await readFile(path.join(dirCorrida(base.runId),'board.kicad_pcb')))).toBe(sha(boardAntes));
      expect(await readFile(path.join(dirCorrida(base.runId),'run.json'))).toEqual(registroAntes);
      expect((await leerEnsayo(suite.id))?.terminada).toBeTruthy();
      // La misma tarea completada nunca vuelve a ejecutar motores.
      expect((await ejecutarEnsayo(suite.id)).run?.runId).toBe(suite.run?.runId);
    }finally{vi.unstubAllEnvs();await rm(tmp,{recursive:true,force:true});}
  },45000);
  it('conserva como error una tarea cuyo proceso murió; no queda ejecutando eternamente',async ctx=>{
    if(!await locateKicadCli()){ctx.skip();return;}
    const tmp=await mkdtemp(path.join(os.tmpdir(),'pcbqa-suite-interrupcion-'));vi.stubEnv('PCBQA_STATE_DIR',tmp);
    try{
      const base=await origen(),{ensayo}=await crearEnsayo({runId:base.runId,boardHash:base.boardHash});
      const file=path.join(directorioEnsayo(ensayo.id),'trabajo.json'),t=JSON.parse(await readFile(file,'utf8'));
      await writeFile(file,JSON.stringify({...t,pid:2147483647}));
      const interrumpida=await leerEnsayo(ensayo.id);
      expect(interrumpida?.estado).toBe('tool_error');expect(interrumpida?.error).toContain('interrumpió');
      expect(interrumpida?.etapas.some(e=>e.estado==='queued'||e.estado==='running')).toBe(false);
      expect(interrumpida?.etapas.find(e=>e.id==='laboratorio')?.estado).toBe('not_executed');
      expect(interrumpida?.run).toBeNull();
    }finally{vi.unstubAllEnvs();await rm(tmp,{recursive:true,force:true});}
  },30000);
});
