import { ejecutarCicloProducto,detenerCicloProducto } from './ciclo';
import { VERSION_CICLO } from '@/huecos/contexto/ciclo-producto';
import { detalleProducto } from './producto/servicio';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, readdir, open, unlink } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { stateDir } from '@/server/state';
import { PeticionDiseno, SesionDiseno, detectarFamilia, camposPendientes, PREGUNTAS_DISENO, CAMPOS_DISENO, type PlanDiseno } from '@/huecos/contexto/diseno';
import { bloquesParaFamilia, hashDiseno, prepararPaqueteDiseno, recuperarConocimientoDiseno, requisitosHash } from '@/huecos/contexto/conocimiento-diseno';
import { buscarCredencial } from '@/huecos/contexto/paquete';
import { construirRevisionDiseno } from '../laboratorio/servicio';
import { responderDiseno, estadoModeloDiseno, etiquetaModeloDiseno, type SalidaDiseno } from './modelo';
import { crearProducto, ejecutarProducto,inspeccionarProducto,proponerReparacionProducto,aplicarReparacionProducto,recomprobarProducto } from './producto/servicio';
import { LIMITES_PRODUCTO, type ConstruccionDiseno } from '@/huecos/contexto/construccion';
import { evidenciaProducto } from '@/huecos/contexto/evidencia-producto';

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
async function compactarActividadRepetida(s:SesionDiseno){
  if(s.mensajes.length<88)return;
  const grupos:{mensaje:SesionDiseno['mensajes'][number];veces:number}[]=[];
  for(const m of s.mensajes){const ultimo=grupos.at(-1);if(m.rol==='sistema'&&ultimo?.mensaje.rol==='sistema'&&ultimo.mensaje.texto===m.texto&&ultimo.mensaje.origen===m.origen)ultimo.veces++;else grupos.push({mensaje:m,veces:1});}
  if(grupos.length===s.mensajes.length)return;
  const archivo=`mensajes-completos-${s.revision}.json`;
  await writeFile(path.join(dir(s.id),'historial',archivo),JSON.stringify(s.mensajes,null,2),{flag:'wx'}).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='EEXIST')throw e;});
  s.mensajes=grupos.map(({mensaje,veces})=>veces===1?mensaje:{...mensaje,texto:`${mensaje.texto}\nMismo resultado repetido ${veces} veces. Eventos completos conservados en el historial de esta sesión.`});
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
  let descartados=0;
  for (const e of output.extraidos) {
    const m=s.mensajes.find(m=>m.id===e.mensajeId && m.rol==='usuario');
    if (!m || !m.texto.includes(e.valor)) {
      // En un solo prompt no hay otro turno para corregir: la cita no literal se descarta y no entra al diseño.
      if (s.unSoloPrompt) { descartados++; continue; }
      throw Error('Un requisito extraído no cita texto literal de la persona.');
    }
    if (!s.requisitos.some(r=>r.campo===e.campo)) registrar(s,e.campo,e.valor,e.mensajeId);
  }
  if(descartados)mensaje(s,'sistema',`Se descartaron ${descartados} requisito(s) que el agente no citó literalmente del prompt. No entran al diseño.`,'validación del servidor');
  s.familia=output.familia;
  // Un campo amplio puede necesitar una aclaración (p. ej. USB o Bluetooth desde el teléfono).
  // No descartar toda la extracción válida solo porque ese campo ya tenía una respuesta inicial.
  if (/\b(placa|pcb)\s+(?:est[aá]\s+)?(?:aprobada|certificada|lista para fabricar)/i.test(output.mensaje)) throw Error('El agente declaró un resultado de ingeniería sin medición.');
}

