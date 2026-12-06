/** Índice de visibilidad separado de la evidencia inmutable de cada corrida. */
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, readdir, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PCBQA_ID_PATTERN, type PcbQaRun } from '@/contracts/pcbqa';
import { stateDir } from '@/server/state';
import { listarCorridas, leerOrigen, runIdValido } from './almacen';
import { listarComparaciones } from './comparar';

const Id = z.string().regex(PCBQA_ID_PATTERN);
export const AccionBiblioteca = z.strictObject({ accion: z.enum(['archivar', 'restaurar']), projectId: Id });
export const ConsultaBiblioteca = z.strictObject({ estado: z.enum(['activos', 'archivados', 'todos']).default('activos'), projectId: Id.optional() });
const Metadata = z.strictObject({ version: z.literal(1), projectId: Id, archivado: z.boolean(), actualizadoEn: z.iso.datetime() });
const Origen = z.object({ padreRunId: z.string().refine(runIdValido), padreBoardHash: z.string(), descripcion: z.string(), cambio: z.unknown() });
const Uuid = z.uuid();
const Sesion = z.object({ id: Uuid, idea: z.string(), actualizada: z.string(), isSampleData: z.boolean().default(false), productoId: Uuid.nullish() });
const Producto = z.object({ id: Uuid, sesionId: Uuid, creada: z.string(), boardHash: z.string().nullable(), isSampleData: z.boolean().default(false) });
type Estado = z.infer<typeof ConsultaBiblioteca>['estado'];

export class ErrorBiblioteca extends Error {
  constructor(message: string, public readonly status = 409) { super(message); }
}
const carpeta = () => path.join(stateDir(), 'pcbqa', 'biblioteca');
const archivo = (id: string) => path.join(carpeta(), `${createHash('sha256').update(id).digest('hex')}.json`);

async function leerMetadata(projectId: string) {
  try {
    // No seguir un enlace simbólico creado en lugar del índice.
    const handle = await open(archivo(projectId), constants.O_RDONLY | constants.O_NOFOLLOW);
    let texto: string;
    try { texto = await handle.readFile('utf8'); } finally { await handle.close(); }
    const resultado = Metadata.safeParse(JSON.parse(texto));
    if (!resultado.success || resultado.data.projectId !== projectId) throw new Error('Metadatos inválidos.');
    return { metadata: resultado.data, advertencia: null };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { metadata: null, advertencia: null };
    // Una lectura fallida deja el proyecto visible y bloquea las escrituras; nunca oculta evidencias.
    return { metadata: null, advertencia: `No se pudo leer el estado de ${projectId}; se muestra activo. Sus archivos están conservados.` };
  }
}

async function leerIndice<T>(directorio: string, nombre: string, schema: z.ZodType<T>) {
  const dir = path.join(stateDir(), directorio);
  const entradas = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const resultados = await Promise.all(entradas.filter((e) => e.isDirectory() && Uuid.safeParse(e.name).success).map(async (e) => {
    try {
      const parsed = schema.safeParse(JSON.parse(await readFile(path.join(dir, e.name, nombre), 'utf8')));
      return parsed.success && (parsed.data as { id: string }).id === e.name ? parsed.data : null;
    } catch { return null; }
  }));
  return resultados.filter((r) => r !== null) as T[];
}

function clasificarEnsayo(projectId: string, muestras: boolean[]) {
  const motivos: string[] = [];
  if (muestras.length && muestras.every(Boolean)) motivos.push('Todas las sesiones, revisiones y corridas registradas llevan isSampleData: true.');
  if (/^(?:test|prueba|ensayo|canario|auditoria)(?:[._-]|$)/i.test(projectId)) motivos.push('Identificador con prefijo explícito de ensayo.');
  return { valor: motivos.length > 0, motivos };
}

