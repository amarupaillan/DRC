/**
 * Corrida real a partir de una referencia versionada del repo (hoy solo la CM4 IO), para poder editarla
 * en el panel como cualquier otra corrida. Las rutas son fijas del repo: nada del usuario llega al disco ni al motor.
 * El original no se modifica: `crearCorrida` trabaja sobre una copia en `<stateDir>/pcbqa/runs/<runId>/`.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { PcbQaRun as Run } from '@/contracts/pcbqa';
import { referenciaKiCad } from '@/server/kicad/referencias';
import { listarCorridas } from './almacen';
import { carpetaCorridas, crearCorrida } from './ejecutar';

export const REFERENCIAS_EDITABLES = ['cm4io'] as const;
export type ReferenciaEditable = (typeof REFERENCIAS_EDITABLES)[number];

const PROYECTOS: Record<ReferenciaEditable, { projectId: string; revisionId: string; revisionLabel: string }> = {
  cm4io: { projectId: 'cm4io', revisionId: 'cm4io-v5', revisionLabel: 'Raspberry Pi CM4 IO · original' },
};

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const enCurso = new Map<string, Promise<{ run: Run; creada: boolean }>>();

/**
 * Devuelve la corrida de la referencia. Si ya hay una del mismo proyecto, revisión y `boardHash` que no sea
 * `tool_error`, la reutiliza (`creada: false`); si no, ejecuta el DRC real sobre una copia (`creada: true`).
 */
export function corridaDesdeReferencia(id: ReferenciaEditable, carpeta = carpetaCorridas()): Promise<{ run: Run; creada: boolean }> {
  const clave = `${id}:${carpeta}`;
  const previa = enCurso.get(clave);
  if (previa) return previa;
  const p = resolver(id, carpeta).finally(() => enCurso.delete(clave));
  enCurso.set(clave, p);
  return p;
}

async function resolver(id: ReferenciaEditable, carpeta: string): Promise<{ run: Run; creada: boolean }> {
  const ref = referenciaKiCad(id);
  const meta = PROYECTOS[id];
  if (!ref || !meta) throw new Error(`Referencia no editable: ${id}`);
  const rutaPlaca = path.join(/* turbopackIgnore: true */ process.cwd(), 'pcbqa', ref.archivo);
  const rutaProyecto = rutaPlaca.replace(/\.kicad_pcb$/, '.kicad_pro');
  const placa = await readFile(rutaPlaca);
  const proyecto = await readFile(rutaProyecto).catch(() => null);
  const boardHash = sha(placa);

  const existente = (await listarCorridas(carpeta)).find((r) =>
    r.projectId === meta.projectId && r.revisionId === meta.revisionId && r.boardHash === boardHash && r.result !== 'tool_error');
  if (existente) return { run: existente, creada: false };

  const { run } = await crearCorrida({
    board: { nombre: path.basename(rutaPlaca), datos: placa },
    project: proyecto ? { nombre: path.basename(rutaProyecto), datos: proyecto } : null,
    projectId: meta.projectId, revisionId: meta.revisionId, revisionLabel: meta.revisionLabel, carpeta,
  });
  return { run, creada: true };
}
