/**
 * Deshacer y rehacer en el panel. Ninguna edición modifica una placa: cada cambio crea una revisión
 * nueva (una corrida hija o una copia de la Pi 4 por hash). Deshacer vuelve a la revisión de la que
 * partió el cambio y rehacer regresa a la copia. Nada se borra: las dos revisiones siguen guardadas.
 */

/** Qué placa está activa: una corrida del servidor o una revisión de la Pi 4 (`''` = la original). */
export type Paso = { tipo: 'corrida'; id: string } | { tipo: 'pi4'; id: string };
export interface Historial { atras: Paso[]; adelante: Paso[] }

export const HISTORIAL_VACIO: Historial = { atras: [], adelante: [] };
/** Tope de pasos guardados por lado, para que una sesión larga no crezca sin límite. */
export const MAX_PASOS = 50;

export const mismoPaso = (a: Paso | null, b: Paso | null) => !!a && !!b && a.tipo === b.tipo && a.id === b.id;

/** Un cambio llevó la vista de `desde` a `hacia`. Lo rehecho antes deja de valer. */
export function registrar(h: Historial, desde: Paso | null, hacia: Paso): Historial {
  if (!desde || mismoPaso(desde, hacia)) return h;
  return { atras: [...h.atras, desde].slice(-MAX_PASOS), adelante: [] };
}

/**
 * Paso al que vuelve «Deshacer» desde `actual`. Si la sesión no registró nada (se recargó la página o
 * la revisión se eligió en la lista) y la revisión viene de una edición, vuelve a su revisión padre.
 */
export function destinoDeshacer(h: Historial, actual: Paso | null, padre: Paso | null): Paso | null {
  if (!actual) return null;
  return h.atras.at(-1) ?? (padre && !mismoPaso(padre, actual) ? padre : null);
}

export const destinoRehacer = (h: Historial, actual: Paso | null): Paso | null => (actual ? h.adelante.at(-1) ?? null : null);

export function deshacer(h: Historial, actual: Paso, padre: Paso | null): { historial: Historial; destino: Paso } | null {
  const destino = destinoDeshacer(h, actual, padre);
  if (!destino) return null;
  const atras = h.atras.length ? h.atras.slice(0, -1) : h.atras;
  return { destino, historial: { atras, adelante: [...h.adelante, actual].slice(-MAX_PASOS) } };
}

export function rehacer(h: Historial, actual: Paso): { historial: Historial; destino: Paso } | null {
  const destino = destinoRehacer(h, actual);
  if (!destino) return null;
  return { destino, historial: { atras: [...h.atras, actual].slice(-MAX_PASOS), adelante: h.adelante.slice(0, -1) } };
}

/** Pasos que ya no existen (una corrida borrada del servidor) se quitan para no ofrecer un destino roto. */
export function depurar(h: Historial, existe: (p: Paso) => boolean): Historial {
  const atras = h.atras.filter(existe), adelante = h.adelante.filter(existe);
  return atras.length === h.atras.length && adelante.length === h.adelante.length ? h : { atras, adelante };
}

/**
 * Ctrl/Cmd+Z deshace; Ctrl/Cmd+Shift+Z y Ctrl+Y rehacen. Dentro de un campo de texto el atajo es del
 * campo (deshace lo escrito), no del panel.
 */
export function atajo(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>, enCampo: boolean): 'deshacer' | 'rehacer' | null {
  if (enCampo || e.altKey || !(e.metaKey || e.ctrlKey)) return null;
  const k = e.key.toLowerCase();
  if (k === 'z') return e.shiftKey ? 'rehacer' : 'deshacer';
  if (k === 'y' && e.ctrlKey && !e.metaKey && !e.shiftKey) return 'rehacer';
  return null;
}

/** El foco está en algo que tiene su propio deshacer (texto editable). */
export function esCampoEditable(el: Element | null): boolean {
  if (!el) return false;
  const h = el as HTMLElement;
  if (h.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName !== 'INPUT') return false;
  const tipo = (el as HTMLInputElement).type;
  return !['button', 'checkbox', 'radio', 'range', 'reset', 'submit', 'color', 'file', 'image'].includes(tipo);
}
