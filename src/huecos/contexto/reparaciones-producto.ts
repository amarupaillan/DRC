import { z } from 'zod';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import type { GraficaProducto,InspeccionProducto } from './inspeccion-producto';

const hash=z.string().regex(/^[a-f0-9]{64}$/),pos=z.object({x:z.number().finite(),y:z.number().finite()}).strict();
export const OperacionReparacion=z.discriminatedUnion('tipo',[
  z.object({tipo:z.literal('mover_c1_gnss'),referencia:z.literal('C1'),desde:pos,hasta:pos}).strict(),
  z.object({tipo:z.literal('completar_ruteo')}).strict(),
]);
export type OperacionReparacion=z.infer<typeof OperacionReparacion>;
export const PropuestaReparacion=z.object({version:z.literal('pcbqa.reparacion-producto.v1'),id:z.string().uuid(),hash,creada:z.string(),revisionOrigen:z.string().uuid(),boardHash:hash,rulesHash:hash.nullable(),planHash:hash,requisitosHash:hash,operadorHash:hash,
  titulo:z.string(),operacion:OperacionReparacion,objetivo:z.object({tipo:z.enum(['separacion_gnss','conexiones_pendientes']),antes:z.number().finite().nonnegative(),esperado:z.number().finite().nonnegative(),limite:z.number().finite().nonnegative(),unidad:z.enum(['mm','entradas'])}),
  evidencias:z.array(z.object({archivo:z.string(),puntero:z.string(),fuente:z.string()})).min(1),riesgos:z.array(z.string()),pruebas:z.array(z.string()),requiresHumanApproval:z.literal(true),isSampleData:z.boolean()});
export type PropuestaReparacion=z.infer<typeof PropuestaReparacion>;
const contador=z.number().int().nonnegative();
export const EstadoReparacion=z.object({propuestaId:z.string().uuid(),revisionOrigen:z.string().uuid(),revisionCandidata:z.string().uuid().nullable(),estado:z.enum(['en_curso','objetivo_medido','rechazada','error']),etapa:z.string(),detalle:z.string(),actualizada:z.string(),isSampleData:z.boolean(),aprobacion:z.object({fecha:z.string(),tipo:z.enum(['humana','ensayo_de_desarrollo']),politicaId:z.string().uuid().optional()}),comparacion:z.object({comparable:z.boolean(),motivos:z.array(z.string()),resolved:contador,new:contador,moved:contador,excluded:contador,objetivoAntes:z.number().finite().nonnegative(),objetivoDespues:z.number().finite().nonnegative().nullable(),unidad:z.enum(['mm','entradas']),regresiones:z.array(z.string()),invariantes:z.array(z.string())}).optional()});
export type EstadoReparacion=z.infer<typeof EstadoReparacion>;

export function medirSeparacionC1(grafica:GraficaProducto){
  const limites=(ref:string)=>{const p=grafica.trazos.filter(t=>t.ref===ref&&t.capa==='F.Fab').flatMap(t=>[t.a,t.b]);return p.length?[Math.min(...p.map(v=>v.x)),Math.min(...p.map(v=>v.y)),Math.max(...p.map(v=>v.x)),Math.max(...p.map(v=>v.y))]:null;};
  const c=limites('C1'),g=limites('U2');return c&&g?Math.hypot(Math.max(c[0]-g[2],g[0]-c[2],0),Math.max(c[1]-g[3],g[1]-c[3],0)):null;
}
export function objetivoReparacionMedido(objetivo:PropuestaReparacion['objetivo'],despues:number|null){return despues!==null&&Number.isFinite(despues)&&(objetivo.tipo==='separacion_gnss'?despues>=objetivo.limite&&despues>objetivo.antes:despues===0&&despues<objetivo.antes);}
export function puedeIncorporarReparacion(objetivoMedido:boolean,comparable:boolean,regresiones:string[]){return objetivoMedido&&comparable&&regresiones.length===0;}

