// Expresiones-S de KiCad sin pérdida: cada átomo recuerda si venía entre comillas, así una huella
// copiada de una placa de referencia se vuelve a escribir igual que el original.

export type Atomo = { a: string; q: boolean };
export type Nodo = Atomo | Lista;
export type Lista = Nodo[];

export const esLista = (n: Nodo | undefined): n is Lista => Array.isArray(n);
export const esAtomo = (n: Nodo | undefined): n is Atomo => !!n && !Array.isArray(n);

export function leer(src: string): Lista {
  const raiz: Lista = [];
  const pila: Lista[] = [raiz];
  let i = 0;
  while (i < src.length) {
    const c = src.charCodeAt(i);
    if (c === 40) { const l: Lista = []; pila[pila.length - 1].push(l); pila.push(l); i++; }
    else if (c === 41) { if (pila.length === 1) throw new Error(`Paréntesis de cierre sin apertura (posición ${i}).`); pila.pop(); i++; }
    else if (c === 34) {
      let j = i + 1, seg = j, out = '';
      while (j < src.length) {
        const d = src.charCodeAt(j);
        if (d === 92) { out += src.slice(seg, j) + (src[j + 1] === 'n' ? '\n' : src[j + 1]); j += 2; seg = j; }
        else if (d === 34) break;
        else j++;
      }
      if (j >= src.length) throw new Error('Cadena sin cerrar: el archivo parece truncado.');
      pila[pila.length - 1].push({ a: out + src.slice(seg, j), q: true });
      i = j + 1;
    } else if (c <= 32) i++;
    else {
      let j = i;
      while (j < src.length) { const d = src.charCodeAt(j); if (d <= 32 || d === 40 || d === 41) break; j++; }
      pila[pila.length - 1].push({ a: src.slice(i, j), q: false });
      i = j;
    }
  }
  if (pila.length !== 1) throw new Error('Faltan paréntesis de cierre: el archivo parece truncado.');
  return raiz;
}

const citar = (s: string) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';

/** Escribe un nodo. Las listas con hijos lista van en líneas propias para que el archivo sea legible. */
export function escribir(n: Nodo, sangria = ''): string {
  if (!esLista(n)) return n.q ? citar(n.a) : n.a;
  const simples: string[] = [];
  const compuestas: string[] = [];
  let enSimples = true;
  for (const h of n) {
    if (enSimples && !esLista(h)) simples.push(escribir(h));
    else { enSimples = false; compuestas.push(escribir(h, sangria + '  ')); }
  }
  if (!compuestas.length) return `(${simples.join(' ')})`;
  const cortas = compuestas.every((c) => !c.includes('\n')) && compuestas.join(' ').length < 90;
  if (cortas) return `(${[...simples, ...compuestas].join(' ')})`;
  return `(${simples.join(' ')}\n${compuestas.map((c) => sangria + '  ' + c).join('\n')}\n${sangria})`;
}

export const nombre = (n: Nodo): string => (esLista(n) && esAtomo(n[0]) ? n[0].a : '');
export const hijos = (n: Lista, tag: string): Lista[] => n.filter((c, i): c is Lista => i > 0 && esLista(c) && nombre(c) === tag);
export const hijo = (n: Lista, tag: string): Lista | undefined => hijos(n, tag)[0];
export const texto = (n: Lista | undefined, i: number): string => { const v = n?.[i]; return esAtomo(v) ? v.a : ''; };
export function num(n: Lista | undefined, i: number, defecto = 0): number {
  const f = parseFloat(texto(n, i));
  return Number.isFinite(f) ? f : defecto;
}
export const atomo = (a: string | number, q = false): Atomo => ({ a: typeof a === 'number' ? fmt(a) : a, q });
export const fmt = (v: number) => String(Math.round(v * 1e6) / 1e6);
export function poner(n: Lista | undefined, i: number, v: number) { if (n && esAtomo(n[i])) n[i] = atomo(v); }

/** Capa de un elemento: `(layer X)` o la primera de `(layers …)`. */
export function capa(n: Lista): string {
  const l = hijo(n, 'layer');
  if (l) return texto(l, 1);
  return texto(hijo(n, 'layers'), 1);
}

/** Nombre de la red de un elemento, en los formatos de KiCad 6 a 10. */
export function red(n: Lista, tabla: Map<string, string>): string {
  const r = hijo(n, 'net');
  if (!r) { const nn = hijo(n, 'net_name'); return nn ? texto(nn, 1) : ''; }
  if (r.length > 2) return texto(r, 2);
  const v = texto(r, 1);
  return tabla.get(v) ?? (/^\d+$/.test(v) ? '' : v);
}

export const clonar = <T extends Nodo>(n: T): T => JSON.parse(JSON.stringify(n)) as T;

export interface Pt { x: number; y: number }
/** KiCad: Y hacia abajo, ángulo positivo = antihorario en pantalla. */
export function rotar(p: Pt, grados: number): Pt {
  if (!grados) return p;
  const a = (grados * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: p.x * c + p.y * s, y: -p.x * s + p.y * c };
}

/** Transformación rígida de placa: girar alrededor de `centro` y luego desplazar. */
export interface Movida { dx: number; dy: number; giro: number; centro: Pt }
export const MOVIDA_NULA: Movida = { dx: 0, dy: 0, giro: 0, centro: { x: 0, y: 0 } };
export function moverPunto(p: Pt, m: Movida): Pt {
  const r = rotar({ x: p.x - m.centro.x, y: p.y - m.centro.y }, m.giro);
  return { x: r.x + m.centro.x + m.dx, y: r.y + m.centro.y + m.dy };
}
const normalizar = (a: number) => { const r = ((a % 360) + 360) % 360; return r > 180 ? r - 360 : r; };

function moverXY(n: Lista, m: Movida) {
  const p = moverPunto({ x: num(n, 1), y: num(n, 2) }, m);
  poner(n, 1, p.x); poner(n, 2, p.y);
}
function sumarAngulo(at: Lista, giro: number) {
  if (!giro) return;
  const actual = num(at, 3);
  const nuevo = normalizar(actual + giro);
  if (esAtomo(at[3])) at[3] = atomo(nuevo);
  else if (nuevo) at.push(atomo(nuevo));
}

/**
 * Mueve un elemento de placa en coordenadas absolutas. En una huella solo cambian su origen y los
 * ángulos absolutos de pads y textos: la geometría interna va en coordenadas de la huella.
 */
export function mover(n: Lista, m: Movida): void {
  const tag = nombre(n);
  if (tag === 'footprint' || tag === 'module') {
    const at = hijo(n, 'at');
    if (at) { moverXY(at, m); sumarAngulo(at, m.giro); }
    for (const c of n) {
      if (!esLista(c)) continue;
      const t = nombre(c);
      if (t === 'pad' || t === 'fp_text' || t === 'property') { const a = hijo(c, 'at'); if (a) sumarAngulo(a, m.giro); }
    }
    return;
  }
  for (const c of n) {
    if (!esLista(c)) continue;
    const t = nombre(c);
    if (t === 'start' || t === 'end' || t === 'mid' || t === 'center' || t === 'xy') moverXY(c, m);
    // Una vía no lleva ángulo: KiCad rechaza `(at x y giro)` dentro de `(via …)`.
    else if (t === 'at') { moverXY(c, m); if (tag !== 'via') sumarAngulo(c, m.giro); }
    else if (t === 'pts' || t === 'polygon' || t === 'filled_polygon' || t === 'fill_segments' || t === 'arc') mover(c, m);
  }
}
