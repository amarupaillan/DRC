import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, readdir, open, unlink } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { stateDir } from '@/server/state';
import { PeticionDiseno, SesionDiseno, detectarFamilia, camposPendientes, PREGUNTAS_DISENO, CAMPOS_DISENO, type PlanDiseno } from '@/huecos/contexto/diseno';
import { bloquesParaFamilia, hashDiseno, prepararPaqueteDiseno, recuperarConocimientoDiseno, requisitosHash } from '@/huecos/contexto/conocimiento-diseno';
import { buscarCredencial } from '@/huecos/contexto/paquete';
import { construirRevisionDiseno } from '../laboratorio/servicio';
import { responderDiseno, estadoModeloDiseno, type SalidaDiseno } from './modelo';

const root = () => path.join(stateDir(),'disenos');
const dir = (id:string) => path.join(root(),z.string().uuid().parse(id));
async function leer(id:string) { return SesionDiseno.parse(JSON.parse(await readFile(path.join(dir(id),'sesion.json'),'utf8'))); }
async function guardar(s:SesionDiseno) {
  s.actualizada = new Date().toISOString();
  const target = path.join(dir(s.id),'sesion.json');
  await writeFile(`${target}.tmp`,JSON.stringify(SesionDiseno.parse(s),null,2)); await rename(`${target}.tmp`,target);
}
function mensaje(s:SesionDiseno,rol:'usuario'|'agente'|'sistema',texto:string,origen:string) {
  const m={id:randomUUID(),rol,texto,fecha:new Date().toISOString(),origen};s.mensajes.push(m);return m;
}
const desconocido = (v:string) => /^(no s[eé](?:,? recomi[eé]ndame)?|todav[ií]a no lo s[eé]|no lo s[eé])\.?$/i.test(v.trim());
function registrar(s:SesionDiseno,campo:keyof typeof CAMPOS_DISENO,valor:string,mensajeId:string) {
  const dato={campo,valor:desconocido(valor)?null:valor,origen:desconocido(valor)?'pendiente' as const:'usuario' as const,mensajeId};
  s.requisitos=[...s.requisitos.filter(r=>r.campo!==campo),dato];
}
function validarSalida(s:SesionDiseno,output:SalidaDiseno,paquete:ReturnType<typeof prepararPaqueteDiseno>) {
  if (s.familia !== 'otro' && output.familia !== s.familia) throw Error('El agente intentó cambiar la familia del pedido. Revisa la idea.');
  const ids=new Set(paquete.fuentes.map(f=>f.id));
  if (output.fuentes.some(f=>!ids.has(f))) throw Error('El agente citó una fuente que no recibió.');
  const permitidos=new Set(paquete.bloquesPermitidos.map(b=>b.id));
  if (new Set(output.bloques).size !== output.bloques.length || output.bloques.some(b=>!permitidos.has(b))) throw Error('El agente propuso un bloque no disponible en su contexto.');
  for (const e of output.extraidos) {
    const m=s.mensajes.find(m=>m.id===e.mensajeId && m.rol==='usuario');
    if (!m || !m.texto.includes(e.valor)) throw Error('Un requisito extraído no cita texto literal de la persona.');
    if (!s.requisitos.some(r=>r.campo===e.campo)) registrar(s,e.campo,e.valor,e.mensajeId);
  }
  s.familia=output.familia;
  if (output.campo && !camposPendientes(s).includes(output.campo)) throw Error('El agente repitió una pregunta ya contestada.');
  if (/\b(placa|pcb)\s+(?:est[aá]\s+)?(?:aprobada|certificada|lista para fabricar)/i.test(output.mensaje)) throw Error('El agente declaró un resultado de ingeniería sin medición.');
}

