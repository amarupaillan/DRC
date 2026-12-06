/**
 * Hueco 5 · Contexto. Arma el paquete que recibe el agente a partir de UN hallazgo y de lo que
 * la persona cuenta de su placa. Solo la evidencia mínima del hallazgo (RU-31): ni el diseño,
 * ni las rutas o nombres de archivo, ni los demás hallazgos, ni credenciales.
 * La persona ve este objeto entero antes de enviarlo.
 */
import { z } from 'zod';
import {
  PcbQaCheckType,
  PcbQaFindingItem,
  PcbQaPosition,
  PcbQaSection,
  PcbQaSeverity,
  type PcbQaFinding,
  type PcbQaRun,
} from '@/contracts/pcbqa';
import { INSTRUCCIONES_SKILL_EXPLICAR, SKILLS_AGENTE } from '@/huecos/agente/skills';

export const PAQUETE_VERSION = 'pcbqa.contexto.v1' as const;
/** Tope del paquete serializado. Un hallazgo con su fragmento cabe holgado; un diseño completo no. */
export const PAQUETE_MAX_BYTES = 32 * 1024;

export const TIPOS_PLACA = {
  sin_especificar: 'Sin especificar',
  placa_base: 'Placa base',
  modulo_procesador: 'Módulo de procesador',
  alimentacion: 'Fuente / alimentación',
  radiofrecuencia: 'Radiofrecuencia',
  otra: 'Otra',
} as const;
export type TipoPlaca = keyof typeof TIPOS_PLACA;

export const DatosPersona = z.object({
  tipoPlaca: z.enum(Object.keys(TIPOS_PLACA) as [TipoPlaca, ...TipoPlaca[]]),
  fabricante: z.string().max(200),
  notas: z.string().max(2000),
}).strict();
export type DatosPersona = z.infer<typeof DatosPersona>;

/** Lo que el agente debe cumplir. Viaja dentro del paquete para que la persona lo lea también. */
export const INSTRUCCIONES_AGENTE = [
  `Skill activa: ${SKILLS_AGENTE.explicarHallazgo.id}.`,
  'El resultado lo decide el motor. No declares que la placa pasa ni que funciona.',
  'Cita el código de regla, el mensaje exacto del motor y el puntero de evidencia de este paquete.',
  'No agregues cifras, coordenadas ni referencias que no estén en la evidencia.',
  'No propongas relajar, excluir ni saltarse una regla. Si el cambio obvio rompe otra regla, dilo.',
  'Toda propuesta requiere aprobación humana: requiresHumanApproval es siempre true.',
  'Si viene la ficha de producto, respétala. Un campo en null es desconocido: no lo supongas, pregúntalo.',
  ...INSTRUCCIONES_SKILL_EXPLICAR,
] as const;

/** Resumen de la ficha de producto (entrevista) que acompaña al hallazgo: solo campos con su origen. */
export const FichaParaAgente = z.object({
  fichaId: z.string(),
  modo: z.enum(['idea', 'placa']),
  campos: z.array(z.object({ campo: z.string(), valor: z.unknown(), origen: z.enum(['usuario', 'no_sabe']) }).strict()).max(40),
  abiertas: z.array(z.string()).max(40),
}).strict();
export type FichaParaAgente = z.infer<typeof FichaParaAgente>;

export const PaqueteContexto = z.object({
  version: z.literal(PAQUETE_VERSION),
  origen: z.object({
    runId: z.string(),
    projectId: z.string(),
    revisionId: z.string(),
    checkType: PcbQaCheckType,
    engine: z.string(),
    boardHash: z.string(),
    rulesHash: z.string().nullable(),
    isSampleData: z.boolean(),
  }).strict(),
  hallazgo: z.object({
    findingId: z.string(),
    ruleCode: z.string(),
    section: PcbQaSection,
    severity: PcbQaSeverity,
    engineSeverity: z.string(),
    message: z.string(),
    excluded: z.boolean(),
    items: z.array(PcbQaFindingItem),
    location: PcbQaPosition.nullable(),
    references: z.array(z.string()),
    evidence: z.object({ reportName: z.string(), jsonPointer: z.string(), raw: z.unknown() }).strict(),
  }).strict(),
  cobertura: z.object({ notChecked: z.array(z.string()) }).strict(),
  persona: DatosPersona,
  /** Ausente si la persona no hizo la entrevista. Lo que no sabe viaja como null, nunca inventado. */
  ficha: FichaParaAgente.optional(),
  instrucciones: z.array(z.string()),
}).strict();
export type PaqueteContexto = z.infer<typeof PaqueteContexto>;