/** Texto de la idea y de los requisitos, sin lo que la persona negó («sin cámara ni display»). */
function pedidoAfirmado(s:SesionDiseno){
  return [s.idea,...s.requisitos.map(r=>r.valor??'')].join(' . ').replace(/\b(?:sin|no\s+(?:quiero|necesita|lleva|incluye))\s+[^.,;]*/gi,' ');
}
/** Agujeros de montaje solo si el requisito de montaje los pide (tornillos o métrica). */
export function agujerosPedidos(s:SesionDiseno):{diametroMm:number;margenMm:number}|null{
  const montaje=s.requisitos.find(r=>r.campo==='montaje')?.valor??'';
  if(!/tornillo|agujero|separador|\bM\s?(?:2[.,]5|3)\b/i.test(montaje))return null;
  return /\bM\s?3\b/i.test(montaje)&&!/\bM\s?2[.,]5\b/i.test(montaje)?{diametroMm:3.2,margenMm:3.5}:{diametroMm:2.7,margenMm:3.5};
}
/** Bloques de la CM4 IO para «Preparar primer diseño»: base de energía y lo que el pedido nombra sin negarlo. */
export function bloquesRaspberryPedidos(s:SesionDiseno){
  const t=pedidoAfirmado(s),ids=new Set(['modulo','entrada-dc','entrada-12v','fuente']);
  if(/ethernet|\bred\b|\brj-?45\b/i.test(t))ids.add('ethernet');
  if(/\busb\b/i.test(t))ids.add('usb-hub');
  if(/hdmi|monitor/i.test(t))ids.add('hdmi');
  if(/gpio/i.test(t))ids.add('gpio40');
  // U18 (RT9742, bloque ic-rt9742ggj5) conmuta SD_PWR: va con la ranura microSD (knowledge/diseno/referencias/cm4io/bloques.json).
  if(/micro\s?sd|tarjeta\s+sd/i.test(t)){ids.add('microsd');ids.add('ic-rt9742ggj5');}
  if(/pcie|nvme|m\.2/i.test(t)){ids.add('pcie');ids.add('pasivos-pcie');}
  if(/c[aá]mara|\bcsi\b|\bdsi\b|mipi|display/i.test(t))ids.add('mipi');
  if(/\brtc\b|reloj/i.test(t))ids.add('rtc');
  if(/ventilador/i.test(t)){ids.add('ventilador');ids.add('ic-emc2301-1-aczl-tr');}
  return ids;
}