async function crearPlan(s:SesionDiseno,seleccion:string[]):Promise<PlanDiseno> {
  const fuentes=await recuperarConocimientoDiseno(s);
  const permitidos=bloquesParaFamilia(s);
  if(permitidos.some(b=>!seleccion.includes(b.id)))throw Error('El agente omitió bloques necesarios de esta familia. No se generó una PCB.');
  const bloques=permitidos.filter(b=>seleccion.includes(b.id));
  const bloqueos:string[]=[];
  if (!bloques.length) bloqueos.push('No hay una familia ni bloques ejecutables para este pedido.');
  for (const b of bloques) {
    if (!b.construible) bloqueos.push(`Falta el bloque ejecutable y verificado: ${b.nombre}.`);
    if (b.fuentes.some(id=>!fuentes.some(f=>f.id===id))) bloqueos.push(`Falta evidencia para ${b.nombre}.`);
  }
  if (camposPendientes(s).length) bloqueos.push('Faltan decisiones de la entrevista antes de construir.');
  if (s.requisitos.some(r=>r.valor===null)) bloqueos.push('Hay decisiones desconocidas: todavía falta una recomendación técnica respaldada y revisable.');
  if (s.familia==='divisor' && (!s.fichaTecnica || !s.cargaEsfuerzo)) bloqueos.push('Falta derivar o proporcionar una ficha eléctrica y un perfil de carga con sus fuentes. No se heredan valores del ejemplo.');
  if (s.familia==='divisor' && s.requisitos.some(r=>r.campo==='conectores' && r.valor && !/VIN.*VOUT.*GND/i.test(r.valor))) bloqueos.push('El generador del divisor solo implementa pads VIN/VOUT/GND; faltan herramientas para los conectores pedidos.');
  if (s.familia==='divisor' && s.requisitos.some(r=>r.campo==='dimensiones' && r.valor && !/60\s*[x×]\s*8|flexible/i.test(r.valor))) bloqueos.push('El generador del divisor solo implementa un contorno fijo de 60 × 8 mm.');
  const payload={familia:s.familia,requisitosHash:requisitosHash(s),bloques,fuentes,ficha:s.fichaTecnica,cargaEsfuerzo:s.cargaEsfuerzo};
  return {id:randomUUID(),hash:hashDiseno(JSON.stringify(payload)),...payload,bloqueos,
    pruebas:[{nombre:'ERC, DRC, paridad y netlist',estado:bloqueos.length?'not_executed':'disponible',motivo:bloqueos.length?'Aún no hay una PCB construible.':'Disponible sobre el CAD generado.'},
      {nombre:'Prueba eléctrica y carga',estado:!bloqueos.length && s.familia==='divisor'?'disponible':'not_executed',motivo:s.familia==='divisor'?'Modelo resistivo DC; requiere ficha confirmada.':'Faltan modelos y criterios específicos de los bloques elegidos.'},
      {nombre:'Pruebas de hardware y radio',estado:'not_executed',motivo:'Requieren placa física, instrumentos y protocolo.'}],
    requiresHumanApproval:true,creado:new Date().toISOString(),modelo:'gpt-6.1-sol · high',estado:bloqueos.length?'bloqueado':'propuesto'};
}

async function turno(s:SesionDiseno) {
  s.error=null;s.pregunta=null;
  s.fuentes=await recuperarConocimientoDiseno(s);
  const paquete=prepararPaqueteDiseno(s,s.fuentes);
  await writeFile(path.join(dir(s.id),`contexto-${s.revision}.json`),JSON.stringify(paquete,null,2));
  try {
    const {salida,registro}=await responderDiseno(paquete);
    const candidate=structuredClone(s);validarSalida(candidate,salida,paquete);
    const fuenteIds=new Set(paquete.fuentes.map(f=>f.id));
    for(const propuesta of salida.propuestas){
      if(propuesta.fuentes.some(id=>!fuenteIds.has(id)))throw Error('Una recomendación cita evidencia que el agente no recibió.');
      if(candidate.requisitos.some(r=>r.campo===propuesta.campo && r.valor!==null))throw Error('El agente intentó sustituir una decisión ya confirmada.');
      const textoFuente=paquete.fuentes.filter(f=>propuesta.fuentes.includes(f.id)).map(f=>f.extracto).join('\n');
      const cifras=propuesta.valor.match(/\d+(?:[.,]\d+)?/g)??[];
      if(cifras.some(c=>!textoFuente.includes(c)))throw Error('La recomendación contiene una cifra sin respaldo en su fuente.');
    }
    candidate.propuestas=salida.propuestas.map(p=>({...p,id:randomUUID()}));Object.assign(s,candidate);
    await writeFile(path.join(dir(s.id),`agente-${s.revision}.json`),JSON.stringify({salida,registro},null,2));
    mensaje(s,'agente',salida.mensaje,'VibeProxy · gpt-6.1-sol · high');
    if (salida.campo) {
      s.pregunta={...PREGUNTAS_DISENO[salida.campo],texto:salida.mensaje,opciones:salida.opciones};s.estado='aclarando';
    } else {
      s.plan=await crearPlan(s,salida.bloques);s.fuentes=s.plan.fuentes;s.estado=s.plan.estado==='bloqueado'?'bloqueado':'plan_propuesto';
      await writeFile(path.join(dir(s.id),`plan-${s.plan.id}.json`),JSON.stringify(s.plan,null,2),{flag:'wx'});
    }
  } catch(e) {
    s.error=(e as Error).message;
    const estado=await estadoModeloDiseno();s.estado=estado.disponible?'error_agente':'sin_conectar';
  }
}

