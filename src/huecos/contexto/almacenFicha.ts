/**
 * Hueco 5 · Contexto. Guarda la ficha de producto en `<stateDir>/pcbqa/fichas/<id>.json`.
 * Solo servidor. La ficha se reconstruye desde las respuestas: lo que mande el navegador
 * como «campos» no se guarda tal cual.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stateDir } from '@/server/state';
import { FICHA_VERSION, FichaGuardada, podar, recorrer, Respuesta, revisarRespuesta, type Respuestas } from './entrevista';

const ID = /^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$/;
export const dirFichas = () => path.join(stateDir(), 'pcbqa', 'fichas');

export type ResultadoFicha = { ok: true; ficha: FichaGuardada } | { ok: false; motivo: string };

export async function guardarFicha(entrada: unknown): Promise<ResultadoFicha> {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) return { ok: false, motivo: 'Se esperaba { respuestas }.' };
  const crudas = (entrada as { respuestas?: unknown }).respuestas;
  if (!crudas || typeof crudas !== 'object' || Array.isArray(crudas)) return { ok: false, motivo: 'Faltan las respuestas.' };
  const respuestas: Respuestas = {};
  for (const [k, v] of Object.entries(crudas)) {
    const r = Respuesta.safeParse(v);
    if (!r.success) return { ok: false, motivo: `La respuesta «${k}» no tiene el formato esperado.` };
    respuestas[k] = r.data;
  }
  const limpias = podar(respuestas);
  const e = recorrer(limpias);
  if (!e.completa) {
    const dada = limpias[e.siguiente.id];
    const motivo = dada ? revisarRespuesta(e.siguiente, dada) : null;
    return { ok: false, motivo: motivo ? `«${e.siguiente.texto}»: ${motivo}` : `La entrevista no está completa: falta «${e.siguiente.texto}».` };
  }

  const ahora = new Date();
  const id = `${ahora.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${randomUUID().slice(0, 8)}`;
  const ficha = FichaGuardada.parse({
    version: FICHA_VERSION, id, guardadoEn: ahora.toISOString(), modo: e.modo, respuestas: limpias, campos: e.campos, abiertas: e.abiertas,
  });
  const dir = dirFichas();
  await mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.${id}.tmp`);
  await writeFile(tmp, `${JSON.stringify(ficha, null, 2)}\n`, 'utf8');
  await rename(tmp, path.join(dir, `${id}.json`));
  return { ok: true, ficha };
}

/** La ficha más reciente que se puede leer, o null. Los ids ordenan por fecha. */
export async function leerUltimaFicha(): Promise<FichaGuardada | null> {
  let nombres: string[];
  try {
    nombres = await readdir(dirFichas());
  } catch {
    return null;
  }
  const ids = nombres.filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)).filter((i) => ID.test(i)).sort().reverse();
  for (const id of ids) {
    try {
      const f = FichaGuardada.safeParse(JSON.parse(await readFile(path.join(dirFichas(), `${id}.json`), 'utf8')));
      if (f.success) return f.data;
    } catch {
      // Un archivo ilegible no tapa a los demás.
    }
  }
  return null;
}
