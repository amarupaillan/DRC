/** Utilidades de las rutas del ejecutor: respuestas literales y origen local para lo que escribe. */
export const error = (status: number, mensaje: string) => Response.json({ error: mensaje }, { status });

/** Las rutas que crean corridas solo aceptan peticiones del mismo origen (el panel local). */
export function mismoOrigen(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.get('host'); } catch { return false; }
}
