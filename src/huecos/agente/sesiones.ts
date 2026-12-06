/**
 * Sesiones persistentes del chat: una sesión del CLI de Claude por proyecto, retomada en cada mensaje
 * con `--resume`. El mapa proyecto → sesión vive en `<stateDir>/pcbqa/chat/sesiones.json`; la conversación
 * la guarda el propio CLI. Solo el servidor lee y escribe este archivo.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_ID_PATTERN } from '@/contracts/pcbqa';
import { stateDir } from '@/server/state';

export interface Sesion { sessionId: string; creada: string; mensajes: number; ultimo: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const archivo = () => path.join(stateDir(), 'pcbqa', 'chat', 'sesiones.json');

async function leerTodas(): Promise<Record<string, Sesion>> {
  try {
    const d = JSON.parse(await readFile(archivo(), 'utf8')) as Record<string, Sesion>;
    return Object.fromEntries(Object.entries(d).filter(([k, v]) => PCBQA_ID_PATTERN.test(k) && UUID.test(v?.sessionId ?? '')));
  } catch {
    return {};
  }
}
async function escribirTodas(t: Record<string, Sesion>): Promise<void> {
  await mkdir(path.dirname(archivo()), { recursive: true });
  await writeFile(archivo(), JSON.stringify(t, null, 2));
}

export async function leerSesion(projectId: string): Promise<Sesion | null> {
  if (!PCBQA_ID_PATTERN.test(projectId)) return null;
  return (await leerTodas())[projectId] ?? null;
}

/** Sesión del proyecto; si no hay, prepara una nueva (se guarda cuando el CLI responde). */
export async function sesionPara(projectId: string): Promise<{ sesion: Sesion; nueva: boolean }> {
  const s = await leerSesion(projectId);
  if (s) return { sesion: s, nueva: false };
  const ahora = new Date().toISOString();
  return { sesion: { sessionId: randomUUID(), creada: ahora, mensajes: 0, ultimo: ahora }, nueva: true };
}

export async function registrarMensaje(projectId: string, s: Sesion): Promise<Sesion> {
  const t = await leerTodas();
  const nueva = { ...s, mensajes: s.mensajes + 1, ultimo: new Date().toISOString() };
  t[projectId] = nueva;
  await escribirTodas(t);
  return nueva;
}

export async function olvidarSesion(projectId: string): Promise<void> {
  const t = await leerTodas();
  delete t[projectId];
  await escribirTodas(t);
}

/** Un mensaje a la vez por proyecto: dos procesos sobre la misma sesión la duplicarían. */
const ocupados = new Set<string>();
export function tomarTurno(projectId: string): boolean {
  if (ocupados.has(projectId)) return false;
  ocupados.add(projectId);
  return true;
}
export function soltarTurno(projectId: string): void {
  ocupados.delete(projectId);
}