/** Hueco 5: calcula un candidato acotado a partir de geometría y evidencia, sin pedir código al agente. */
export function prepararPaqueteReparacion(board:Board,grafica:GraficaProducto,inspeccion:InspeccionProducto,conexionesPendientes:number){
  const pruebas=['DRC con las mismas reglas y versión de KiCad','ERC y paridad esquema–PCB','Topología eléctrica estática sobre pads','Inspección de CAD y netlist','Comparación A → B y conservación del original'];
  const comun={pruebas,requiresHumanApproval:true as const};
  if(conexionesPendientes>0)return {...comun,titulo:'Completar las conexiones pendientes con ruteo',operacion:{tipo:'completar_ruteo' as const},objetivo:{tipo:'conexiones_pendientes' as const,antes:conexionesPendientes,esperado:0,limite:0,unidad:'entradas' as const},evidencias:[{archivo:'drc-run.json',puntero:'/findings',fuente:'KiCad · sección unconnected_items'}],riesgos:['El autoruteo puede dejar conexiones pendientes o introducir otros hallazgos; la candidata solo se incorpora después de comparar.','No se modifican reglas, exclusiones, esquema ni componentes.']};
  const observacion=inspeccion.observaciones.find(o=>o.id==='gnss-clearance');
  if(observacion?.estado!=='revisar')return null;
  const separacionC1=medirSeparacionC1(grafica);if(separacionC1===null||separacionC1>=10)return null;
  const cuerpo=(ref:string)=>grafica.trazos.filter(t=>t.ref===ref&&t.capa==='F.Fab').flatMap(t=>[t.a,t.b]);
  const bbox=(pts:{x:number;y:number}[])=>[Math.min(...pts.map(p=>p.x)),Math.min(...pts.map(p=>p.y)),Math.max(...pts.map(p=>p.x)),Math.max(...pts.map(p=>p.y))];
  const c1=cuerpo('C1'),gnss=cuerpo('U2');if(!c1.length||!gnss.length)throw Error('Faltan cuerpos F.Fab para preparar una reparación de C1.');
  const c=bbox(c1),g=bbox(gnss),anchor=grafica.referencias.find(p=>p.ref==='C1');
  // La posición de la huella se obtiene de los pads simétricos del condensador, no del texto de referencia.
  const pads=board.pads.filter(p=>p.ref==='C1');if(pads.length!==2||!anchor)throw Error('C1 no tiene la geometría esperada del operador.');
  const desde={x:(pads[0].at.x+pads[1].at.x)/2,y:(pads[0].at.y+pads[1].at.y)/2};
  if(c[3]>=g[1]||desde.x<g[0]||desde.x>g[2])throw Error('Esta disposición de C1 no es compatible con el operador superior.');
  const limite=10,margenPropuesto=.5,paso=.25;
  const hasta={x:desde.x,y:Math.floor((g[1]-limite-margenPropuesto-(c[3]-desde.y))/paso)*paso};
  const delta=hasta.y-desde.y;
  if(delta>=0||Math.abs(delta)>20||c[1]+delta<board.bbox[1]+.5||c[3]+delta>board.bbox[3]-.5)throw Error('No hay espacio dentro del contorno para esta reparación acotada.');
  return {...comun,titulo:'Separar C1 del cuerpo del receptor GNSS',operacion:{tipo:'mover_c1_gnss' as const,referencia:'C1' as const,desde,hasta},objetivo:{tipo:'separacion_gnss' as const,antes:g[1]-c[3],esperado:g[1]-(c[3]+delta),limite,unidad:'mm' as const},evidencias:[{archivo:'inspeccion-v2.json',puntero:observacion.puntero,fuente:observacion.fuente},{archivo:'board.kicad_pcb',puntero:'C1 y U2 · F.Fab y pads',fuente:'Geometría del CAD; margen propuesto 0,5 mm y cuadrícula 0,25 mm del operador'}],riesgos:['Mover el condensador alarga su conexión de alimentación. La eficacia del desacoplo y los transitorios siguen pendientes de validación eléctrica.','Se retirarán las pistas y vías de la copia para rutearla de nuevo. Se conservan esquema, componentes, redes, contorno, keepouts y reglas.','Cumplir la separación geométrica recomendada no valida recepción GNSS, RF ni funcionamiento del producto.']};
}