async function crearPlan(s:SesionDiseno,seleccion:string[]):Promise<PlanDiseno> {
  const fuentes=await recuperarConocimientoDiseno(s);
  const permitidos=bloquesParaFamilia(s,fuentes);
  if(s.familia!=='raspberry'&&permitidos.some(b=>!seleccion.includes(b.id)))throw Error('El agente omitió bloques necesarios de esta familia. No se generó una PCB.');
  if(seleccion.some(id=>!permitidos.some(b=>b.id===id)))throw Error('El plan solicita un bloque fuera del catálogo recuperado.');
  const bloques=permitidos.filter(b=>seleccion.includes(b.id));
  const bloqueos:string[]=[];
  const limitaciones:string[]=[];
  let construccion:ConstruccionDiseno|null=null;
  if (!bloques.length) bloqueos.push('No hay una familia ni bloques ejecutables para este pedido.');
  for (const b of bloques) {
    if (!b.construible) bloqueos.push(`Falta el bloque ejecutable y verificado: ${b.nombre}.`);
    if (b.fuentes.some(id=>!fuentes.some(f=>f.id===id))) bloqueos.push(`Falta evidencia para ${b.nombre}.`);
  }
  if(['gps','temperatura'].includes(s.familia)){
    const valor=(campo:string)=>s.requisitos.find(r=>r.campo===campo)?.valor??'';
    const medidas=valor('dimensiones').match(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?\b/i);
    const factor=medidas?.[3]?.toLowerCase()==='cm'?10:1;
    const ancho=medidas?Number(medidas[1].replace(',','.'))*factor:s.familia==='gps'?85:70;
    const alto=medidas?Number(medidas[2].replace(',','.'))*factor:s.familia==='gps'?55:50;
    if(ancho<(s.familia==='gps'?85:70)||alto<50||ancho>200||alto>150)bloqueos.push('La envolvente no es compatible con esta receta. Hace falta otro layout antes de construir.');
    else construccion={tipo:'producto',receta:s.familia==='gps'?'gps-usb':'temperatura-usb',anchoMm:ancho,altoMm:alto,controlExterno:s.familia==='temperatura'&&/termostato|controlar|control.*equipo/i.test(s.idea+' '+valor('control')+' '+valor('funcion'))&&!/solo medir|sin control/i.test(valor('control')+' '+valor('funcion')),descripcion:s.idea};
    if(valor('energia')&&!/usb|flexible/i.test(valor('energia')))bloqueos.push('El constructor actual se alimenta por USB. Falta resolver la fuente de energía solicitada; no se sustituye tu requisito.');
    const antena=valor('antena');
    // «Puede ser externa» permite una ubicación; no exige un conector RF externo.
    const antenaFlexible=/^(?:puede|podr[ií]a)\s+ser\s+externa[.!]?$/i.test(antena.trim());
    if(s.familia==='gps'&&/externa/i.test(antena)&&!antenaFlexible&&!/dentro|interna|integrada/i.test(antena))bloqueos.push('Esta receta utiliza la antena integrada del SAM-M8Q. Falta un bloque para la antena externa solicitada.');
    if(s.familia==='gps'&&antenaFlexible)limitaciones.push('Indicaste que la antena puede ser externa, sin exigirlo. Este candidato propone la antena integrada del SAM-M8Q; revisa esta elección antes de aprobar.');
    const restricciones=[s.idea,...s.requisitos.map(r=>r.valor??'')].join(' ').replace(/sin\s+(?:una?\s+)?bater[ií]a|no\s+(?:quiero|necesita|lleva|incluye)\s+bater[ií]a/gi,'');
    if(/bater[ií]a|solar|(?:12|24)\s*v(?:oltios)?\b|(?:220|230|110)\s*v\b/i.test(restricciones)&&!bloqueos.some(b=>b.includes('energía')))bloqueos.push('El pedido incluye una etapa de energía que esta receta USB no implementa. Debe añadirse antes de construir este producto.');
    if(/celular|\blte\b|\b4g\b|\b5g\b|antirrobo|consultar.*a distancia|ubicaci[oó]n.*a distancia|localiz.*remot|fuera.*alcance/i.test(restricciones))bloqueos.push('Falta comunicación remota: el hardware USB/Bluetooth no permite localizar una bicicleta fuera del alcance del teléfono.');
    if(s.familia==='gps'&&/antena\s+externa/i.test(s.idea))bloqueos.push('La antena externa solicitada requiere otra receta de GNSS y RF.');
    if(/pantalla|\boled\b|display/i.test(valor('interfaz'))&&!/tel[eé]fono/i.test(valor('interfaz')))bloqueos.push('La pantalla solicitada todavía no tiene un constructor conectado.');
    if(/(?:micro\s?sd|tarjeta\s+sd)/i.test(restricciones))bloqueos.push('La ranura de tarjeta solicitada requiere un bloque de almacenamiento que esta receta no incorpora.');
    // La preposición «a» en «USB a la placa» no es el tipo USB-A.
    if(/\busb(?:-\s*[ab]\b|\s+tipo\s+[ab]\b|\s+[ab]\b(?!\s+(?:la|las|los|un|una|mi|tu|su)\b))|\bmicro[-\s]*usb\b/i.test(valor('conectores')))bloqueos.push('La receta utiliza el USB-C del XIAO. No implementa el tipo de conector solicitado.');
    limitaciones.push(...LIMITES_PRODUCTO,`Propuesta: ${ancho} × ${alto} mm; ${medidas?'medidas tomadas del requisito de envolvente':'envolvente provisional del constructor, pendiente de encaje real'}.`,
      'USB-C y regulación de 3.3 V pertenecen al XIAO montado. No incluye batería ni etapa para alimentar cargas.',
      'Conectores, valores de desacoplo y arquitectura se aceptan al aprobar este plan; no se atribuyen a decisiones previas del usuario.');
    if(camposPendientes(s).length)limitaciones.push(`Decisiones aún abiertas: ${camposPendientes(s).map(c=>CAMPOS_DISENO[c]).join(', ')}. El CAD será un candidato preliminar.`);
    if(s.requisitos.some(r=>r.valor===null))limitaciones.push('Los datos desconocidos siguen pendientes; las hipótesis del prototipo se muestran antes de construir.');
  }else if(s.familia==='raspberry'){
    if(!bloques.some(b=>b.id==='modulo'))bloqueos.push('Una portadora de Compute Module requiere el bloque modulo.');
    // El conector J19 (jack) vive en entrada-dc; entrada-12v y fuente no lo traen.
    const energia=s.requisitos.find(r=>r.campo==='energia')?.valor??'';
    if(/jack|12\s*v/i.test(energia)&&!bloques.some(b=>b.id==='entrada-dc'))bloqueos.push('Pediste 12 V por jack, pero el plan no incluye el bloque entrada-dc, que trae el jack J19. Agrégalo antes de construir.');
    const agujerosMontaje=agujerosPedidos(s);
    construccion={tipo:'referencia',fuente:/cm5/i.test(s.idea)?'cm5io':'cm4io',bloques:bloques.map(b=>b.id),anchoMm:140,altoMm:90,...(agujerosMontaje?{agujerosMontaje}:{})};
    limitaciones.push(...LIMITES_PRODUCTO,'Portadora preliminar de 140 × 90 mm. El compositor conserva bloques de una sola referencia.','Sin esquema por composición ni ruteo garantizado entre bloques. Las interfaces rápidas requieren revisión específica.');
    if(agujerosMontaje)limitaciones.push(`4 agujeros de montaje sin metalizar de ${agujerosMontaje.diametroMm} mm a ${agujerosMontaje.margenMm} mm de cada borde, tomados de tu requisito de montaje. Si un conector los pisa, el compositor lo desplaza y lo avisa.`);
  }else{
    if(camposPendientes(s).length)bloqueos.push('Faltan decisiones de la entrevista antes de construir.');
    if(s.requisitos.some(r=>r.valor===null))bloqueos.push('Hay decisiones desconocidas: falta una recomendación técnica respaldada.');
  }
  if (s.familia==='divisor' && (!s.fichaTecnica || !s.cargaEsfuerzo)) bloqueos.push('Falta derivar o proporcionar una ficha eléctrica y un perfil de carga con sus fuentes. No se heredan valores del ejemplo.');
  if (s.familia==='divisor' && s.requisitos.some(r=>r.campo==='conectores' && r.valor && !/VIN.*VOUT.*GND/i.test(r.valor))) bloqueos.push('El generador del divisor solo implementa pads VIN/VOUT/GND; faltan herramientas para los conectores pedidos.');
  if (s.familia==='divisor' && s.requisitos.some(r=>r.campo==='dimensiones' && r.valor && !/60\s*[x×]\s*8|flexible/i.test(r.valor))) bloqueos.push('El generador del divisor solo implementa un contorno fijo de 60 × 8 mm.');
  const payload={...(construccion?.tipo==='producto'?{automatizacion:VERSION_CICLO}:{}),familia:s.familia,requisitosHash:requisitosHash(s),bloques,fuentes,ficha:s.fichaTecnica,cargaEsfuerzo:s.cargaEsfuerzo,construccion,limitaciones};
  return {id:randomUUID(),hash:hashDiseno(JSON.stringify(payload)),...payload,bloqueos,
    pruebas:[{nombre:'DRC de KiCad',estado:bloqueos.length?'not_executed':'disponible',motivo:bloqueos.length?'Aún no hay una PCB construible.':'Disponible sobre el CAD generado; los hallazgos conservan su evidencia.'},
      {nombre:'ERC y paridad esquema–PCB',estado:bloqueos.length||construccion?.tipo==='referencia'?'not_executed':'disponible',motivo:construccion?.tipo==='referencia'?'El compositor Raspberry todavía no genera esquema.':'Disponible si el constructor entrega esquema y PCB.'},
      {nombre:'Rangos nominales y topología',estado:!bloqueos.length&&construccion?.tipo==='producto'?'disponible':'not_executed',motivo:'Comprobación estática con fuentes; no es simulación bajo carga.'},
      {nombre:'Prueba eléctrica y carga',estado:!bloqueos.length && s.familia==='divisor'?'disponible':'not_executed',motivo:s.familia==='divisor'?'Modelo resistivo DC; requiere ficha confirmada.':'Faltan modelos y criterios específicos. Markov no simula la física del producto.'},
      {nombre:'Pruebas de hardware y radio',estado:'not_executed',motivo:'Requieren placa física, instrumentos y protocolo.'}],
    requiresHumanApproval:true,creado:new Date().toISOString(),modelo:etiquetaModeloDiseno(),estado:bloqueos.length?'bloqueado':'propuesto'};
}