export async function listarDisenos() {
  await mkdir(root(),{recursive:true});
  const ids=(await readdir(root())).filter(id=>z.string().uuid().safeParse(id).success);
  const sesiones=(await Promise.all(ids.map(id=>leer(id).catch(()=>null)))).filter((s):s is SesionDiseno=>s!==null);
  return sesiones.sort((a,b)=>b.actualizada.localeCompare(a.actualizada)).slice(0,100).map(s=>({id:s.id,idea:s.idea,estado:s.estado,actualizada:s.actualizada}));
}
export async function detalleDiseno(id:string) { return leer(id); }
export async function conexionDiseno() { return estadoModeloDiseno(); }
export async function actuarDiseno(raw:unknown) {
  const p=PeticionDiseno.parse(raw);
  if (buscarCredencial(JSON.stringify(p)) || /\(\s*kicad_(?:pcb|sch)\b/i.test(JSON.stringify(p))) throw Error('No incluyas credenciales ni archivos CAD completos en la conversación.');
  await mkdir(root(),{recursive:true});
  let s:SesionDiseno;
  if (p.accion==='iniciar') {
    const id=randomUUID(),fecha=new Date().toISOString();await mkdir(dir(id));
    s={version:'pcbqa.diseno-local.v1',id,creada:fecha,actualizada:fecha,revision:0,idea:p.idea,familia:detectarFamilia(p.idea),estado:'aclarando',mensajes:[],requisitos:[],pregunta:null,plan:null,revisionCad:null,fichaTecnica:null,cargaEsfuerzo:null,fuentes:[],error:null,aprobacion:null,propuestas:[]};
    mensaje(s,'usuario',p.idea,'persona');await guardar(s);
  } else s=await leer(p.id);
  const lockPath=path.join(dir(s.id),'.lock');const lock=await open(lockPath,'wx').catch(()=>{throw Error('La sesión está procesando otro turno.');});
  try {
    s=await leer(s.id);
    if (p.accion!=='iniciar' && p.revision!==s.revision) throw Error('La sesión cambió en otra pestaña. Recarga antes de continuar.');
    if (s.mensajes.length>=94) throw Error('La sesión alcanzó el límite de mensajes. Crea una nueva idea.');
    await mkdir(path.join(dir(s.id),'historial'),{recursive:true});
    await writeFile(path.join(dir(s.id),'historial',`${s.revision}.json`),JSON.stringify(s,null,2),{flag:'wx'}).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='EEXIST')throw e;});
    s.revision++;
    if (p.accion==='construir') {
      const plan=s.plan;
      if (!plan || plan.estado!=='propuesto' || plan.id!==p.planId || plan.hash!==p.planHash || plan.requisitosHash!==requisitosHash(s) || !plan.ficha || !plan.cargaEsfuerzo || plan.familia!=='divisor' || plan.bloqueos.length) throw Error('No hay un plan vigente, aprobado y construible para este producto.');
      const fuentes=await recuperarConocimientoDiseno(s);
      if (plan.fuentes.some(f=>!fuentes.some(actual=>actual.id===f.id && actual.sha256===f.sha256))) throw Error('Las fuentes cambiaron. Prepara un plan actualizado antes de construir.');
      s.aprobacion={planId:plan.id,planHash:plan.hash,requisitosHash:plan.requisitosHash,fecha:new Date().toISOString()};
      await guardar(s);
      const r=await construirRevisionDiseno(s.idea,plan.ficha,plan.cargaEsfuerzo,{sesionId:s.id,planId:plan.id,planHash:plan.hash,requisitosHash:plan.requisitosHash,aprobacion:s.aprobacion.fecha});
      s.revisionCad=r.id;s.estado=r.boardHash?'artefactos':'bloqueado';
      mensaje(s,'sistema',r.boardHash?'Archivos del divisor generados desde el plan aprobado. Falta ejecutar las pruebas.':'La herramienta no pudo crear el CAD; consulta la revisión y su evidencia.','herramienta local');
    } else {
      if(p.accion==='aceptar'){
        const propuesta=s.propuestas.find(x=>x.id===p.propuestaId);
        if(!propuesta)throw Error('La recomendación ya no está vigente.');
        const m=mensaje(s,'usuario',`Acepto esta recomendación: ${propuesta.valor}`,'aceptación explícita de recomendación');
        registrar(s,propuesta.campo,propuesta.valor,m.id);
      }
      if (p.accion==='responder' || p.accion==='editar') {
        if (p.accion==='responder' && p.campo!==s.pregunta?.campo) throw Error('La respuesta no corresponde a la pregunta vigente.');
        const m=mensaje(s,'usuario',p.respuesta,'persona');registrar(s,p.campo,p.respuesta,m.id);
      }
      if (p.accion==='tecnica') {s.fichaTecnica=p.ficha;s.cargaEsfuerzo=p.cargaEsfuerzo;mensaje(s,'sistema','La persona actualizó la ficha técnica. Hay que preparar un plan nuevo.','persona');}
      s.plan=null;s.aprobacion=null;s.revisionCad=null;
      await turno(s);
    }
    await guardar(s);return s;
  } catch(e) {s.error=(e as Error).message;await guardar(s);throw e;}
  finally {await lock.close();await unlink(lockPath);}
}
