import { randomUUID,createHash } from 'node:crypto';
import { mkdir,readFile,writeFile,rename,open,unlink } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { stateDir } from '@/server/state';
import { ALCANCE_CICLO,EstadoCiclo,VERSION_CICLO,prepararPaqueteCiclo,validarDecisionCiclo,type AutorizacionCiclo } from '@/huecos/contexto/ciclo-producto';
import { evidenciaProducto } from '@/huecos/contexto/evidencia-producto';
import { decidirReparacionProducto, etiquetaModeloDiseno } from './modelo';
import { detalleProducto,proponerReparacionProducto,aplicarReparacionProducto,recomprobarProducto } from './producto/servicio';

const directorio=(id:string)=>path.join(stateDir(),'ciclos-producto',z.string().uuid().parse(id));
const sha=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export async function detenerCicloProducto(id:string){
  const dir=directorio(id),c=EstadoCiclo.parse(JSON.parse(await readFile(path.join(dir,'ciclo.json'),'utf8')));
  if(c.estado==='en_curso')await writeFile(path.join(dir,'detener.json'),JSON.stringify({fecha:new Date().toISOString(),origen:'persona'}));
  return c;
}

/** El LLM no recibe archivos: cada turno usa exclusivamente el paquete validado del hueco 5. */
export async function ejecutarCicloProducto(origen:string,aprobacion:{aprobada:true;boardHash:string;version:typeof VERSION_CICLO;fecha?:string},progreso:(c:EstadoCiclo)=>Promise<void>=async()=>{}){
  const base=(await detalleProducto(origen)).revision;
  if(aprobacion.aprobada!==true||aprobacion.version!==VERSION_CICLO||!base.boardHash||base.boardHash!==aprobacion.boardHash||base.construccion.tipo!=='producto')throw Error('Falta autorización vigente del alcance automático para esta PCB.');
  const id=randomUUID(),fecha=new Date().toISOString(),dir=directorio(id);
  await mkdir(dir,{recursive:true});
  const lockPath=path.join(stateDir(),'productos',origen,'.ciclo.lock'),lock=await open(lockPath,'wx').catch(()=>{throw Error('Esta revisión ya tiene un ciclo activo.');});
  const autorizacion:AutorizacionCiclo={id,version:VERSION_CICLO,fecha:aprobacion.fecha??fecha,tipo:base.isSampleData?'ensayo_de_desarrollo':'humana',revisionOrigen:origen,boardHash:base.boardHash,planHash:base.planHash,requisitosHash:base.requisitosHash};
  const c:EstadoCiclo={id,version:VERSION_CICLO,autorizacion,revisionActual:origen,estado:'en_curso',etapa:'inicio',detalle:'Autorización inicial registrada; se conservan todas las candidatas y evidencias.',creada:fecha,actualizada:fecha,intentos:0,isSampleData:base.isSampleData,eventos:[],decisiones:[]};
  const linaje=[origen],revisiones=new Set([origen]),vistas=new Set<string>();let operador:string|null=null;
  async function registrar(etapa:string,detalle:string,origenEvento='plataforma'){
    c.etapa=etapa;c.detalle=detalle;c.actualizada=new Date().toISOString();c.eventos.push({fecha:c.actualizada,origen:origenEvento,etapa,detalle,revisionId:c.revisionActual});
    const raw=JSON.stringify(EstadoCiclo.parse(c),null,2);
    await writeFile(path.join(dir,'ciclo.tmp'),raw);await rename(path.join(dir,'ciclo.tmp'),path.join(dir,'ciclo.json'));
    for(const rev of revisiones){const target=path.join(stateDir(),'productos',rev,'ciclo-producto');await writeFile(`${target}.tmp`,raw);await rename(`${target}.tmp`,`${target}.json`);}
    await progreso(structuredClone(c));
  }
  const cerrar=async(estado:EstadoCiclo['estado'],detalle:string)=>{c.estado=estado;await registrar(estado,detalle);};
  try{
    await registrar('inicio',c.detalle);
    let d=await detalleProducto(c.revisionActual);
    if(!d.run||!d.ercRun||!d.inspeccion){
      await registrar('recomprobar','Recuperando el proyecto completo y midiendo la base antes de proponer.','KiCad');
      const r=await recomprobarProducto(c.revisionActual,async etapa=>registrar(etapa,`Comprobación de la base: ${etapa}.`,'KiCad'));
      if(r.error)throw Error(r.error);
      c.revisionActual=r.id;linaje.push(r.id);revisiones.add(r.id);d=await detalleProducto(r.id);
      await registrar('base_medida','Base comprobada en una revisión nueva, sin modificar la PCB.','KiCad');
    }
    while(c.estado==='en_curso'){
      if(await readFile(path.join(dir,'detener.json'),'utf8').catch(()=>null)){await cerrar('detenido','Detenido por la persona después de terminar la operación actual.');break;}
      if(d.cierre.sinHallazgosCad){await cerrar('cerrado_cad','DRC y ERC sin entradas, paridad y topología completadas e inspección CAD sin observaciones de revisión. Las pruebas físicas siguen pendientes.');break;}
      if(c.intentos>=ALCANCE_CICLO.maxIntentos||Date.now()-Date.parse(fecha)>12*60*1000){await cerrar('limite','Se alcanzó el límite autorizado. Se conserva la última revisión incorporada y los pendientes.');break;}
      if(!d.run||!d.ercRun||!['findings','no_findings'].includes(d.run.result)||!['findings','no_findings'].includes(d.ercRun.result)||Object.values(d.revision.fases).some(f=>f.estado==='tool_error'))throw Error('Hay una herramienta incompleta; no se intenta reparar un resultado inválido.');
      const p=await proponerReparacionProducto(c.revisionActual);
      if(!p){await cerrar('sin_operador','Los pendientes medidos no tienen un operador compatible. Se conserva el diseño y la evidencia; hace falta ampliar las capacidades de reparación.');break;}
      if(operador&&p.operadorHash!==operador)throw Error('El operador cambió durante el ciclo. Se requiere revisar el alcance actualizado.');operador=p.operadorHash;
      const firma=sha([p.boardHash,p.operacion]);if(vistas.has(firma)){await cerrar('sin_mejora','Se repitió la misma placa y operación. Se detiene para evitar un bucle sin progreso.');break;}vistas.add(firma);
      const intento=c.intentos+1,paquete=prepararPaqueteCiclo(await evidenciaProducto(c.revisionActual),p,autorizacion,intento,linaje);
      await writeFile(path.join(dir,`contexto-${intento}.json`),JSON.stringify(paquete,null,2),{flag:'wx'});
      await registrar('agente',`Intento ${intento}/${ALCANCE_CICLO.maxIntentos}: el agente evalúa «${p.titulo}».`,etiquetaModeloDiseno());
      const respuesta=await decidirReparacionProducto(paquete);
      await writeFile(path.join(dir,`agente-${intento}.json`),JSON.stringify({...respuesta,contextoSha256:sha(paquete)},null,2),{flag:'wx'});
      validarDecisionCiclo(respuesta.salida,p);
      const decision={propuestaId:p.id,decision:respuesta.salida,modelo:respuesta.registro.modelo,responseId:respuesta.registro.responseId,revisionCandidata:null as string|null,resultado:'no_ejecutada'};
      c.decisiones.push(decision);
      if(respuesta.salida.accion==='detener'){await cerrar('detenido',`El agente se detuvo: ${respuesta.salida.motivo}`);break;}
      if(await readFile(path.join(dir,'detener.json'),'utf8').catch(()=>null)){await cerrar('detenido','Detenido por la persona antes de aplicar la propuesta.');break;}
      c.intentos=intento;
      await registrar('reparacion',respuesta.salida.motivo,`${etiquetaModeloDiseno()} · propuesta elegida`);
      const resultado=await aplicarReparacionProducto(c.revisionActual,p.id,p.hash,true,async etapa=>registrar(etapa,`Intento ${intento}: ${etapa}. La base permanece activa hasta comparar.`,'operador local · autorización inicial'),{autorizacion,intento});
      decision.revisionCandidata=resultado.resultado.revisionCandidata;decision.resultado=resultado.resultado.estado;
      if(decision.revisionCandidata)revisiones.add(decision.revisionCandidata);
      if(resultado.resultado.estado!=='objetivo_medido'){await cerrar(resultado.resultado.estado==='error'?'error':'sin_mejora',resultado.resultado.detalle);break;}
      c.revisionActual=resultado.revision.id;linaje.push(c.revisionActual);d=await detalleProducto(c.revisionActual);
      await registrar('incorporada','Objetivo medido sin las regresiones comprobadas. La revisión hija pasa a ser la base del siguiente turno.','comparación A → B');
    }
  }catch(e){await cerrar('error',(e as Error).message);}
  finally{await lock.close();await unlink(lockPath);}
  return {ciclo:c,revision:(await detalleProducto(c.revisionActual)).revision};
}
