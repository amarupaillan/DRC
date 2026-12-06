import { z } from 'zod';

export const Fuente = z.string().trim().min(3).max(500);
export const Cota = z.object({ min:z.number().finite().min(0).max(10000), max:z.number().finite().min(0).max(10000), unidad:z.enum(['mm','cm']), fuente:Fuente }).strict().refine(c=>c.max>=c.min,'Intervalo invertido');
export type Cota = z.infer<typeof Cota>;
export const Seleccion = z.object({runId:z.string().regex(/^run-\d{14}-[0-9a-f]{6}$/).optional(),productoId:z.string().uuid().optional(),boardHash:z.string().regex(/^[0-9a-f]{64}$/).optional()}).strict().refine(s=>Boolean(s.runId)!==Boolean(s.productoId),'Elige una corrida o un producto');
export const EntradaEncaje = z.object({accion:z.literal('medir'),runId:z.string().regex(/^run-\d{14}-[0-9a-f]{6}$/).optional(),productoId:z.string().uuid().optional(),boardHash:z.string().regex(/^[0-9a-f]{64}$/),
  envolvente:z.object({ancho:Cota.optional(),alto:Cota.optional(),alturaInterior:Cota.optional(),toleranciaFabricacion:Cota.optional(),holgura:Cota.optional(),espesorPlaca:Cota.optional()}).strict(),
  rotacion:z.union([z.literal(0),z.literal(90)]).default(0),
  alturas:z.array(z.object({referencia:z.string().trim().min(1).max(80),lado:z.enum(['superior','inferior']),altura:Cota}).strict()).max(1000).default([]),
  espacios:z.array(z.object({id:z.string().trim().min(1).max(80),tipo:z.enum(['conector','cable']),lado:z.enum(['superior','inferior']),altura:Cota}).strict()).max(100).default([]),
  declaracionEspacios:z.object({completo:z.literal(true),fuente:Fuente}).strict().optional(),
}).strict().refine(s=>Boolean(s.runId)!==Boolean(s.productoId),'Elige una corrida o un producto');
export type EntradaEncaje = z.infer<typeof EntradaEncaje>;
export interface CadMedido {anchoMm:number;altoMm:number;espesorMm:number|null;referencias:string[];lados:Record<string,'superior'|'inferior'>;version:string;boardHash:string;isSampleData:boolean;huellas:number;pads:number;pistas:number;vias:number;fuente:string;medicionCadId:string;
  metodoMedicion?:'contorno-poligonizado-kicad'|'circulo-analitico-cota-superior-1nm';
  medicionAnalitica?:{tipo:'circulo';centroMm:[number,number];radioMm:number;diametroCotaSuperiorMm:number;fuente:string;precisionMm:0.000001}|null;
}
export type EstadoEncaje = 'dentro_limites_declarados'|'fuera_limites'|'no_medido';
export interface ComprobacionEncaje {id:string;estado:EstadoEncaje;medidoMm:number|null;limiteMm:number|null;margenMm:number|null;detalle:string;fuentes:string[];}
export interface MedicionEncaje {id:string;creada:string;boardHash:string;isSampleData:boolean;estado:EstadoEncaje;comprobaciones:ComprobacionEncaje[];faltantes:string[];notChecked:string[];entrada:EntradaEncaje;cad:CadMedido;}
export interface Aprendizaje {estado:'insuficiente_datos'|'sin_mejora'|'habilitado';objetivo:'hallazgos_drc_no_excluidos';unidad:'entradas';observaciones:number;grupos:number;entrenamientoGrupos:string[];validacionGrupos:string[];maeModelo:number|null;maeHeuristica:number|null;coeficientes:number[]|null;motivo:string;notChecked:string[];reproducibilidad:{datasetHash:string;observacionIds:string[];lambda:number;medias:number[]|null;escalas:number[]|null;minimas:number[]|null;maximas:number[]|null;maeMedia:number|null;maeComplejidad:number|null};}
export interface RespuestaEncaje {drcPendiente?:boolean;cad:CadMedido;historial:MedicionEncaje[];aprendizaje:Aprendizaje;medicion?:MedicionEncaje;}
export interface RespuestaPriorizar {referenciaRunId:string;orden:{seleccion:z.infer<typeof Seleccion>;boardHash:string;drcPendiente:boolean;prediccionHallazgos:number|null;metodo:string;complejidad:number;indice:number;motivo:string;}[];aprendizaje:Aprendizaje;notChecked:string[];}
