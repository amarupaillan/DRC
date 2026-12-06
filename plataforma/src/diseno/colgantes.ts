// Cobre colgante: pistas y vías que, después de componer, ya no llevan a ningún pad, pista, vía ni zona
// de su red. Se calcula sin KiCad, con la geometría del archivo; el DRC confirma después.
import { capa, esLista, hijo, hijos, nombre, num, red, rotar, texto, type Lista, type Pt } from "./sexpr.ts";

interface Pad { red: string; c: Pt; ang: number; mx: number; my: number; capas: Set<string> }
interface Tramo { i: number; red: string; capa: string; a: Pt; b: Pt; mid?: Pt; w: number; caja: number[] }
interface Via { i: number; red: string; p: Pt; r: number; capas: Set<string>; caja: number[] }
interface Zona { red: string; capas: Set<string>; pts: Pt[]; caja: number[] }

const CELDA = 2;
const EPS = 1e-4;

const distSeg = (q: Pt, a: Pt, b: Pt) => {
  const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy;
  const t = L ? Math.max(0, Math.min(1, ((q.x - a.x) * vx + (q.y - a.y) * vy) / L)) : 0;
  return Math.hypot(q.x - a.x - t * vx, q.y - a.y - t * vy);
};
/** Distancia de un punto al eje de un tramo; el arco se aproxima por sus dos cuerdas. */
const distTramo = (q: Pt, t: Tramo) => (t.mid ? Math.min(distSeg(q, t.a, t.mid), distSeg(q, t.mid, t.b)) : distSeg(q, t.a, t.b));
const enPad = (q: Pt, p: Pad, holgura: number) => {
  const d = rotar({ x: q.x - p.c.x, y: q.y - p.c.y }, -p.ang);
  return Math.abs(d.x) <= p.mx + holgura && Math.abs(d.y) <= p.my + holgura;
};
const enPoligono = (q: Pt, pts: Pt[]) => {
  let dentro = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) dentro = !dentro;
  }
  return dentro;
};
const enCaja = (q: Pt, c: number[], m = 0) => q.x >= c[0] - m && q.x <= c[2] + m && q.y >= c[1] - m && q.y <= c[3] + m;

export interface Colgantes {
  /** Nodos de pista (segment/arc) y vía que quedaron colgando, en el orden en que se podaron. */
  quitar: Set<Lista>;
  pistas: number;
  vias: number;
}

/**
 * Poda iterativa del cobre colgante. Una pista cuelga si uno de sus extremos no toca un pad, otra pista,
 * una vía ni una zona de su red en su capa. Una vía cuelga si toca menos de dos elementos de su red.
 * Al podar, se revisan los vecinos: un tramo que llevaba a una vía podada queda colgando a su vez.
 * Las zonas cuentan por su contorno (el relleno no se conoce sin KiCad), así que la poda es conservadora.
 * `protegido` excluye nodos que no se deben tocar (los que ya colgaban en la placa probada).
 */
