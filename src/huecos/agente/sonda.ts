import type { Sonda } from '@/contracts/huecos';
import { listarDecisiones } from '@/huecos/aprendizaje/almacen';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { stateDir } from '@/server/state';
import { conexionAsistentePCB } from './asistente-pcb';

/** Anunciar el modelo no prueba una respuesta ni datos reales pasando por el hueco. */
export const sonda: Sonda = async () => {
  const ruta = '/pcbqa/agentes';
  let conexion;
  try { conexion = await conexionAsistentePCB(); } catch (e) { return { tipo: 'error', detalle: e instanceof Error ? e.message : 'No se pudo comprobar el agente configurado.', ruta }; }
  if (!conexion.disponible) return { tipo: 'error', detalle: conexion.detalle, ruta };
  const { decisiones } = await listarDecisiones();
  const realesLegacy = decisiones.filter((d) => !d.isSampleData && !d.respuesta.modelo.startsWith('falso')).length;
  const dir = path.join(stateDir(), 'asistentes-pcb');
  const ids = (await readdir(dir).catch(() => [])).filter(id => /^[a-f0-9-]{36}\.json$/.test(id)).slice(-1000);
  const registros = await Promise.all(ids.map(async id => { try { const raw = await readFile(path.join(dir, id), 'utf8'); if (raw.length > 64 * 1024) return null; return JSON.parse(raw) as { isSampleData?: boolean; registro?: { modelo?: string } }; } catch { return null; } }));
  const respuestas = registros.filter(r => r?.registro?.modelo && !r.registro.modelo.startsWith('falso'));
  const reales = respuestas.filter(r => r?.isSampleData === false).length + realesLegacy;
  if (reales) return { tipo: 'conectado', detalle: `${reales} respuestas registradas de un modelo real con evidencia real. ${conexion.modelo} disponible; cada consulta valida su respuesta.`, ruta };
  if (respuestas.length) return { tipo: 'ejemplo', detalle: `${conexion.modelo} disponible y con respuestas registradas. Aún no hay evidencia rotulada de uso con una PCB real; los ensayos de ejemplo no la sustituyen.`, ruta };
  return { tipo: 'sin_conectar', detalle: `${conexion.detalle} Comprueba la conexión en Agentes y consulta una revisión para registrar evidencia.`, ruta };
};
