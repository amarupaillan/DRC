// Lector de expresiones-S, el formato de los archivos de KiCad (.kicad_pcb, .kicad_dru).
// Iterativo y por código de carácter: una placa base pesa decenas de MB.

export type SNode = string | SNode[];

export function parseSexpr(src: string): SNode[] {
  const root: SNode[] = [];
  const stack: SNode[][] = [root];
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src.charCodeAt(i);
    if (c === 40) {
      const list: SNode[] = [];
      stack[stack.length - 1].push(list);
      stack.push(list);
      i++;
    } else if (c === 41) {
      if (stack.length === 1) throw new Error(`Paréntesis de cierre sin apertura (posición ${i}).`);
      stack.pop();
      i++;
    } else if (c === 34) {
      let j = i + 1;
      let seg = j;
      let out = '';
      while (j < n) {
        const d = src.charCodeAt(j);
        if (d === 92) {
          out += src.slice(seg, j);
          const e = src[j + 1];
          out += e === 'n' ? '\n' : e;
          j += 2;
          seg = j;
        } else if (d === 34) break;
        else j++;
      }
      if (j >= n) throw new Error('Cadena sin cerrar: el archivo parece truncado.');
      out += src.slice(seg, j);
      stack[stack.length - 1].push(out);
      i = j + 1;
    } else if (c <= 32) {
      i++;
    } else {
      let j = i;
      while (j < n) {
        const d = src.charCodeAt(j);
        if (d <= 32 || d === 40 || d === 41) break;
        j++;
      }
      stack[stack.length - 1].push(src.slice(i, j));
      i = j;
    }
  }
  if (stack.length !== 1) throw new Error('Faltan paréntesis de cierre: el archivo parece truncado.');
  return root;
}

export const isList = (n: SNode | undefined): n is SNode[] => Array.isArray(n);
export const head = (n: SNode): string => (isList(n) && typeof n[0] === 'string' ? n[0] : '');

export function child(n: SNode[], name: string): SNode[] | undefined {
  for (let i = 1; i < n.length; i++) {
    const c = n[i];
    if (isList(c) && c[0] === name) return c;
  }
  return undefined;
}

export function children(n: SNode[], name: string): SNode[][] {
  const out: SNode[][] = [];
  for (let i = 1; i < n.length; i++) {
    const c = n[i];
    if (isList(c) && c[0] === name) out.push(c);
  }
  return out;
}

export function num(n: SNode[] | undefined, idx: number, fallback = 0): number {
  if (!n) return fallback;
  const v = n[idx];
  if (typeof v !== 'string') return fallback;
  const f = parseFloat(v);
  return Number.isFinite(f) ? f : fallback;
}

export function str(n: SNode[] | undefined, idx: number, fallback = ''): string {
  if (!n) return fallback;
  const v = n[idx];
  return typeof v === 'string' ? v : fallback;
}