export function podarColgantes(nodos: Lista[], tabla: Map<string, string>, capasCobre: string[], protegido: (n: Lista) => boolean = () => false): Colgantes {
  const expandir = (cs: string[]) => new Set(cs.flatMap((c) => (c === "*.Cu" ? capasCobre : c === "F&B.Cu" ? ["F.Cu", "B.Cu"] : [c])).filter((c) => c.endsWith(".Cu")));
  const atomos = (n: Lista | undefined) => (n ?? []).slice(1).map((a) => (esLista(a) ? "" : a.a));
  const pads: Pad[] = [], tramos: Tramo[] = [], vias: Via[] = [], zonas: Zona[] = [];
  const nodoDe: Lista[] = [];
  for (const n of nodos) {
    const t = nombre(n);
    if (t === "footprint" || t === "module") {
      const at = hijo(n, "at");
      const o = { x: num(at, 1), y: num(at, 2) }, g = num(at, 3);
      for (const p of hijos(n, "pad")) {
        const r = red(p, tabla);
        if (!r) continue;
        const pa = hijo(p, "at"), sz = hijo(p, "size");
        const local = rotar({ x: num(pa, 1), y: num(pa, 2) }, g);
        pads.push({ red: r, c: { x: o.x + local.x, y: o.y + local.y }, ang: num(pa, 3), mx: num(sz, 1) / 2, my: num(sz, 2, num(sz, 1)) / 2, capas: expandir(atomos(hijo(p, "layers"))) });
      }
    } else if (t === "segment" || t === "arc") {
      const p = (k: string) => { const x = hijo(n, k); return x ? { x: num(x, 1), y: num(x, 2) } : undefined; };
      const a = p("start")!, b = p("end")!, mid = p("mid"), w = num(hijo(n, "width"), 1);
      const xs = [a.x, b.x, mid?.x ?? a.x], ys = [a.y, b.y, mid?.y ?? a.y];
      tramos.push({ i: nodoDe.length, red: red(n, tabla), capa: capa(n), a, b, mid, w, caja: [Math.min(...xs) - w / 2, Math.min(...ys) - w / 2, Math.max(...xs) + w / 2, Math.max(...ys) + w / 2] });
      nodoDe.push(n);
    } else if (t === "via") {
      const cs = atomos(hijo(n, "layers"));
      const i0 = capasCobre.indexOf(cs[0]), i1 = capasCobre.indexOf(cs[1]);
      const span = i0 >= 0 && i1 >= 0 ? capasCobre.slice(Math.min(i0, i1), Math.max(i0, i1) + 1) : capasCobre;
      const p = { x: num(hijo(n, "at"), 1), y: num(hijo(n, "at"), 2) }, r = num(hijo(n, "size"), 1) / 2;
      vias.push({ i: nodoDe.length, red: red(n, tabla), p, r, capas: new Set(span), caja: [p.x - r, p.y - r, p.x + r, p.y + r] });
      nodoDe.push(n);
    } else if (t === "zone") {
      if (hijo(n, "keepout")) continue;
      const r = red(n, tabla) || texto(hijo(n, "net_name"), 1);
      if (!r) continue;
      const capas = expandir(hijo(n, "layers") ? atomos(hijo(n, "layers")) : [capa(n)]);
      for (const pol of hijos(n, "polygon")) {
        const pts = hijos(hijo(pol, "pts") ?? [], "xy").map((xy) => ({ x: num(xy, 1), y: num(xy, 2) }));
        if (pts.length < 3) continue;
        zonas.push({ red: r, capas, pts, caja: [Math.min(...pts.map((q) => q.x)), Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.y))] });
      }
    }
  }

  // Rejilla de pistas y vías vivas para buscar vecinos sin recorrer toda la placa.
  const vivo = new Array<boolean>(nodoDe.length).fill(true);
  const rejilla = new Map<string, (Tramo | Via)[]>();
  const celdas = (c: number[], m = 0) => {
    const out: string[] = [];
    for (let x = Math.floor((c[0] - m) / CELDA); x <= Math.floor((c[2] + m) / CELDA); x++)
      for (let y = Math.floor((c[1] - m) / CELDA); y <= Math.floor((c[3] + m) / CELDA); y++) out.push(`${x},${y}`);
    return out;
  };
  for (const e of [...tramos, ...vias]) for (const k of celdas(e.caja)) { const l = rejilla.get(k) ?? []; l.push(e); rejilla.set(k, l); }
  const cerca = (q: Pt, m: number) => {
    const vistos = new Set<Tramo | Via>();
    for (const k of celdas([q.x, q.y, q.x, q.y], m)) for (const e of rejilla.get(k) ?? []) if (vivo[e.i]) vistos.add(e);
    return vistos;
  };
  const padsDe = new Map<string, Pad[]>(), zonasDe = new Map<string, Zona[]>();
  for (const p of pads) padsDe.set(p.red, [...(padsDe.get(p.red) ?? []), p]);
  for (const z of zonas) zonasDe.set(z.red, [...(zonasDe.get(z.red) ?? []), z]);
  /** Capas de `cs` en las que una zona de la red cubre el punto (una vía de costura toca una zona por capa). */
  const capasConZona = (q: Pt, r: string, cs: Set<string>) => {
    const out = new Set<string>();
    for (const z of zonasDe.get(r) ?? []) if (enCaja(q, z.caja) && [...cs].some((c) => z.capas.has(c) && !out.has(c)) && enPoligono(q, z.pts)) for (const c of cs) if (z.capas.has(c)) out.add(c);
    return out.size;
  };
  const esTramo = (e: Tramo | Via): e is Tramo => "capa" in e;

  /**
   * Como el DRC de KiCad: cada extremo necesita un elemento que lo toque, y un elemento que toca los dos
   * extremos (un tramo corto metido en otra pista, en un pad o en una zona) cuenta solo para el más cercano.
   */
  const extremosConectados = (t: Tramo) => {
    const h = t.w / 2;
    let ini = 0, fin = 0;
    const contar = (da: number, db: number, tol: number) => {
      const a = da <= tol + EPS, b = db <= tol + EPS;
      if (a && b) { if (da <= db) ini++; else fin++; } else { if (a) ini++; if (b) fin++; }
      return ini > 0 && fin > 0;
    };
    for (const p of padsDe.get(t.red) ?? []) {
      if (!p.capas.has(t.capa)) continue;
      const a = enPad(t.a, p, h), b = enPad(t.b, p, h);
      if (!a && !b) continue;
      // Dentro del pad: distancia 0 al tope; la cercanía al centro decide el extremo si toca los dos.
      const da = Math.hypot(t.a.x - p.c.x, t.a.y - p.c.y), db = Math.hypot(t.b.x - p.c.x, t.b.y - p.c.y);
      if (contar(a ? (b ? da : 0) : Infinity, b ? (a ? db : 0) : Infinity, a && b ? Math.max(da, db) : 0)) return true;
    }
    const vecinos = new Set([...cerca(t.a, h + 1), ...cerca(t.b, h + 1)]);
    for (const e of vecinos) {
      if (e === t || e.red !== t.red) continue;
      if (esTramo(e)) { if (e.capa === t.capa && contar(distTramo(t.a, e), distTramo(t.b, e), e.w / 2 + h)) return true; }
      else if (e.capas.has(t.capa) && contar(Math.hypot(t.a.x - e.p.x, t.a.y - e.p.y), Math.hypot(t.b.x - e.p.x, t.b.y - e.p.y), e.r + h)) return true;
    }
    const cs = new Set([t.capa]);
    const za = capasConZona(t.a, t.red, cs) > 0, zb = capasConZona(t.b, t.red, cs) > 0;
    if (za && zb) return ini + fin > 0; // la zona cuenta para un extremo; el otro ya tenía algo
    return (ini > 0 || za) && (fin > 0 || zb);
  };
  /**
   * Una vía cuelga si no toca nada o si todo lo que toca está en una sola capa (KiCad: via_dangling).
   * En el segundo caso solo se poda si lo que toca ya se une sin ella, para no cortar una conexión.
   */
  const viaCuelga = (v: Via) => {
    const toca: (Tramo | Via | Pad)[] = [];
    const capas = new Set<string>();
    for (const p of padsDe.get(v.red) ?? []) {
      const cs = [...v.capas].filter((c) => p.capas.has(c));
      if (cs.length && enPad(v.p, p, v.r)) { toca.push(p); cs.forEach((c) => capas.add(c)); }
    }
    for (const e of cerca(v.p, v.r + 1)) {
      if (e === v || e.red !== v.red) continue;
      if (esTramo(e)) { if (v.capas.has(e.capa) && distTramo(v.p, e) <= e.w / 2 + v.r + EPS) { toca.push(e); capas.add(e.capa); } }
      else { const cs = [...v.capas].filter((c) => e.capas.has(c)); if (cs.length && Math.hypot(v.p.x - e.p.x, v.p.y - e.p.y) <= e.r + v.r + EPS) { toca.push(e); cs.forEach((c) => capas.add(c)); } }
    }
    const zonas = new Set([...v.capas].filter((c) => capasConZona(v.p, v.red, new Set([c])) > 0));
    zonas.forEach((c) => capas.add(c));
    if (capas.size >= 2) return false;
    if (toca.length <= 1 || zonas.size) return true; // nada, una sola cosa, o una zona que ya une todo en esa capa
    // Varias cosas en la misma capa: la vía sobra solo si se tocan entre sí sin ella.
    const seTocan = (a: Tramo | Via | Pad, b: Tramo | Via | Pad): boolean => {
      if (!("i" in a)) return "i" in b && seTocan(b, a);
      if (!esTramo(a)) return "i" in b && !esTramo(b) ? Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) <= a.r + b.r + EPS : "i" in b ? seTocan(b, a) : enPad(a.p, b, a.r);
      const h = a.w / 2;
      if (!("i" in b)) return enPad(a.a, b, h) || enPad(a.b, b, h);
      if (!esTramo(b)) return Math.min(Math.hypot(a.a.x - b.p.x, a.a.y - b.p.y), Math.hypot(a.b.x - b.p.x, a.b.y - b.p.y)) <= b.r + h + EPS;
      const tol = h + b.w / 2 + EPS;
      return Math.min(distTramo(a.a, b), distTramo(a.b, b), distTramo(b.a, a), distTramo(b.b, a)) <= tol;
    };
    return toca.every((a, i) => toca.every((b, j) => j <= i || seTocan(a, b)));
  };
  const cuelga = (e: Tramo | Via) => {
    if (!e.red) return false;
    return esTramo(e) ? !extremosConectados(e) : viaCuelga(e);
  };

  const quitar = new Set<Lista>();
  let nPistas = 0, nVias = 0;
  const cola = [...tramos, ...vias].filter((e) => !protegido(nodoDe[e.i]));
  const enCola = new Set(cola);
  for (let h = 0; h < cola.length; h++) {
    const e = cola[h];
    enCola.delete(e);
    if (!vivo[e.i] || protegido(nodoDe[e.i]) || !cuelga(e)) continue;
    vivo[e.i] = false;
    quitar.add(nodoDe[e.i]);
    if (esTramo(e)) nPistas++; else nVias++;
    for (const k of celdas(e.caja, 1)) for (const v of rejilla.get(k) ?? []) if (vivo[v.i] && v.red === e.red && !enCola.has(v) && !protegido(nodoDe[v.i])) { cola.push(v); enCola.add(v); }
  }
  return { quitar, pistas: nPistas, vias: nVias };
}