async function prepararPlanActual(s:SesionDiseno){
  const fuentes=await recuperarConocimientoDiseno(s);
  let seleccion=bloquesParaFamilia(s,fuentes).map(b=>b.id);
  if(s.familia==='raspberry'){const pedidos=bloquesRaspberryPedidos(s);seleccion=seleccion.filter(id=>pedidos.has(id));}
  return crearPlan(s,seleccion);
}

async function turno(s:SesionDiseno) {
  s.error=null;s.pregunta=null;
  s.fuentes=await recuperarConocimientoDiseno(s);
  const paquete=prepararPaqueteDiseno(s,s.fuentes,await evidenciaProducto(s.productoId??s.evidenciaProductoId));
  await writeFile(path.join(dir(s.id),`contexto-${s.revision}.json`),JSON.stringify(paquete,null,2));
  try {
    const {salida,registro}=await responderDiseno(paquete);
    const candidate=structuredClone(s);validarSalida(candidate,salida,paquete);
    const fuenteIds=new Set(paquete.fuentes.map(f=>f.id));
    const validas:typeof salida.propuestas=[];
    for(const propuesta of salida.propuestas){
      // Una recomendación puede precisar una respuesta amplia. Se conserva aparte del requisito:
      // solo la acción humana «aceptar» cambia el dato confirmado.
      const textoFuente=paquete.fuentes.filter(f=>propuesta.fuentes.includes(f.id)).map(f=>f.extracto).join('\n');
      const cifras=propuesta.valor.match(/\d+(?:[.,]\d+)?/g)??[];
      const motivo=propuesta.fuentes.some(id=>!fuenteIds.has(id))?'Una recomendación cita evidencia que el agente no recibió.'
        :cifras.some(c=>!textoFuente.includes(c))?'La recomendación contiene una cifra sin respaldo en su fuente.':null;
      if(!motivo){validas.push(propuesta);continue;}
      // En un solo prompt nadie acepta recomendaciones: la que no tiene respaldo se descarta y se anota.
      if(!s.unSoloPrompt)throw Error(motivo);
      mensaje(candidate,'sistema',`Se descartó una recomendación del agente: ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}`,'validación del servidor');
    }
    candidate.propuestas=validas.map(p=>({...p,id:randomUUID()}));Object.assign(s,candidate);
    await writeFile(path.join(dir(s.id),`agente-${s.revision}.json`),JSON.stringify({salida,registro},null,2));
    mensaje(s,'agente',salida.mensaje,registro.proveedor==='claude-code'?`Claude Code local · ${registro.modelo} · ${registro.esfuerzo}`:`VibeProxy · ${registro.modelo} · ${registro.esfuerzo}`);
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
export async function contextoDiseno(id:string){
  const s=await leer(id),fuentes=await recuperarConocimientoDiseno(s);
  return prepararPaqueteDiseno(s,fuentes,await evidenciaProducto(s.productoId??s.evidenciaProductoId));
}
export async function conexionDiseno() { return estadoModeloDiseno(); }
/** Anota un mensaje de sistema en una sesión sin turno activo (con el mismo candado). */
async function anotar(id:string,texto:string,origen:string){
  const lockPath=path.join(dir(id),'.lock');const lock=await open(lockPath,'wx').catch(()=>{throw Error('La sesión está procesando otro turno.');});
  try{const s=await leer(id);mensaje(s,'sistema',texto,origen);await guardar(s);return s;}finally{await lock.close();await unlink(lockPath);}
}

/**
 * Crea una PCB a partir de un solo prompt. Recorre las mismas acciones que la interfaz paso a paso:
 * iniciar (el agente extrae requisitos literales del prompt) → preparar (plan del catálogo con las
 * decisiones abiertas como hipótesis) → construir (solo si la persona lo autorizó en la petición y el
 * plan no tiene bloqueos). Los motores deciden el resultado; nada se declara aprobado.
 */
export async function crearDesdePrompt(idea:string,autorizarConstruccion:boolean){
  let s=await actuarDiseno({accion:'iniciar',idea,unSoloPrompt:true});
  const fallaAgente=s.error;
  s=await anotar(s.id,fallaAgente
    ?`Modo un solo prompt. El agente no respondió (${fallaAgente}); el plan se prepara solo con el catálogo y el texto del prompt.`
    :'Modo un solo prompt: no se harán más preguntas. Las decisiones que el prompt no define quedan como hipótesis visibles del plan.','plataforma · un solo prompt');
  s=await actuarDiseno({accion:'preparar',id:s.id,revision:s.revision});
  if(!s.plan||s.plan.estado!=='propuesto'||s.plan.bloqueos.length)return s;
  if(!autorizarConstruccion){
    return anotar(s.id,'Plan listo sin bloqueos. Falta tu aprobación para generar el CAD y medirlo.','plataforma · un solo prompt');
  }
  s=await anotar(s.id,'La persona autorizó en el prompt construir y medir este plan si quedaba sin bloqueos. Se registra como aprobación del plan vigente.','persona · autorización en el prompt');
  return actuarDiseno({accion:'construir',id:s.id,revision:s.revision,planId:s.plan!.id,planHash:s.plan!.hash,aprobada:true});
}

export async function actuarDiseno(raw:unknown):Promise<SesionDiseno> {
  const p=PeticionDiseno.parse(raw);
  if (p.accion==='crear_desde_prompt'){
    if (buscarCredencial(p.idea) || /\(\s*kicad_(?:pcb|sch)\b/i.test(p.idea)) throw Error('No incluyas credenciales ni archivos CAD completos en la conversación.');
    return crearDesdePrompt(p.idea,p.autorizarConstruccion);
  }
  if (buscarCredencial(JSON.stringify(p)) || /\(\s*kicad_(?:pcb|sch)\b/i.test(JSON.stringify(p))) throw Error('No incluyas credenciales ni archivos CAD completos en la conversación.');
  await mkdir(root(),{recursive:true});
  let s:SesionDiseno;
  if (p.accion==='iniciar') {
    const id=randomUUID(),fecha=new Date().toISOString();await mkdir(dir(id));
    s={version:'pcbqa.diseno-local.v1',id,creada:fecha,actualizada:fecha,revision:0,idea:p.idea,familia:detectarFamilia(p.idea),estado:'aclarando',mensajes:[],requisitos:[],pregunta:null,plan:null,revisionCad:null,productoId:null,fichaTecnica:null,cargaEsfuerzo:null,fuentes:[],error:null,aprobacion:null,propuestas:[],...(p.unSoloPrompt?{unSoloPrompt:true}:{})};
    const inicial=mensaje(s,'usuario',p.idea,'persona');
    if(p.unSoloPrompt){
      // Las medidas definen el contorno de la placa: se toman del prompt como cita literal, sin depender del modelo.
      const medidas=p.idea.match(/\d+(?:[.,]\d+)?\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:mm|cm)\b/i)?.[0];
      if(medidas)registrar(s,'dimensiones',medidas,inicial.id);
    }
    await guardar(s);
  } else s=await leer(p.id);
  if(p.accion==='detener_ciclo'){if(!s.cicloId)throw Error('No hay un ciclo activo.');await detenerCicloProducto(s.cicloId);return leer(s.id);}
  const lockPath=path.join(dir(s.id),'.lock');const lock=await open(lockPath,'wx').catch(()=>{throw Error('La sesión está procesando otro turno.');});
  try {
    s=await leer(s.id);
    if (p.accion!=='iniciar' && p.revision!==s.revision) throw Error('La sesión cambió en otra pestaña. Recarga antes de continuar.');
    const planPreparado=p.accion==='preparar'?await prepararPlanActual(s):null;
    // Una revisión idéntica devuelve el resultado existente sin consumir mensajes ni revisiones.
    if(planPreparado&&s.plan&&!s.error&&!s.productoId&&!s.revisionCad&&s.plan.hash===planPreparado.hash&&s.plan.estado===planPreparado.estado&&JSON.stringify(s.plan.bloqueos)===JSON.stringify(planPreparado.bloqueos))return s;
    await mkdir(path.join(dir(s.id),'historial'),{recursive:true});
    await compactarActividadRepetida(s);
    if (s.mensajes.length>=94) throw Error('La sesión alcanzó el límite de mensajes. Crea una nueva idea.');
    await writeFile(path.join(dir(s.id),'historial',`${s.revision}.json`),JSON.stringify(s,null,2),{flag:'wx'}).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='EEXIST')throw e;});
    s.revision++;
    const ciclar=async(boardHash:string,fecha?:string)=>{
      if(!s.productoId)throw Error('Primero genera una PCB.');
      await guardar(s);
      const resultado=await ejecutarCicloProducto(s.productoId,{aprobada:true,boardHash,version:VERSION_CICLO,fecha},async c=>{
        s.cicloId=c.id;s.cicloEstado=c.estado;s.productoId=c.revisionActual;s.evidenciaProductoId=c.revisionActual;await guardar(s);
      });
      s.productoId=resultado.revision.id;s.evidenciaProductoId=resultado.revision.id;s.estado='artefactos';s.error=resultado.ciclo.estado==='error'?resultado.ciclo.detalle:null;
      mensaje(s,'sistema',`Ciclo automático: ${resultado.ciclo.detalle}`,'agente de plataforma · evidencia conservada');
    };
    if(p.accion==='reparar_automaticamente'){
      if(!s.productoId)throw Error('Primero genera una PCB.');s.error=null;await ciclar(p.boardHash);
    }else if(p.accion==='recomprobar'){
      if(!s.productoId)throw Error('Primero genera una PCB.');s.error=null;await guardar(s);
      const r=await recomprobarProducto(s.productoId,async etapa=>{mensaje(s,'sistema',`Nueva comprobación con el proyecto completo: ${etapa}.`,'KiCad · recuperación de formato');await guardar(s);});
      s.productoId=r.id;s.evidenciaProductoId=r.id;s.estado='artefactos';s.error=r.error;
      mensaje(s,'sistema',r.error??`DRC: ${r.fases.drc.detalle} ERC: ${r.fases.erc.detalle} La PCB, el esquema y las reglas conservan sus hashes; sigue pendiente la revisión funcional.`,'KiCad · nueva revisión comprobada');
    }else if(p.accion==='proponer_reparacion'){
      if(!s.productoId)throw Error('Primero genera y comprueba una PCB.');s.error=null;
      const propuesta=await proponerReparacionProducto(s.productoId);
      mensaje(s,'sistema',propuesta?`Propuesta disponible: ${propuesta.titulo}. Consulta sus riesgos y su estado en Reparar y volver a comprobar. Cada intento requiere aprobación de su propuesta concreta.`:'Los pendientes actuales no tienen un operador automático compatible. No se modificó la PCB.','paquete de reparación · hueco 5');
    }else if(p.accion==='aplicar_reparacion'){
      if(!s.productoId)throw Error('No hay una revisión activa.');s.error=null;await guardar(s);
      const reparacion=await aplicarReparacionProducto(s.productoId,p.propuestaId,p.propuestaHash,p.aprobada,async etapa=>{mensaje(s,'sistema',`Reparación en curso: ${etapa}. La base permanece activa hasta terminar la comparación.`,'operador local · propuesta aprobada');await guardar(s);});
      s.productoId=reparacion.revision.id;s.evidenciaProductoId=reparacion.revision.id;s.estado='artefactos';
      if(reparacion.resultado.estado==='error')s.error=reparacion.resultado.detalle;
      mensaje(s,'sistema',reparacion.resultado.detalle,'comparación de la reparación');
    }else if(p.accion==='inspeccionar'){
      if(!s.productoId)throw Error('Primero genera una PCB.');
      await inspeccionarProducto(s.productoId);
    }else if(p.accion==='ejecutar'){
      if(!s.productoId)throw Error('Primero genera una PCB desde un plan aprobado.');
      const r=await ejecutarProducto(s.productoId,p.fase);s.productoId=r.id;s.evidenciaProductoId=r.id;s.estado='artefactos';s.error=r.error;
      mensaje(s,'sistema',r.fases[p.fase].detalle,'herramienta local');
    }else if(p.accion==='preparar'){
      s.error=null;s.evidenciaProductoId=s.productoId??s.evidenciaProductoId;s.productoId=null;
      s.plan=planPreparado!;s.fuentes=s.plan.fuentes;s.estado=s.plan.estado==='bloqueado'?'bloqueado':'plan_propuesto';s.pregunta=null;
      await writeFile(path.join(dir(s.id),`plan-${s.plan.id}.json`),JSON.stringify(s.plan,null,2),{flag:'wx'});
      mensaje(s,'sistema',s.plan.estado==='propuesto'?'Primer diseño preparado con los requisitos actuales y las hipótesis indicadas. Revisa y aprueba la propuesta antes de generar el CAD.':s.plan.bloqueos.join(' '),'planificador local · catálogo y requisitos');
    }else if (p.accion==='construir') {
      const plan=s.plan;
      if (!plan || plan.estado!=='propuesto' || plan.id!==p.planId || plan.hash!==p.planHash || plan.requisitosHash!==requisitosHash(s) || plan.bloqueos.length || (!plan.construccion&&(!plan.ficha||!plan.cargaEsfuerzo||plan.familia!=='divisor'))) throw Error('No hay un plan vigente, aprobado y construible para este producto.');
      const fuentes=await recuperarConocimientoDiseno(s);
      if (plan.fuentes.some(f=>!fuentes.some(actual=>actual.id===f.id && actual.sha256===f.sha256))) throw Error('Las fuentes cambiaron. Prepara un plan actualizado antes de construir.');
      const vigente=await crearPlan(s,plan.bloques.map(b=>b.id));
      if(vigente.bloqueos.length||vigente.hash!==plan.hash)throw Error('Las capacidades o condiciones del constructor cambiaron. Actualiza y revisa el plan antes de construir.');
      if(!s.aprobacion||s.aprobacion.planId!==plan.id||s.aprobacion.planHash!==plan.hash||s.aprobacion.requisitosHash!==plan.requisitosHash)s.aprobacion={planId:plan.id,planHash:plan.hash,requisitosHash:plan.requisitosHash,fecha:new Date().toISOString()};
      await guardar(s);
      if(plan.construccion){
        const r=await crearProducto(s.id,plan.hash,plan.requisitosHash,plan.construccion,s.isSampleData??false);s.productoId=r.id;s.estado=r.boardHash?'artefactos':'bloqueado';s.error=r.error;
        mensaje(s,'sistema',r.fases.construccion.detalle,'constructor local · plan aprobado');
        await guardar(s);
        if(r.boardHash&&!r.error&&plan.construccion.tipo==='producto'){
          // Generar CAD no termina el recorrido: la aprobación incluye la revisión hija y los ensayos previstos.
          for(const fase of ['ruteo','drc','erc','paridad','electrica'] as const){
            const resultado=await ejecutarProducto(s.productoId!,fase);s.productoId=resultado.id;s.evidenciaProductoId=resultado.id;
            mensaje(s,'sistema',`${fase}: ${resultado.fases[fase].detalle}`,'secuencia local · plan aprobado');await guardar(s);
            if(resultado.fases[fase].estado==='tool_error'){s.error=resultado.error??`La fase ${fase} no terminó.`;break;}
          }
          if(!s.error)await inspeccionarProducto(s.productoId!);
          if(!s.error&&plan.automatizacion===VERSION_CICLO){const actual=await detalleProducto(s.productoId!);await ciclar(actual.revision.boardHash!,s.aprobacion.fecha);}
        }else if(r.boardHash&&!r.error&&plan.construccion.tipo==='referencia'){
          // La composición Raspberry no tiene esquema ni ruteo automático: se mide con DRC y las demás fases
          // registran por qué no se ejecutaron. Sin inspección ni ciclo, que requieren esquema.
          for(const fase of ['drc','erc','paridad','electrica'] as const){
            const resultado=await ejecutarProducto(s.productoId!,fase);s.productoId=resultado.id;s.evidenciaProductoId=resultado.id;
            mensaje(s,'sistema',`${fase}: ${resultado.fases[fase].detalle}`,'secuencia local · plan aprobado');await guardar(s);
            if(resultado.fases[fase].estado==='tool_error'){s.error=resultado.error??`La fase ${fase} no terminó.`;break;}
          }
        }
      }else{
        const r=await construirRevisionDiseno(s.idea,plan.ficha!,plan.cargaEsfuerzo!,{sesionId:s.id,planId:plan.id,planHash:plan.hash,requisitosHash:plan.requisitosHash,aprobacion:s.aprobacion.fecha});
        s.revisionCad=r.id;s.estado=r.boardHash?'artefactos':'bloqueado';
        mensaje(s,'sistema',r.boardHash?'Archivos del divisor generados desde el plan aprobado. Falta ejecutar las pruebas.':'La herramienta no pudo crear el CAD; consulta la revisión y su evidencia.','herramienta local');
      }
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
      s.plan=null;s.aprobacion=null;s.revisionCad=null;s.evidenciaProductoId=s.productoId??s.evidenciaProductoId;s.productoId=null;
      await turno(s);
    }
    await guardar(s);return s;
  } catch(e) {s.error=(e as Error).message;await guardar(s);throw e;}
  finally {await lock.close();await unlink(lockPath);}
}
