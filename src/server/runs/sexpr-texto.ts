/**
 * Recorre los bloques de primer nivel de `(kicad_pcb …)` sobre el texto, sin reescribirlo.
 * Sirve para leer un bloque tal cual (reglas congeladas) o reemplazarlo en una copia (edición)
 * sin pasar por un serializador que pueda cambiar el resto del archivo.
 */
export interface Bloque { inicio: number; fin: number; cabeza: string; texto: string }

/** Índice del paréntesis que cierra el que abre en `desde`. Respeta cadenas con escapes. */
function cierre(src: string, desde: number): number {
  let prof = 0;
  for (let i = desde; i < src.length; i++) {
    const c = src.charCodeAt(i);
    if (c === 34) {
      for (i++; i < src.length; i++) {
        const d = src.charCodeAt(i);
        if (d === 92) i++;
        else if (d === 34) break;
      }
    } else if (c === 40) prof++;
    else if (c === 41 && --prof === 0) return i;
  }
  throw new Error('Paréntesis sin cerrar: el archivo parece truncado.');
}

/** Bloques hijos directos de `(kicad_pcb …)`, con su posición en el texto. */
export function bloquesPlaca(src: string): { raiz: { inicio: number; fin: number }; hijos: Bloque[] } {
  const ini = src.indexOf('(kicad_pcb');
  if (ini < 0) throw new Error('No es un archivo .kicad_pcb: falta el bloque (kicad_pcb …).');
  const fin = cierre(src, ini);
  const hijos: Bloque[] = [];
  for (let i = ini + 1; i < fin; i++) {
    const c = src.charCodeAt(i);
    if (c === 34) { // cadena suelta en el primer nivel
      for (i++; i < fin && src.charCodeAt(i) !== 34; i++) if (src.charCodeAt(i) === 92) i++;
    } else if (c === 40) {
      const f = cierre(src, i);
      const cabeza = /^\(([^\s()]+)/.exec(src.slice(i, i + 64))?.[1] ?? '';
      hijos.push({ inicio: i, fin: f + 1, cabeza, texto: src.slice(i, f + 1) });
      i = f;
    }
  }
  return { raiz: { inicio: ini, fin }, hijos };
}