/** Patrones de credenciales. Si las notas traen una, el paquete no se arma. */
const CREDENCIALES: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'una clave privada'],
  [/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/, 'una clave de API'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'una clave de AWS'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/, 'un token de GitHub'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, 'un token de Slack'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./, 'un JWT'],
  [/\b(?:password|passwd|pwd|contraseña|clave|api[_-]?key|token|secret|secreto)\s*[:=]\s*\S+/i, 'una contraseña o token'],
];

export function buscarCredencial(texto: string): string | null {
  for (const [re, que] of CREDENCIALES) if (re.test(texto)) return que;
  return null;
}

export type ResultadoPaquete = { ok: true; paquete: PaqueteContexto; bytes: number } | { ok: false; motivo: string };

/** Revisa un paquete que llega de afuera (por ejemplo, al servidor) antes de usarlo. */
export function validarPaquete(raw: unknown): ResultadoPaquete {
  const p = PaqueteContexto.safeParse(raw);
  if (!p.success) {
    const i = p.error.issues[0];
    return { ok: false, motivo: `El paquete no cumple ${PAQUETE_VERSION}: ${i.path.join('.') || '(raíz)'} · ${i.message}` };
  }
  const json = JSON.stringify(p.data);
  const cred = buscarCredencial(json);
  if (cred) return { ok: false, motivo: `Lo que contaste de la placa parece incluir ${cred}. Quítalo: el paquete no viaja con credenciales.` };
  if (/\(\s*kicad_(?:pcb|sch)\b/i.test(json)) return { ok: false, motivo: 'El paquete incluye un diseño KiCad completo. Envía solo el fragmento del hallazgo.' };
  const bytes = new TextEncoder().encode(json).length;
  if (bytes > PAQUETE_MAX_BYTES) return { ok: false, motivo: `El paquete pesa ${bytes} bytes y el tope es ${PAQUETE_MAX_BYTES}: lleva más que la evidencia mínima.` };
  return { ok: true, paquete: p.data, bytes };
}

export function armarPaquete(run: PcbQaRun, finding: PcbQaFinding, persona: DatosPersona, ficha?: FichaParaAgente | null): ResultadoPaquete {
  if (!run.findings.some((f) => f.findingId === finding.findingId)) {
    return { ok: false, motivo: `El hallazgo ${finding.findingId} no pertenece a la corrida ${run.runId}.` };
  }
  return validarPaquete({
    version: PAQUETE_VERSION,
    origen: {
      runId: run.runId,
      projectId: run.projectId,
      revisionId: run.revisionId,
      checkType: run.checkType,
      engine: `${run.engine.name} ${run.engine.version}`,
      boardHash: run.boardHash,
      rulesHash: run.rulesHash,
      isSampleData: run.isSampleData,
    },
    hallazgo: {
      findingId: finding.findingId,
      ruleCode: finding.ruleCode,
      section: finding.section,
      severity: finding.severity,
      engineSeverity: finding.engineSeverity,
      message: finding.message,
      excluded: finding.excluded,
      items: finding.items,
      location: finding.location,
      references: finding.references,
      evidence: { reportName: finding.evidence.reportName, jsonPointer: finding.evidence.jsonPointer, raw: finding.evidence.raw },
    },
    cobertura: { notChecked: run.coverage.notChecked },
    persona: { tipoPlaca: persona.tipoPlaca, fabricante: persona.fabricante.trim(), notas: persona.notas.trim() },
    ...(ficha ? { ficha } : {}),
    instrucciones: [...INSTRUCCIONES_AGENTE],
  });
}
