import { PcbQaRun, type PcbQaRun as Corrida } from '@/contracts/pcbqa';

export const MODOS_AGENTES = ['chat', 'testear', 'modificar', 'arreglar'] as const;
export type ModoAgentes = typeof MODOS_AGENTES[number];
export type SeleccionAgentes = { runId: string; productoId?: never } | { productoId: string; runId?: never };

export function seleccionAgentes(query: { runId?: string | string[]; productoId?: string | string[] }): SeleccionAgentes | null {
  if (typeof query.runId === 'string' && query.runId && query.productoId === undefined) return { runId: query.runId };
  if (typeof query.productoId === 'string' && query.productoId && query.runId === undefined) return { productoId: query.productoId };
  return null;
}

export function enlaceAgentes(seleccion?: SeleccionAgentes | null, modo: ModoAgentes = 'testear') {
  const query = new URLSearchParams({ modo });
  if (seleccion?.runId) query.set('runId', seleccion.runId);
  if (seleccion?.productoId) query.set('productoId', seleccion.productoId);
  return `/pcbqa/agentes?${query}`;
}

/** Un enlace nunca se sustituye por la última corrida disponible. */
export function corridaExacta(datos: unknown, runId: string): Corrida {
  if (!Array.isArray(datos)) throw Error('El registro de corridas no respondió con una lista.');
  const coincidencias = datos.filter(r => r?.runId === runId);
  if (coincidencias.length !== 1) throw Error('La corrida solicitada no está disponible de forma inequívoca. No se abrió otra en su lugar.');
  return PcbQaRun.parse(coincidencias[0]);
}

export function comprobarCorridaProducto(run: Corrida | null, productoId: string, boardHash: string | null): Corrida | null {
  if (!run) return null;
  if (run.revisionId !== productoId || run.boardHash !== boardHash || run.checkType !== 'pcb_drc') throw Error('La evidencia no coincide con la revisión y el hash solicitados.');
  return run;
}
