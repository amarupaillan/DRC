/**
 * Cliente del puente «Mi PC» (`npm run puente`): el chat del panel habla directo con Claude Code en el
 * Mac de la persona. Vercel no participa: la URL y el token llegan en el fragmento (#puente=…) del
 * enlace que imprime el puente, que nunca viaja al servidor, y quedan en localStorage de este navegador.
 */

export interface Puente { url: string; token: string }
export interface EstadoPuente { ok: true; agente: string; version: string | null; carpeta: string; rama: string | null; equipo: string; ocupado: boolean; sesion: { id: string; mensajes: number } | null }
export interface RespuestaPuente { texto: string; modelo: string; ms: number; pasos: string[]; sesion: { id: string; nueva: boolean; mensajes: number }; rama: string | null }
export interface IntercambioPuente { fecha: string; mensaje: string; respuesta: RespuestaPuente }

const CLAVE = 'drc-puente-pc';

function decodificar(dato: string): Puente | null {
  try {
    const b64 = dato.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
    const d = JSON.parse(new TextDecoder().decode(bytes)) as { u?: unknown; t?: unknown };
    if (typeof d.u !== 'string' || typeof d.t !== 'string' || !/^https?:\/\//.test(d.u)) return null;
    return { url: d.u.replace(/\/$/, ''), token: d.t };
  } catch {
    return null;
  }
}

/**
 * Si la página se abrió con el enlace del puente, lo guarda en cuanto carga el módulo. El hash se
 * limpia después de hidratar (`limpiarEnlace`), porque el router de Next restaura la URL inicial.
 */
let enlaceRecibido = false;
function capturarEnlace() {
  if (typeof window === 'undefined') return;
  const m = /^#puente=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if (!m) return;
  enlaceRecibido = true;
  const p = decodificar(m[1]);
  if (p) try { localStorage.setItem(CLAVE, JSON.stringify(p)); } catch { /* sin almacenamiento: no queda conectado */ }
}
capturarEnlace();
// Un enlace nuevo abierto en la misma pestaña solo cambia el hash: se guarda y se recarga para reconectar.
if (typeof window !== 'undefined') addEventListener('hashchange', () => { if (location.hash.startsWith('#puente=')) { capturarEnlace(); location.reload(); } });

/** Quita el token de la URL y abre la hoja del chat (#chat). Se llama al montar el chat. */
export function limpiarEnlace() {
  if (!enlaceRecibido) return;
  setTimeout(() => {
    enlaceRecibido = false;
    history.replaceState(null, '', `${location.pathname}${location.search}#chat`);
    dispatchEvent(new HashChangeEvent('hashchange'));
  }, 60);
}

export function leerPuente(): Puente | null {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Puente | null;
    return d && typeof d.url === 'string' && typeof d.token === 'string' ? d : null;
  } catch {
    return null;
  }
}

export function olvidarPuente() {
  try { localStorage.removeItem(CLAVE); } catch { /* nada que borrar */ }
}

const cabeceras = (p: Puente, json = false): HeadersInit => ({ Authorization: `Bearer ${p.token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) });

async function pedir<T>(p: Puente, ruta: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${p.url}${ruta}`, { ...init, cache: 'no-store', headers: { ...cabeceras(p, !!init.body), ...init.headers } });
  const d = await res.json().catch(() => null);
  if (!res.ok) throw new Error(d?.error ?? `El puente respondió ${res.status}.`);
  return d as T;
}

export const estadoPuente = (p: Puente) => pedir<EstadoPuente>(p, '/estado', { signal: AbortSignal.timeout(4000) });
export const historialPuente = (p: Puente) => pedir<{ sesion: EstadoPuente['sesion']; intercambios: IntercambioPuente[] }>(p, '/historial');
export const nuevaSesionPuente = (p: Puente) => pedir<{ ok: true }>(p, '/sesion', { method: 'DELETE' });
export const detenerPuente = (p: Puente) => pedir<{ ok: true; detenido: boolean }>(p, '/detener', { method: 'POST' });

/** Manda un mensaje a Claude Code y entrega los pasos en vivo (Server-Sent Events). */
export async function enviarAlPuente(p: Puente, texto: string, contexto: string, alPaso: (t: string) => void): Promise<RespuestaPuente> {
  const res = await fetch(`${p.url}/mensaje`, { method: 'POST', cache: 'no-store', headers: cabeceras(p, true), body: JSON.stringify({ texto, contexto }) });
  if (!res.ok || !res.body) {
    const d = await res.json().catch(() => null);
    throw new Error(d?.error ?? `El puente respondió ${res.status}.`);
  }
  const lector = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', final: RespuestaPuente | null = null, fallo: string | null = null;
  for (;;) {
    const { value, done } = await lector.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let corte;
    while ((corte = buf.indexOf('\n\n')) >= 0) {
      const bloque = buf.slice(0, corte); buf = buf.slice(corte + 2);
      const evento = /^event: (.+)$/m.exec(bloque)?.[1];
      const datos = /^data: (.+)$/m.exec(bloque)?.[1];
      if (!evento || !datos) continue;
      const d = JSON.parse(datos);
      if (evento === 'paso') alPaso(String(d.texto));
      else if (evento === 'fin') final = d as RespuestaPuente;
      else if (evento === 'error') fallo = String(d.error);
    }
  }
  if (fallo) throw new Error(fallo);
  if (!final) throw new Error('La conexión con el puente se cortó antes de la respuesta. Si Claude Code siguió trabajando, la respuesta aparece al reabrir el chat.');
  return final;
}
