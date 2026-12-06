/** Hueco 5: evidencia mínima y operaciones disponibles para los dos asistentes. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PCBQA_RUN_FILES, type PcbQaRun } from '@/contracts/pcbqa';
import { planearCorrida, type AccionRapida } from '@/huecos/agente/acciones';
import { dirCorrida, leerCorrida, runIdValido } from '@/server/runs/almacen';
import { buscarCredencial } from './paquete';

export type ModoAsistentePCB = 'testear' | 'modificar';
export const SeleccionAsistentePCB = z.object({
  estado: z.enum(['evidencia_motor', 'cobertura_incompleta', 'herramienta_fallida', 'objetivo_fuera_catalogo', 'sin_hallazgos']),
  hallazgoIds: z.array(z.string()).max(3), accionId: z.string().nullable(), ensayo: z.enum(['pcb_drc']).nullable(),
}).strict();
export interface ContextoAsistentePCB {
  version: 'pcbqa.asistente.v1';
  modo: ModoAsistentePCB;
  objetivo: string;
  revision: Pick<PcbQaRun, 'runId' | 'projectId' | 'revisionId' | 'boardHash' | 'rulesHash' | 'result' | 'isSampleData'>;
  motor: string;
  errorMotor: string | null;
  hallazgos: { id: string; regla: string; mensaje: string; excluido: boolean; reporte: string; puntero: string }[];
  hallazgosOmitidos: number;
  noComprobado: string[];
  propuestas: (AccionRapida & { requiresHumanApproval: true })[];
  limites: string[];
}

/** Función pura: ninguna geometría cruda cruza al hueco 6. */
export function empaquetarAsistentePCB(run: PcbQaRun, modo: ModoAsistentePCB, objetivo: string, placa?: string): ContextoAsistentePCB {
  if (buscarCredencial(objetivo)) throw Error('El objetivo contiene una posible credencial. Retírala antes de consultar.');
  if (/\(\s*kicad_(?:pcb|sch)\b/i.test(objetivo)) throw Error('Describe el objetivo sin pegar el diseño KiCad.');
  const ids = new Set(run.findings.slice(0, 40).map((f) => f.findingId));
  const propuestas = modo === 'modificar' && placa && ['findings', 'no_findings'].includes(run.result)
    ? planearCorrida(run, placa).planes.filter((p) => ids.has(p.findingId)).flatMap((p) => p.acciones).slice(0, 24).map((a) => ({ ...a, requiresHumanApproval: true as const })) : [];
  const p: ContextoAsistentePCB = {
    version: 'pcbqa.asistente.v1', modo, objetivo: objetivo.trim(),
    revision: { runId: run.runId, projectId: run.projectId, revisionId: run.revisionId, boardHash: run.boardHash, rulesHash: run.rulesHash, result: run.result, isSampleData: run.isSampleData },
    motor: `${run.engine.name} ${run.engine.version}`, errorMotor: run.toolError?.message ?? run.notExecutedReason ?? null,
    hallazgos: run.findings.slice(0, 40).map((f) => ({ id: f.findingId, regla: f.ruleCode, mensaje: f.message, excluido: f.excluded, reporte: f.evidence.reportName, puntero: f.evidence.jsonPointer })),
    hallazgosOmitidos: Math.max(0, run.findings.length - 40), noComprobado: [...run.coverage.notChecked], propuestas,
    limites: ['El motor decide el resultado. Sin hallazgos no significa que la placa funcione.', 'Solo se ofrecen operaciones del catálogo para los hallazgos de esta revisión. Un objetivo fuera del catálogo requiere ingeniería adicional.', 'Testear no edita. Modificar requiere previsualización y aprobación de una propuesta ligada al hash de la base.', 'Repetir DRC conserva el proyecto completo si está vinculado a un producto generado. Las corridas importadas transportan PCB/proyecto/reglas disponibles; no incorporan esquemas ni bibliotecas locales. ERC, paridad, función y encaje no se ejecutan en este ensayo.'],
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
  return empaquetarAsistentePCB(run, modo, objetivo, placa);
}
