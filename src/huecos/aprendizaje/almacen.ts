/**
 * Hueco 7 · Aprendizaje. Guarda la decisión de la persona sobre cada propuesta, junto al paquete
 * y la respuesta que la originaron, en `<stateDir>/pcbqa/aprendizaje/<id>.json`. Solo servidor.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PaqueteContexto } from '@/huecos/contexto/paquete';
import { RespuestaAgente } from '@/huecos/agente/validar';
import { stateDir } from '@/server/state';

export const DECISION_VERSION = 'pcbqa.aprendizaje.v1' as const;

export const Decision = z.object({
  version: z.literal(DECISION_VERSION),
  id: z.string(),
  guardadoEn: z.string(),
  decision: z.enum(['aprobada', 'rechazada']),
  motivo: z.string().min(1).max(2000),
  /** Copia del origen, para filtrar sin abrir el paquete. */
  runId: z.string(),
  findingId: z.string(),
  ruleCode: z.string(),
  isSampleData: z.boolean(),
  paquete: PaqueteContexto,
  respuesta: RespuestaAgente,
}).strict();
export type Decision = z.infer<typeof Decision>;

const ID = /^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$/;

export const dirAprendizaje = () => path.join(stateDir(), 'pcbqa', 'aprendizaje');

export async function guardarDecision(entrada: {
  decision: Decision['decision'];
  motivo: string;
  paquete: PaqueteContexto;
  respuesta: RespuestaAgente;
}): Promise<Decision> {
  const ahora = new Date();
  const id = `${ahora.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${randomUUID().slice(0, 8)}`;
  const d = Decision.parse({
    version: DECISION_VERSION,
    id,
    guardadoEn: ahora.toISOString(),
    decision: entrada.decision,
    motivo: entrada.motivo.trim(),
    runId: entrada.paquete.origen.runId,
    findingId: entrada.paquete.hallazgo.findingId,
    ruleCode: entrada.paquete.hallazgo.ruleCode,
    isSampleData: entrada.paquete.origen.isSampleData,
    paquete: entrada.paquete,
    respuesta: entrada.respuesta,
  });
  const dir = dirAprendizaje();
  await mkdir(dir, { recursive: true });
  // Escritura atómica: un archivo a medias nunca queda con el nombre final.
  const tmp = path.join(dir, `.${id}.tmp`);
  await writeFile(tmp, `${JSON.stringify(d, null, 2)}\n`, 'utf8');
  await rename(tmp, path.join(dir, `${id}.json`));
  return d;
}

export interface Lectura {
  decisiones: Decision[];
  /** Archivos que estaban en la carpeta y no se pudieron leer. No se ocultan. */
  ilegibles: string[];
}

export async function listarDecisiones(filtro: { runId?: string; findingId?: string } = {}): Promise<Lectura> {
  let nombres: string[];
  try {
    nombres = await readdir(dirAprendizaje());
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { decisiones: [], ilegibles: [] };
    throw e;
  }
  const decisiones: Decision[] = [];
  const ilegibles: string[] = [];
  for (const n of nombres) {
    if (!n.endsWith('.json') || !ID.test(n.slice(0, -5))) continue;
    try {
      const d = Decision.parse(JSON.parse(await readFile(path.join(dirAprendizaje(), n), 'utf8')));
      if (filtro.runId && d.runId !== filtro.runId) continue;
      if (filtro.findingId && d.findingId !== filtro.findingId) continue;
      decisiones.push(d);
    } catch {
      ilegibles.push(n);
    }
  }
  decisiones.sort((a, b) => b.guardadoEn.localeCompare(a.guardadoEn));
  return { decisiones, ilegibles };
}
