import type { PcbQaFinding, PcbQaRun } from '@/contracts/pcbqa';
export type DominioEvaluacion='entorno_biblioteca'|'metadatos_paridad'|'geometria_fabricacion'|'electrico_por_revisar'|'otros';
export interface FuenteEvaluacion { archivo:string; sha256:string; jsonPointer:string|null; }
export interface ConteosEvaluacion { errores:number; avisos:number; exclusiones:number; desconocidos:number; total:number; }
export interface ParametroEvaluacion { clave:string; valor:number|string|boolean|null; unidad:string|null; origen:'project'|'setup'|'dru'|'motor_default'; fuente:FuenteEvaluacion; estado:'declarado'|'no_determinado'; }
export interface HallazgoEvaluacion extends PcbQaFinding { dominio:DominioEvaluacion; medicion:{valor:number|null;unidad:string|null;fuente:FuenteEvaluacion}; criterio:{valor:null;operador:null;origen:'no_determinado';fuente:FuenteEvaluacion;comparacion:'no_determinado'}; decisionFuncional:'no_evaluada'; }
export interface EvaluacionPCB {
 version:'pcbqa.evaluacion.v1'; runId:string; boardHash:string; rulesHash:string|null; isSampleData:boolean;
 evidencia:{run:FuenteEvaluacion; archivos:FuenteEvaluacion[]}; motor:PcbQaRun['engine']&{checkType:PcbQaRun['checkType'];result:PcbQaRun['result']};
 resumen:ConteosEvaluacion;
 dominios:Array<ConteosEvaluacion&{id:DominioEvaluacion;findingIds:string[];fundamento:string}>;
 hallazgos:HallazgoEvaluacion[]; parametros:ParametroEvaluacion[]; cobertura:PcbQaRun['coverage']; limites:string[]; decisionFuncional:'no_evaluada';
}