/**
 * Cobre a menos de `radio` mm de un punto (por ejemplo, del centro de un agujero de montaje):
 * pistas y vías por su eje más medio ancho, pads por su rectángulo. Solo cuenta; no mueve nada.
 */
export function cobreJunto(nodos: Lista[], centro: Pt, radio: number): { pistas: number; vias: number; pads: string[] } {
  let pistas = 0, vias = 0;
  const pads: string[] = [];
  const pt = (n: Lista | undefined) => ({ x: num(n, 1), y: num(n, 2) });
  for (const n of nodos) {
    const t = nombre(n);
    if (t === "segment" || t === "arc") {
      const a = pt(hijo(n, "start")), b = pt(hijo(n, "end")), m = hijo(n, "mid") ? pt(hijo(n, "mid")) : undefined;
      const d = m ? Math.min(distSeg(centro, a, m), distSeg(centro, m, b)) : distSeg(centro, a, b);
      if (d - num(hijo(n, "width"), 1) / 2 < radio) pistas++;
    } else if (t === "via") {
      if (Math.hypot(centro.x - num(hijo(n, "at"), 1), centro.y - num(hijo(n, "at"), 2)) - num(hijo(n, "size"), 1) / 2 < radio) vias++;
    } else if (t === "footprint" || t === "module") {
      const at = hijo(n, "at");
      const o = { x: num(at, 1), y: num(at, 2) }, g = num(at, 3);
      let ref = "";
      for (const p of hijos(n, "property")) if (texto(p, 1) === "Reference") ref = texto(p, 2);
      for (const p of hijos(n, "fp_text")) if (texto(p, 1) === "reference") ref ||= texto(p, 2);
      for (const p of hijos(n, "pad")) {
        if (!(hijo(p, "layers") ?? []).some((c) => !esLista(c) && /\.Cu$/.test(c.a))) continue;
        const pa = hijo(p, "at"), sz = hijo(p, "size");
        const l = rotar({ x: num(pa, 1), y: num(pa, 2) }, g);
        const c = { x: o.x + l.x, y: o.y + l.y };
        if (Math.hypot(c.x - centro.x, c.y - centro.y) < 1e-6) continue; // el propio agujero
        if (enPad(centro, { red: "", c, ang: num(pa, 3), mx: num(sz, 1) / 2, my: num(sz, 2, num(sz, 1)) / 2, capas: new Set() }, radio)) pads.push(`${ref}:${texto(p, 1)}`);
      }
    }
  }
  return { pistas, vias, pads };
}
