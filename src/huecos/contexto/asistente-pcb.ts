/** Hueco 5: evidencia mínima y operaciones disponibles para los dos asistentes. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PCBQA_RUN_FILES, type PcbQaRun } from '@/contracts/pcbqa';
import { planearCorrida, type AccionRapida } from '@/huecos/agente/acciones';
import { dirCorrida, leerCorrida, runIdValido } from '@/server/runs/almacen';
import { contarHallazgos, leerEvaluacion } from '@/server/evaluacion-pcb/servicio';
import type { EvaluacionPCB, ParametroEvaluacion } from '@/server/evaluacion-pcb/tipos';
import { CambioExistente, editarTextoExistente } from '@/huecos/panel/editar-existente';
import { construirEscena } from '../../../plataforma/src/kicad/escena3d';
import { buscarCredencial } from './paquete';

export type ModoAsistentePCB = 'testear' | 'modificar';
export const SeleccionAsistentePCB = z.object({
  estado: z.enum(['evidencia_motor', 'cobertura_incompleta', 'herramienta_fallida', 'objetivo_fuera_catalogo', 'sin_hallazgos', 'propuesta_usuario']),
  hallazgoIds: z.array(z.string()).max(3), accionId: z.string().nullable(), ensayo: z.enum(['pcb_drc']).nullable(),
}).strict();
export type AccionAsistentePCB = Omit<AccionRapida, 'cambio'> & { cambio: CambioExistente; requiresHumanApproval: true; fuentes?: { tipo: 'objetivo_usuario' | 'cad_base'; referencia: string }[] };
export interface ResumenMotorAsistente {
  totalEntradas: number; erroresActivos: number; avisosActivos: number; excluidos: number; severidadDesconocida: number;
}
/** Usa la severidad original; una exclusión o una severidad desconocida nunca se suma a avisos activos. */
export function resumirSeveridadesAsistente(run: Pick<PcbQaRun, 'findings'>): ResumenMotorAsistente {
  const c = contarHallazgos(run.findings);
  return { totalEntradas: c.total, erroresActivos: c.errores, avisosActivos: c.avisos, excluidos: c.exclusiones, severidadDesconocida: c.desconocidos };
}
export type EvaluacionAsistentePCB = Pick<EvaluacionPCB, 'version' | 'runId' | 'boardHash' | 'rulesHash' | 'resumen' | 'decisionFuncional'> & {
  dominios: Omit<EvaluacionPCB['dominios'][number], 'findingIds'>[];
  parametrosDeclarados: ParametroEvaluacion[]; parametrosOmitidos: number;
  fuente: EvaluacionPCB['evidencia']['run']; registroCompleto: string;
  medicionesYCriterios: Pick<EvaluacionPCB['hallazgos'][number], 'findingId' | 'dominio' | 'medicion' | 'criterio'>[];
  noComprobado: string[]; limites: string[];
};
/** Proyección del hueco 5: jamás transmite los bloques setup/dru, CAD o reportes crudos. */
export function proyectarEvaluacionAsistente(e: EvaluacionPCB, run: PcbQaRun, ids: Set<string>): EvaluacionAsistentePCB {
  if (e.runId !== run.runId || e.boardHash !== run.boardHash || e.rulesHash !== run.rulesHash || e.motor.result !== run.result || e.decisionFuncional !== 'no_evaluada') throw Error('La evaluación no corresponde a la revisión y su evidencia.');
  const esperado = contarHallazgos(run.findings);
  if ((Object.keys(esperado) as (keyof typeof esperado)[]).some(k => e.resumen[k] !== esperado[k])) throw Error('El resumen de evaluación no coincide con las severidades del motor.');
  const parametrosDeclarados = e.parametros.filter(p => (p.origen === 'project' || p.origen === 'motor_default') && (typeof p.valor !== 'string' || ['error', 'warning', 'ignore', 'exclusion'].includes(p.valor))).slice(0, 24);
  return {
    version: e.version, runId: e.runId, boardHash: e.boardHash, rulesHash: e.rulesHash, resumen: e.resumen, decisionFuncional: e.decisionFuncional,
    dominios: e.dominios.map(({ findingIds: _ids, ...d }) => { void _ids; return d; }),
    parametrosDeclarados, parametrosOmitidos: e.parametros.length - parametrosDeclarados.length,
    fuente: e.evidencia.run, registroCompleto: `/api/pcbqa/evaluacion?runId=${encodeURIComponent(e.runId)}`,
    medicionesYCriterios: e.hallazgos.filter(h => ids.has(h.findingId)).map(({ findingId, dominio, medicion, criterio }) => ({ findingId, dominio, medicion, criterio })),
    noComprobado: e.cobertura.notChecked, limites: e.limites,
  };
}
export interface ContextoAsistentePCB {
  version: 'pcbqa.asistente.v1';
  modo: ModoAsistentePCB;
  objetivo: string;
  revision: Pick<PcbQaRun, 'runId' | 'projectId' | 'revisionId' | 'boardHash' | 'rulesHash' | 'result' | 'isSampleData'>;
  motor: string;
  errorMotor: string | null;
  resumenMotor: ResumenMotorAsistente;
  evaluacion: EvaluacionAsistentePCB | null;
  hallazgos: { id: string; regla: string; mensaje: string; severidadMotor: string; seccion: string; excluido: boolean; reporte: string; puntero: string }[];
  hallazgosOmitidos: number;
  noComprobado: string[];
  propuestas: AccionAsistentePCB[];
  motivosSinOperacion?: { findingId: string | null; regla: string | null; motivo: string }[];
  limites: string[];
}

