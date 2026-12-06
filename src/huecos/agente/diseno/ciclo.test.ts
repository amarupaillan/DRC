import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { mkdtemp,mkdir,readFile,rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
const mocks=vi.hoisted(()=>({root:'',detalle:vi.fn(),proponer:vi.fn(),aplicar:vi.fn(),recomprobar:vi.fn(),evidencia:vi.fn(),modelo:vi.fn()}));
vi.mock('@/server/state',()=>({stateDir:()=>mocks.root}));
vi.mock('./producto/servicio',()=>({detalleProducto:mocks.detalle,proponerReparacionProducto:mocks.proponer,aplicarReparacionProducto:mocks.aplicar,recomprobarProducto:mocks.recomprobar}));
vi.mock('@/huecos/contexto/evidencia-producto',()=>({evidenciaProducto:mocks.evidencia}));
vi.mock('./modelo',()=>({decidirReparacionProducto:mocks.modelo,etiquetaModeloDiseno:()=>'modelo de prueba'}));
import { ejecutarCicloProducto,detenerCicloProducto } from './ciclo';
import { VERSION_CICLO, type EstadoCiclo } from '@/huecos/contexto/ciclo-producto';
// Motores y LLM simulados solo en estas pruebas de control. Las pruebas operacionales se guardan aparte.
const hash='a'.repeat(64),source=randomUUID();
let revisiones:ReturnType<typeof detalle>[],numero=0;
function detalle(id:string,indice:number,cerrado=false){
  const boardHash=indice===0?hash:indice.toString(16).padStart(64,'0');
  return {revision:{id,sesionId:source,planHash:hash,requisitosHash:hash,boardHash,rulesHash:hash,isSampleData:true,construccion:{tipo:'producto'},fases:{drc:{estado:'completed'}}},run:{result:'no_findings'},ercRun:{result:'no_findings'},inspeccion:{},cierre:{sinHallazgosCad:cerrado,bloqueos:cerrado?[]:['SAMPLE'],pendientes:['SAMPLE: banco pendiente'],alcance:'SAMPLE'}};
}
beforeEach(async()=>{
  vi.clearAllMocks();mocks.root=await mkdtemp(path.join(os.tmpdir(),'pcbqa-ciclo-test-'));numero=0;revisiones=[detalle(source,0)];
  await mkdir(path.join(mocks.root,'productos',source),{recursive:true});
  mocks.detalle.mockImplementation(async(id:string)=>{const r=revisiones.find(r=>r.revision.id===id);if(!r)throw Error('SAMPLE: revisión desconocida');return r;});
  mocks.evidencia.mockImplementation(async(id:string)=>{const d=await mocks.detalle(id),r=d.revision;return {revisionId:id,boardHash:r.boardHash,rulesHash:r.rulesHash,requisitosHash:r.requisitosHash,fases:[],hallazgos:[],erc:null,notChecked:['SAMPLE'],cierre:d.cierre,inspeccion:null};});
  mocks.proponer.mockImplementation(async(id:string)=>{const r=(await mocks.detalle(id)).revision;return {version:'pcbqa.reparacion-producto.v1',id:randomUUID(),hash,revisionOrigen:id,boardHash:r.boardHash,rulesHash:hash,planHash:hash,requisitosHash:hash,operadorHash:hash,isSampleData:true,titulo:'SAMPLE',operacion:{tipo:'completar_ruteo'},objetivo:{tipo:'conexiones_pendientes',antes:1,esperado:0,limite:0,unidad:'entradas'},riesgos:['SAMPLE'],evidencias:[{fuente:'SAMPLE'}],pruebas:['SAMPLE'],requiresHumanApproval:true};});
  mocks.modelo.mockImplementation(async(p)=>({salida:{accion:'aplicar',propuestaId:p.propuesta.id,propuestaHash:p.propuesta.hash,motivo:'SAMPLE: decisión simulada',fuentes:['operador']},registro:{modelo:'SAMPLE',responseId:'SAMPLE'}}));
  mocks.aplicar.mockImplementation(async()=>{const id=randomUUID();await mkdir(path.join(mocks.root,'productos',id));const d=detalle(id,++numero,numero===2);revisiones.push(d);return {revision:d.revision,resultado:{estado:'objetivo_medido',revisionCandidata:id,detalle:'SAMPLE'}};});
});
afterEach(async()=>{await rm(mocks.root,{recursive:true,force:true});});
const iniciar=(progreso?:(c:EstadoCiclo)=>Promise<void>)=>ejecutarCicloProducto(source,{aprobada:true,boardHash:hash,version:VERSION_CICLO},progreso);
describe('Ciclo de la plataforma (control simulado)',()=>{
  it('encadena dos candidatas incorporadas con la misma autorización y conserva evidencia de ambos turnos',async()=>{
    const r=await iniciar();expect(r.ciclo.estado).toBe('cerrado_cad');expect(r.ciclo.intentos).toBe(2);expect(mocks.modelo).toHaveBeenCalledTimes(2);expect(mocks.aplicar).toHaveBeenCalledTimes(2);
    const politicas=mocks.aplicar.mock.calls.map(c=>c[5]);expect(politicas[0].autorizacion.id).toBe(politicas[1].autorizacion.id);expect(politicas[0].intento).toBe(1);expect(politicas[1].intento).toBe(2);
    const dir=path.join(mocks.root,'ciclos-producto',r.ciclo.id);expect(JSON.parse(await readFile(path.join(dir,'contexto-2.json'),'utf8')).intento).toBe(2);expect(r.ciclo.decisiones).toHaveLength(2);
  });
  it('para sin operador sin consultar al modelo ni tocar CAD',async()=>{mocks.proponer.mockResolvedValue(null);const r=await iniciar();expect(r.ciclo.estado).toBe('sin_operador');expect(mocks.modelo).not.toHaveBeenCalled();expect(mocks.aplicar).not.toHaveBeenCalled();});
  it('conserva la base y para al rechazar una candidata',async()=>{mocks.aplicar.mockResolvedValue({revision:revisiones[0].revision,resultado:{estado:'rechazada',revisionCandidata:null,detalle:'SAMPLE: regresión'}});const r=await iniciar();expect(r.ciclo.estado).toBe('sin_mejora');expect(r.revision.id).toBe(source);expect(mocks.modelo).toHaveBeenCalledTimes(1);});
  it('nunca rebasa tres reparaciones aunque los pendientes continúen',async()=>{mocks.detalle.mockImplementation(async(id:string)=>{const r=revisiones.find(r=>r.revision.id===id)!;return {...r,cierre:{...r.cierre,sinHallazgosCad:false}};});const r=await iniciar();expect(r.ciclo.estado).toBe('limite');expect(r.ciclo.intentos).toBe(3);expect(mocks.modelo).toHaveBeenCalledTimes(3);});
  it('para ante error del modelo o elección de una propuesta ajena',async()=>{mocks.modelo.mockRejectedValue(Error('SAMPLE: proxy caído'));const r=await iniciar();expect(r.ciclo.estado).toBe('error');expect(r.ciclo.detalle).toContain('proxy');expect(mocks.aplicar).not.toHaveBeenCalled();});
  it('rechaza una propuesta ajena devuelta por el modelo y conserva su respuesta',async()=>{mocks.modelo.mockResolvedValue({salida:{accion:'aplicar',propuestaId:randomUUID(),propuestaHash:hash,motivo:'SAMPLE',fuentes:['operador']},registro:{modelo:'SAMPLE',responseId:'SAMPLE'}});const r=await iniciar();expect(r.ciclo.estado).toBe('error');expect(mocks.aplicar).not.toHaveBeenCalled();const registro=JSON.parse(await readFile(path.join(mocks.root,'ciclos-producto',r.ciclo.id,'agente-1.json'),'utf8'));expect(registro.registro.responseId).toBe('SAMPLE');});
  it('no interpreta una comprobación no ejecutada como cero hallazgos',async()=>{revisiones[0].run.result='not_executed';const r=await iniciar();expect(r.ciclo.estado).toBe('error');expect(mocks.modelo).not.toHaveBeenCalled();expect(mocks.aplicar).not.toHaveBeenCalled();});
  it('permite detener antes de aplicar, sin simular una reparación ejecutada',async()=>{let pedido=false;const r=await iniciar(async c=>{if(c.etapa==='agente'&&!pedido){pedido=true;await detenerCicloProducto(c.id);}});expect(r.ciclo.estado).toBe('detenido');expect(r.ciclo.intentos).toBe(0);expect(mocks.aplicar).not.toHaveBeenCalled();});
  it('no consulta al agente si los motores ya cerraron las comprobaciones',async()=>{revisiones[0].cierre.sinHallazgosCad=true;const r=await iniciar();expect(r.ciclo.estado).toBe('cerrado_cad');expect(r.ciclo.intentos).toBe(0);expect(mocks.modelo).not.toHaveBeenCalled();});
  it('rechaza autorización para otra PCB antes de iniciar el ciclo',async()=>{await expect(ejecutarCicloProducto(source,{aprobada:true,boardHash:'b'.repeat(64),version:VERSION_CICLO})).rejects.toThrow('autorización');expect(mocks.modelo).not.toHaveBeenCalled();});
});