export async function listarBiblioteca(consulta: { estado?: Estado; projectId?: string } = {}) {
  const { estado, projectId } = ConsultaBiblioteca.parse(consulta);
  const [runs, comparaciones, sesiones, productos] = await Promise.all([
    listarCorridas(), listarComparaciones(), leerIndice('disenos', 'sesion.json', Sesion), leerIndice('productos', 'revision.json', Producto),
  ]);
  const grupos = new Map<string, PcbQaRun[]>();
  for (const run of runs) grupos.set(run.projectId, [...(grupos.get(run.projectId) ?? []), run]);
  for (const sesion of sesiones) if (!grupos.has(sesion.id)) grupos.set(sesion.id, []);
  for (const producto of productos) if (!grupos.has(producto.sesionId)) grupos.set(producto.sesionId, []);
  const advertencias: string[] = [];
  const todos = await Promise.all([...grupos].map(async ([id, historial]) => {
    const { metadata, advertencia } = await leerMetadata(id);
    if (advertencia) advertencias.push(advertencia);
    const sesion = sesiones.find((s) => s.id === id);
    const productosDelProyecto = productos.filter((p) => p.sesionId === id).sort((a, b) => b.creada.localeCompare(a.creada));
    const muestras = [...historial.map((r) => r.isSampleData), ...productosDelProyecto.map((p) => p.isSampleData), ...(sesion ? [sesion.isSampleData] : [])];
    const revisiones = new Map<string, { revisionId: string; revisionLabel: string; boardHash: string | null; runIds: string[]; productoId: string | null }>();
    for (const run of historial) {
      const key = JSON.stringify([run.revisionId, run.boardHash]);
      const revision = revisiones.get(key) ?? { revisionId: run.revisionId, revisionLabel: run.revisionLabel, boardHash: run.boardHash, runIds: [], productoId: null };
      revision.runIds.push(run.runId);
      revisiones.set(key, revision);
    }
    for (const p of productosDelProyecto) {
      const key = JSON.stringify([p.id, p.boardHash]);
      const revision = revisiones.get(key) ?? { revisionId: p.id, revisionLabel: p.boardHash ? 'Producto · CAD guardado' : 'Producto · CAD pendiente', boardHash: p.boardHash, runIds: [], productoId: p.id };
      revision.productoId = p.id;
      revisiones.set(key, revision);
    }
    const ids = new Set(historial.map((run) => run.runId));
    const origenes = (await Promise.all(historial.map(async (run) => {
      const origen = Origen.safeParse(await leerOrigen(run.runId));
      return origen.success ? { runId: run.runId, origen: origen.data } : null;
    }))).filter((origen) => origen !== null);
    return {
      projectId: id, archivado: metadata?.archivado ?? false,
      archivadoEn: metadata?.archivado ? metadata.actualizadoEn : null,
      // ERC pertenece al historial, pero no reemplaza el enlace principal al CAD de la última DRC.
      revisionCount: revisiones.size, runCount: historial.length, latestRun: historial.find((r) => r.checkType === 'pcb_drc') ?? historial[0] ?? null,
      sesionId: sesion?.id ?? null, idea: sesion?.idea ?? null, productoActualId: sesion?.productoId ?? productosDelProyecto[0]?.id ?? null,
      actualizada: [sesion?.actualizada, historial[0]?.startedAt, productosDelProyecto[0]?.creada].filter((v): v is string => !!v).sort().at(-1) ?? null,
      isSampleData: muestras.length > 0 && muestras.every(Boolean), candidatoEnsayo: clasificarEnsayo(id, muestras),
      revisiones: [...revisiones.values()], runs: historial, origenes,
      comparaciones: comparaciones.filter((c) => ids.has(c.baseRunId) || ids.has(c.headRunId)),
    };
  }));
  todos.sort((a, b) => (b.actualizada ?? '').localeCompare(a.actualizada ?? ''));
  return {
    proyectos: todos.filter((p) => (!projectId || p.projectId === projectId) && (estado === 'todos' || p.archivado === (estado === 'archivados'))),
    totales: { activos: todos.filter((p) => !p.archivado).length, archivados: todos.filter((p) => p.archivado).length },
    advertencias,
  };
}

export type ProyectoBiblioteca = Awaited<ReturnType<typeof listarBiblioteca>>['proyectos'][number];
export type Biblioteca = Awaited<ReturnType<typeof listarBiblioteca>>;

export async function cambiarArchivoProyecto(entrada: z.infer<typeof AccionBiblioteca>) {
  const { projectId, accion } = AccionBiblioteca.parse(entrada);
  const existe = (await listarBiblioteca({ estado: 'todos', projectId })).proyectos.length > 0;
  if (!existe) throw new ErrorBiblioteca('El proyecto no existe en las corridas del servidor.', 404);
  await mkdir(carpeta(), { recursive: true });
  const destino = archivo(projectId);
  const temporal = `${destino}.${randomUUID()}.tmp`;
  try {
    const anterior = await leerMetadata(projectId);
    if (anterior.advertencia) throw new ErrorBiblioteca(anterior.advertencia);
    const archivado = accion === 'archivar';
    if (anterior.metadata?.archivado !== archivado) {
      const handle = await open(temporal, 'wx', 0o600);
      try {
        await handle.writeFile(JSON.stringify({ version: 1, projectId, archivado, actualizadoEn: new Date().toISOString() }, null, 2));
        await handle.sync();
      } finally { await handle.close(); }
      // Un archivo por proyecto: no hay un índice global que pueda perder actualizaciones ajenas.
      // Sobre el mismo proyecto gana la última publicación atómica, sin locks huérfanos al reiniciar.
      await rename(temporal, destino);
    }
  } finally {
    await unlink(temporal).catch(() => {});
  }
  const resultado = await listarBiblioteca({ estado: 'todos', projectId });
  return resultado.proyectos[0];
}