/** Función pura: ninguna geometría cruda cruza al hueco 6. */
export function empaquetarAsistentePCB(run: PcbQaRun, modo: ModoAsistentePCB, objetivo: string, placa?: string, evaluacion?: EvaluacionPCB): ContextoAsistentePCB {
  if (buscarCredencial(objetivo)) throw Error('El objetivo contiene una posible credencial. Retírala antes de consultar.');
  if (/\(\s*kicad_(?:pcb|sch)\b/i.test(objetivo)) throw Error('Describe el objetivo sin pegar el diseño KiCad.');
  const plan = modo === 'modificar' && placa && ['findings', 'no_findings'].includes(run.result) ? planearCorrida(run, placa) : null;
  // No ocultar un operador disponible sólo porque KiCad lo informó después del límite de evidencia.
  const accionables = new Set(plan?.planes.filter(p => p.acciones.length).map(p => p.findingId));
  const hallazgos = [...run.findings.filter(f => accionables.has(f.findingId)), ...run.findings.filter(f => !accionables.has(f.findingId))].slice(0, 40);
  const ids = new Set(hallazgos.map(f => f.findingId));
  const propuestas: AccionAsistentePCB[] = plan ? plan.planes.filter(p => ids.has(p.findingId)).flatMap(p => p.acciones).slice(0, 23).map(a => ({ ...a, requiresHumanApproval: true as const })) : [];
  const motivosSinOperacion = plan?.planes.filter(p => ids.has(p.findingId) && p.sinArreglo).map(p => ({ findingId: p.findingId as string | null, regla: p.ruleCode as string | null, motivo: p.sinArreglo! })) ?? [];
  if (modo === 'modificar' && placa && ['findings', 'no_findings'].includes(run.result)) {
    const geometria = propuestaContornoObjetivo(objetivo, placa, run.boardHash);
    if (geometria.propuesta) propuestas.unshift(geometria.propuesta);
    if (geometria.motivo) motivosSinOperacion.unshift({ findingId: null, regla: null, motivo: geometria.motivo });
  }
  const p: ContextoAsistentePCB = {
    version: 'pcbqa.asistente.v1', modo, objetivo: objetivo.trim(),
    revision: { runId: run.runId, projectId: run.projectId, revisionId: run.revisionId, boardHash: run.boardHash, rulesHash: run.rulesHash, result: run.result, isSampleData: run.isSampleData },
    motor: `${run.engine.name} ${run.engine.version}`, errorMotor: run.toolError?.message ?? run.notExecutedReason ?? null,
    resumenMotor: resumirSeveridadesAsistente(run),
    evaluacion: evaluacion ? proyectarEvaluacionAsistente(evaluacion, run, ids) : null,
    hallazgos: hallazgos.map((f) => ({ id: f.findingId, regla: f.ruleCode, mensaje: f.message, severidadMotor: f.engineSeverity, seccion: f.section, excluido: f.excluded, reporte: f.evidence.reportName, puntero: f.evidence.jsonPointer })),
    hallazgosOmitidos: Math.max(0, run.findings.length - hallazgos.length), noComprobado: [...run.coverage.notChecked], propuestas, motivosSinOperacion,
    limites: ['El motor decide el resultado. Sin hallazgos no significa que la placa funcione.', 'Se ofrecen operaciones para hallazgos y contorno rectangular con medidas explícitas del usuario. El contorno no mueve piezas ni rehace el ruteo. Un objetivo fuera del catálogo requiere ingeniería adicional.', 'Testear no edita. Modificar requiere previsualización y aprobación de una propuesta ligada al hash de la base.', 'Repetir DRC conserva el proyecto completo si está vinculado a un producto generado. Las corridas importadas transportan PCB/proyecto/reglas disponibles; no incorporan esquemas ni bibliotecas locales. ERC, paridad, función y encaje no se ejecutan en este ensayo.'],
  };
  if (Buffer.byteLength(JSON.stringify(p)) > 64 * 1024) throw Error('La evidencia supera el límite del asistente. Selecciona un hallazgo en el panel.');
  return p;
}

export async function contextoAsistentePCB(runId: string, boardHash: string, modo: ModoAsistentePCB, objetivo: string) {
  if (!runIdValido(runId)) throw Error('Corrida inválida.');
  const run = await leerCorrida(runId);
  if (!run || run.boardHash !== boardHash) throw Error('La revisión o su hash no coinciden. Vuelve a seleccionar la placa.');
  let placa: string | undefined;
  if (modo === 'modificar') {
    const bytes = await readFile(path.join(dirCorrida(runId), PCBQA_RUN_FILES.board));
    if (createHash('sha256').update(bytes).digest('hex') !== boardHash) throw Error('Cambió el archivo de la revisión. No se proponen cambios.');
    placa = bytes.toString('utf8');
  }
  const evaluacion = await leerEvaluacion(run.runId);
  return empaquetarAsistentePCB(run, modo, objetivo, placa, evaluacion);
}

/** Convierte únicamente una cota 2D explícita en una propuesta reproducible. Nunca infiere medidas. */
export function propuestaContornoObjetivo(objetivo: string, placa: string, boardHash: string): { propuesta: AccionAsistentePCB | null; motivo: string | null } {
  const no = (motivo: string) => ({ propuesta: null, motivo });
  if (!/contorno|dimensiones|medidas|rectangul|tama[ñn]o|placa.*\d/i.test(objetivo)) return { propuesta: null, motivo: null };
  if (/calad|ranura|circular|redond|pol[ií]gon|agujer|radio|di[aá]metro|altura|espesor|tolerancia|\b3\s*d\b/i.test(objetivo)) return no('El objetivo mecánico necesita más que un contorno rectangular 2D. No se infieren calados, alturas, tolerancias ni agujeros.');
  const pares = [...objetivo.matchAll(/(\d+(?:[.,]\d+)?)\s*(mm|cm)?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?/gi)];
  if (pares.length !== 1) return no('Para modificar el contorno indica una única cota rectangular, por ejemplo «contorno de 80 × 50 mm». No se interpreta «más pequeña» como una medida.');
  const m = pares[0], previo = objetivo.slice(0, m.index), despues = objetivo.slice((m.index ?? 0) + m[0].length);
  if (/[\p{L}\p{N}.,+\-]$/u.test(previo) || /^[\p{L}\p{N}²³_+\-]|^[.,]\d/u.test(despues) || /^\s*[x×]/i.test(despues) || /\d+(?:[.,]\d+)?\s*(?:mm|cm)/i.test(objetivo.replace(m[0], ''))) return no('Las cotas son ambiguas o incluyen otra dimensión. Indica dos números positivos completos con mm o cm.');
  if (!m[2] && !m[4]) return no('Falta la unidad de las dimensiones. No se supone mm ni cm.');
  const ancho = Number(m[1].replace(',', '.')) * ((m[2] ?? m[4]).toLowerCase() === 'cm' ? 10 : 1), alto = Number(m[3].replace(',', '.')) * ((m[4] ?? m[2]).toLowerCase() === 'cm' ? 10 : 1);
  if (![ancho, alto].every(n => Number.isFinite(n) && n >= 1 && n <= 1000 && Math.abs(n - Math.round(n * 1e6) / 1e6) < 1e-10)) return no('El operador admite cotas de 1 a 1000 mm y precisión de 0,000001 mm. No se redondeó ni cambió el requisito.');
  try {
    const escena = construirEscena(placa, 'base');
    if (escena.contornos.length !== 1 || escena.avisos.some(a => /contorno aproximado/i.test(a))) return no('El contorno no está cerrado de forma única o incluye calados. Se conserva y requiere una edición mecánica específica.');
    const [x0, y0] = escena.bbox, x1 = x0 + ancho, y1 = y0 + alto;
    const cambio: CambioExistente = { tipo: 'contorno_poligono', puntos: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] };
    editarTextoExistente(placa, cambio);
    const id = `objetivo:contorno:${createHash('sha256').update(boardHash + objetivo + JSON.stringify(cambio)).digest('hex').slice(0, 16)}`;
    return { motivo: null, propuesta: { id, findingId: null, titulo: `Contorno rectangular de ${ancho} × ${alto} mm`, detalle: `Cotas solicitadas en «${m[0]}». Conserva la esquina mínima del contorno actual como anclaje. Sólo sustituye Edge.Cuts; no mueve componentes ni rehace pistas.`, riesgo: 'Puede dejar cobre, componentes o conectores fuera de la placa. Es una propuesta geométrica; DRC, encaje, paridad y función deben comprobarse después.', confianza: 'baja', cambio, requiresHumanApproval: true, fuentes: [{ tipo: 'objetivo_usuario', referencia: objetivo }, { tipo: 'cad_base', referencia: boardHash }] } };
  } catch (e) { return no(`No se puede preparar el contorno con este CAD: ${e instanceof Error ? e.message : 'geometría no compatible'}`); }
}
