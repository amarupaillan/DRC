import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PcbQaRun, PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { RevisionProducto } from '@/huecos/contexto/construccion';
import { dirCorrida, leerCorrida } from '@/server/runs/almacen';
import { congelarReglas } from '@/server/runs/ejecutar';
import { stateDir } from '@/server/state';
import type { SeleccionEnsayos } from './tipos';

export class ErrorEnsayo extends Error {constructor(public status:number,message:string){super(message);}}
export const SolicitudEnsayos=z.object({runId:z.string().regex(/^run-\d{14}-[0-9a-f]{6}$/).optional(),productoId:z.string().uuid().optional(),boardHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict().refine(x=>Boolean(x.runId)!==Boolean(x.productoId),'Elige una corrida o un producto.');
export const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
/** Impide seguir enlaces incluso en los antecesores del archivo. */
export async function leerSeguro(file:string){
  const root=path.resolve(stateDir()),rel=path.relative(root,path.resolve(file));
  if(rel.startsWith('..')||path.isAbsolute(rel))throw new ErrorEnsayo(409,'Ruta fuera del estado.');
  let actual=root;
  for(const parte of ['',...rel.split(path.sep)]){if(parte)actual=path.join(actual,parte);if((await lstat(actual)).isSymbolicLink())throw new ErrorEnsayo(409,'La evidencia no admite enlaces simbólicos.');}
  const st=await lstat(file);
  if(!st.isFile()||st.size>64*1024*1024)throw new ErrorEnsayo(409,'La evidencia no es un archivo dentro del límite de 64 MiB.');
  return readFile(file);
}
export interface FuenteEnsayo {
  seleccion:SeleccionEnsayos; base:PcbQaRun|null; producto:RevisionProducto|null;
  board:Buffer; project:Buffer|null; rules:Buffer|null;
  archivos:{nombre:string;sha256:string;bytes:number}[]; cad:string;
  proyectoCompleto:boolean;
  boardHash:string; rulesHash:string|null; isSampleData:boolean;
}
export async function cargarFuente(entrada:unknown):Promise<FuenteEnsayo>{
  const seleccion=SolicitudEnsayos.parse(entrada);
  let base:PcbQaRun|null=null,producto:RevisionProducto|null=null;
  if(seleccion.runId){
    base=await leerCorrida(seleccion.runId);
    if(!base||base.runId!==seleccion.runId||base.checkType!=='pcb_drc'||base.boardHash!==seleccion.boardHash)throw new ErrorEnsayo(409,'Selecciona la revisión PCB correcta y su hash actual.');
    if(z.string().uuid().safeParse(base.revisionId).success){
      try{producto=RevisionProducto.parse(JSON.parse((await leerSeguro(path.join(stateDir(),'productos',base.revisionId,'revision.json'))).toString()));}
      catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
      if(producto&&(producto.id!==base.revisionId||producto.sesionId!==base.projectId||producto.boardHash!==base.boardHash||producto.rulesHash!==base.rulesHash))throw new ErrorEnsayo(409,'El producto y la corrida no pertenecen a la misma revisión.');
    }
  }else{
    producto=RevisionProducto.parse(JSON.parse((await leerSeguro(path.join(stateDir(),'productos',seleccion.productoId!,'revision.json'))).toString()));
    if(producto.id!==seleccion.productoId||producto.boardHash!==seleccion.boardHash)throw new ErrorEnsayo(409,'El producto y el hash no corresponden.');
    try{base=PcbQaRun.parse(JSON.parse((await leerSeguro(path.join(stateDir(),'productos',producto.id,'drc-run.json'))).toString()));}
    catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    if(base&&(base.boardHash!==producto.boardHash||base.projectId!==producto.sesionId||base.revisionId!==producto.id||base.rulesHash!==producto.rulesHash))throw new ErrorEnsayo(409,'El DRC guardado pertenece a otra revisión.');
  }
  const cad=producto?path.join(stateDir(),'productos',producto.id,'cad'):dirCorrida(base!.runId);
  let importados:RevisionProducto['archivos']|null=null;
  if(!producto&&base){
    const reportes=base.reports.filter(r=>r.kind==='inputs_manifest');
    if(reportes.length>1)throw new ErrorEnsayo(409,'La corrida tiene más de un manifiesto de proyecto.');
    if(reportes.length){
      const ref=reportes[0].file;
      if(ref.name!=='entradas-proyecto.json'||ref.bytes>192*1024)throw new ErrorEnsayo(409,'Referencia de manifiesto inválida.');
      const b=await leerSeguro(path.join(cad,ref.name));
      if(sha(b)!==ref.sha256||b.length!==ref.bytes)throw new ErrorEnsayo(409,'El manifiesto del proyecto cambió.');
      const m=z.object({version:z.literal('pcbqa.entradas-producto.v1'),boardHash:z.string().regex(/^[a-f0-9]{64}$/),archivos:z.array(z.object({nombre:z.string(),sha256:z.string().regex(/^[a-f0-9]{64}$/),bytes:z.number().int().nonnegative()})).min(1).max(512)}).strict().parse(JSON.parse(b.toString()));
      if(m.boardHash!==base.boardHash||new Set(m.archivos.map(f=>f.nombre)).size!==m.archivos.length)throw new ErrorEnsayo(409,'El manifiesto y la revisión PCB no coinciden.');
      importados=m.archivos;
    }
  }
  // inputs.name conserva el nombre visible de la subida. El adaptador guarda nombres fijos.
  const archivos=producto?producto.archivos:importados??([
    [PCBQA_RUN_FILES.board,base!.inputs.board],
    [PCBQA_RUN_FILES.project,base!.inputs.project],
    [PCBQA_RUN_FILES.rules,base!.inputs.customRules],
  ] as const).flatMap(([nombre,f])=>f?[{nombre,sha256:f.sha256,bytes:f.bytes}]:[]);
  if(!archivos.length||archivos.length>512)throw new ErrorEnsayo(409,'Manifiesto del proyecto inválido.');
  let size=0;const contenido=new Map<string,Buffer>();
  for(const f of archivos){
    if(path.isAbsolute(f.nombre)||!f.nombre||f.nombre.split(/[\\/]/).some(x=>!x||x==='..'||x==='.'))throw new ErrorEnsayo(409,'Manifiesto con ruta inválida.');
    const b=await leerSeguro(path.join(cad,f.nombre));size+=b.length;
    if(size>64*1024*1024||b.length!==f.bytes||sha(b)!==f.sha256)throw new ErrorEnsayo(409,'Cambió un archivo de la revisión o excede el límite de copia. No se ejecuta el ensayo.');
    contenido.set(f.nombre,b);
  }
  const board=contenido.get(PCBQA_RUN_FILES.board),project=contenido.get(PCBQA_RUN_FILES.project)??null,rules=contenido.get(PCBQA_RUN_FILES.rules)??null;
  if(!board||sha(board)!==seleccion.boardHash)throw new ErrorEnsayo(409,'Falta el PCB correcto en el manifiesto.');
  const rulesHash=base?.rulesHash??producto?.rulesHash??null;
  if(rulesHash&&congelarReglas(board.toString(),project,rules).rulesHash!==rulesHash)throw new ErrorEnsayo(409,'Las reglas ya no coinciden con la revisión.');
  if((producto||importados)&&!project)throw new ErrorEnsayo(409,'El proyecto completo no incluye board.kicad_pro.');
  if(base){for(const a of base.inputs.schematics){const m=archivos.find(f=>f.nombre===a.name);if(importados&&(!m||m.sha256!==a.sha256||m.bytes!==a.bytes))throw new ErrorEnsayo(409,'El esquema declarado no coincide con el manifiesto.');}}
  return {seleccion,base,producto,board,project,rules,archivos,cad,proyectoCompleto:Boolean(producto||importados),boardHash:seleccion.boardHash,rulesHash,isSampleData:Boolean(base?.isSampleData||producto?.isSampleData)};
}
export async function verificarOriginales(f:FuenteEnsayo){
  for(const a of f.archivos)if(sha(await leerSeguro(path.join(f.cad,a.nombre)))!==a.sha256)throw new ErrorEnsayo(409,'Cambió el proyecto fuente durante el ensayo. La evidencia necesita revisión.');
  if(f.base){
    const dir=dirCorrida(f.base.runId);
    for(const [nombre,a] of [[PCBQA_RUN_FILES.board,f.base.inputs.board],[PCBQA_RUN_FILES.project,f.base.inputs.project],[PCBQA_RUN_FILES.rules,f.base.inputs.customRules]] as const)if(a&&sha(await leerSeguro(path.join(dir,nombre)))!==a.sha256)throw new ErrorEnsayo(409,'La corrida original cambió durante la comprobación.');
  }
}
