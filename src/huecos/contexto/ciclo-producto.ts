import { z } from 'zod';
import type { evidenciaProducto } from './evidencia-producto';
import { OperacionReparacion,type PropuestaReparacion } from './reparaciones-producto';
import { buscarCredencial } from './paquete';

export const VERSION_CICLO='pcbqa.ciclo-producto.v1' as const;
export const ALCANCE_CICLO={version:VERSION_CICLO,aplicaARevisionesHijas:true,maxIntentos:3,operaciones:['completar_ruteo','mover_c1_gnss'],limiteMovimientoMm:20,
  descripcion:'Hasta 3 reparaciones en copias y sus revisiones hijas incorporadas: completar ruteo o mover C1 hacia arriba hasta 20 mm dentro del contorno. Se vuelven a rutear pistas y vías. Se conservan esquema, componentes, redes y reglas. Cada candidata se mide y compara antes de incorporarla. Mover C1 puede alargar su conexión; el desacoplo, RF y funcionamiento siguen pendientes.'} as const;
export const AutorizacionCiclo=z.object({id:z.string().uuid(),version:z.literal(VERSION_CICLO),fecha:z.string(),tipo:z.enum(['humana','ensayo_de_desarrollo']),revisionOrigen:z.string().uuid(),boardHash:z.string().regex(/^[a-f0-9]{64}$/),planHash:z.string(),requisitosHash:z.string()}).strict();
export type AutorizacionCiclo=z.infer<typeof AutorizacionCiclo>;
export const DecisionCiclo=z.object({accion:z.enum(['aplicar','detener']),propuestaId:z.string().uuid().nullable(),propuestaHash:z.string().regex(/^[a-f0-9]{64}$/).nullable(),motivo:z.string().min(1).max(1200),fuentes:z.array(z.enum(['motores','inspeccion','operador','politica'])).min(1).max(4)}).strict();
export type DecisionCiclo=z.infer<typeof DecisionCiclo>;
export const EstadoCiclo=z.object({id:z.string().uuid(),version:z.literal(VERSION_CICLO),autorizacion:AutorizacionCiclo,revisionActual:z.string().uuid(),estado:z.enum(['en_curso','cerrado_cad','sin_operador','sin_mejora','limite','error','detenido']),etapa:z.string(),detalle:z.string(),creada:z.string(),actualizada:z.string(),intentos:z.number().int().nonnegative().max(3),isSampleData:z.boolean(),eventos:z.array(z.object({fecha:z.string(),origen:z.string(),etapa:z.string(),detalle:z.string(),revisionId:z.string().uuid()})).max(100),decisiones:z.array(z.object({propuestaId:z.string().uuid(),decision:DecisionCiclo,modelo:z.string(),responseId:z.string().nullable(),revisionCandidata:z.string().uuid().nullable(),resultado:z.string()})).max(3)});
export type EstadoCiclo=z.infer<typeof EstadoCiclo>;

/** Hueco 5 entrega solo evidencia normalizada y una operación concreta, nunca CAD ni reportes originales. */
export function prepararPaqueteCiclo(evidencia:Awaited<ReturnType<typeof evidenciaProducto>>,propuesta:PropuestaReparacion,autorizacion:AutorizacionCiclo,intento:number,linaje:string[]=[autorizacion.revisionOrigen]){
  if(!evidencia||evidencia.revisionId!==propuesta.revisionOrigen||evidencia.boardHash!==propuesta.boardHash||evidencia.rulesHash!==propuesta.rulesHash||evidencia.requisitosHash!==propuesta.requisitosHash)throw Error('Falta evidencia vigente para el ciclo.');
  validarAlcanceCiclo(propuesta,autorizacion,intento);
  z.array(z.string().uuid()).min(1).max(5).parse(linaje);
  if(linaje[0]!==autorizacion.revisionOrigen||linaje.at(-1)!==propuesta.revisionOrigen||new Set(linaje).size!==linaje.length)throw Error('El linaje no corresponde a la autorización inicial.');
  if(intento===1&&propuesta.boardHash!==autorizacion.boardHash)throw Error('La primera reparación no conserva la PCB autorizada.');
  const paquete={version:VERSION_CICLO,instrucciones:'Elige aplicar exclusivamente la propuesta recibida o detener. Los motores deciden los resultados. No inventes reparaciones ni resultados; no relajes ni excluyas reglas. Las limitaciones físicas permanecen abiertas. Cita IDs de fuentes.',intento,linaje:{revisiones:linaje,alcance:'Cadena observada por la plataforma: la autorización inicial cubre esta base y sus hijas incorporadas, con los mismos plan y requisitos. Una recomprobación puede cambiar el ID conservando los hashes CAD. Cada reparación se mide y compara antes de continuar.'},politica:{...ALCANCE_CICLO,autorizacion},propuesta,
    fuentes:[{id:'motores',datos:{fases:evidencia.fases,drc:evidencia.hallazgos,erc:evidencia.erc,notChecked:evidencia.notChecked,cierre:evidencia.cierre}},{id:'inspeccion',datos:evidencia.inspeccion},{id:'operador',datos:{operacion:propuesta.operacion,objetivo:propuesta.objetivo,riesgos:propuesta.riesgos,evidencias:propuesta.evidencias,pruebas:propuesta.pruebas}},{id:'politica',datos:ALCANCE_CICLO}]};
  const raw=JSON.stringify(paquete);if(new TextEncoder().encode(raw).length>32*1024||buscarCredencial(raw)||/\(\s*kicad_(?:pcb|sch)\b/i.test(raw))throw Error('El paquete del ciclo excede su alcance o tamaño.');return paquete;
}
export function validarAlcanceCiclo(p:PropuestaReparacion,a:AutorizacionCiclo,intento:number){
  AutorizacionCiclo.parse(a);
  if(intento<1||!Number.isInteger(intento)||intento>ALCANCE_CICLO.maxIntentos||p.planHash!==a.planHash||p.requisitosHash!==a.requisitosHash||p.isSampleData!==(a.tipo==='ensayo_de_desarrollo'))throw Error('La reparación queda fuera de la autorización inicial.');
  const op=OperacionReparacion.parse(p.operacion);
  if(op.tipo==='mover_c1_gnss'&&(op.hasta.x!==op.desde.x||op.hasta.y>=op.desde.y||op.desde.y-op.hasta.y>ALCANCE_CICLO.limiteMovimientoMm))throw Error('El movimiento supera el alcance autorizado.');
}
export function validarDecisionCiclo(d:DecisionCiclo,p:PropuestaReparacion){
  DecisionCiclo.parse(d);
  if(d.accion==='aplicar'&&(d.propuestaId!==p.id||d.propuestaHash!==p.hash))throw Error('El modelo eligió una propuesta distinta de la preparada.');
  if(d.accion==='detener'&&(d.propuestaId!==null||d.propuestaHash!==null))throw Error('La decisión de detener contiene una operación.');
}
