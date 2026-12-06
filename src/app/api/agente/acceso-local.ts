/** Diseño y asistentes usan servicios locales, incluso cuando next start sirve la demo. */
export function accesoAgenteLocal(request: Request) {
  if (process.env.NODE_ENV === 'production' && process.env.PCBQA_LOCAL_DESIGN !== '1') {
    return Response.json({ error: 'El diseño y los asistentes locales no están habilitados. Inicia el servidor local con PCBQA_LOCAL_DESIGN=1.' }, { status: 503 });
  }
  const url = new URL(request.url), origin = request.headers.get('origin');
  // Next puede normalizar request.url a localhost aunque el navegador use 127.0.0.1.
  // Host conserva el destino HTTP real; no se confía en cabeceras forwarded.
  const host = (request.headers.get('host') ?? url.host).toLowerCase();
  const esLocal = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host);
  let mismoOrigen = !origin;
  if (origin) try { const o = new URL(origin); mismoOrigen = o.protocol === url.protocol && o.host.toLowerCase() === host && o.origin === origin; } catch { /* origen inválido */ }
  if (!esLocal || !mismoOrigen) return Response.json({ error: 'Solo se permite el origen local de la aplicación.' }, { status: 403 });
  return null;
}
