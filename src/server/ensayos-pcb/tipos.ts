import type { PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';

/** Registro separado de pcbqa.v1: cada motor mantiene intacta su corrida y su contrato. */
export const ENSAYOS_PCB = [
  ['drc', 'DRC · reglas y continuidad'], ['erc', 'ERC · esquema'],
  ['paridad', 'Paridad esquema–PCB'], ['netlist', 'Netlist · conexiones declaradas'],
  ['estatica', 'Inspección de pinout y topología'], ['geometria', 'Medidas del CAD'],
  ['encaje', 'Encaje y tolerancias'], ['spice', 'Simulación eléctrica SPICE'],
  ['montecarlo', 'Monte Carlo · tolerancias y estrés'], ['laboratorio', 'Banco y laboratorio'],
] as const;
export type EnsayoId = typeof ENSAYOS_PCB[number][0];
export type EstadoEtapa = 'queued'|'running'|'findings'|'no_findings'|'not_executed'|'tool_error';
export interface EtapaEnsayo {
  id: EnsayoId; titulo: string; estado: EstadoEtapa; detalle: string;
  runId: string|null; evidencia: string|null; findings: number|null; notChecked: string[];
}
export interface SeleccionEnsayos {runId?:string; productoId?:string; boardHash:string;}
export interface SuiteEnsayos {
  version: 'pcbqa.suite-ensayos.v1'; id:string; baseRunId:string|null; productoId:string|null;
  boardHash:string; rulesHash:string|null; isSampleData:boolean;
  estado:'queued'|'running'|'completed'|'tool_error'; etapas:EtapaEnsayo[];
  run:PcbQaRun|null; comparacion:PcbQaComparison|null;
  transporte:'proyecto_completo'|'pcb_pro_reglas'; notChecked:string[];
  creada:string; actualizada:string; terminada:string|null; error:string|null;
  originalesIntactos:boolean|null;
  entradas:{nombre:string;sha256:string;bytes:number}[];
}
export interface AlcanceEnsayos {seleccion:SeleccionEnsayos; etapas:EtapaEnsayo[]; transporte:SuiteEnsayos['transporte']; isSampleData:boolean; notChecked:string[];}
