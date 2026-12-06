// Mide una placa contra otra: mismas conexiones, misma ubicación, mismo contorno, y cuánto de cada
// red está unido por cobre. Sin KiCad: lee los dos .kicad_pcb directamente.
import { capa, esLista, hijo, hijos, leer, nombre, num, red, rotar, texto, type Lista, type Pt } from "./sexpr.ts";

interface PadGeo { ref: string; num: string; red: string; c: Pt; ang: number; mx: number; my: number; capas: string[] }
interface Tramo { red: string; capa: string; a: Pt; b: Pt; ancho: number; mid?: Pt }
interface Via { red: string; p: Pt; r: number; capas: string[] }
export interface Lectura {
  caja: [number, number, number, number];
  capasCobre: string[];
  huellas: Map<string, { x: number; y: number; giro: number; lado: string; huella: string; valor: string }>;
  /** Zonas de cobre: polígonos rellenos si el archivo los trae, si no el contorno de la zona. */
  zonas: { red: string; capa: string; puntos: Pt[]; relleno: boolean }[];
  pads: PadGeo[];
  tramos: Tramo[];
  vias: Via[];
  redesConZona: Set<string>;
  agujeros: Pt[];
}

export function leerPlaca(texto_: string): Lectura {
  const root = leer(texto_).find((n) => nombre(n) === "kicad_pcb") as Lista | undefined;
  if (!root) throw new Error("No es un archivo .kicad_pcb.");
  const tabla = new Map(hijos(root, "net").map((n) => [texto(n, 1), texto(n, 2)]));
  const capasCobre = (hijo(root, "layers") ?? []).slice(1).filter(esLista).map((l) => texto(l, 1)).filter((l) => l.endsWith(".Cu"));
  const l: Lectura = { caja: [Infinity, Infinity, -Infinity, -Infinity], capasCobre, huellas: new Map(), pads: [], tramos: [], vias: [], redesConZona: new Set(), agujeros: [], zonas: [] };
  const expandir = (capas: string[]) => capas.flatMap((c) => (c === "*.Cu" ? capasCobre : c === "F&B.Cu" ? ["F.Cu", "B.Cu"] : [c])).filter((c) => c.endsWith(".Cu"));
  for (const n of root.slice(1)) {
    if (!esLista(n)) continue;
    const t = nombre(n);
    if (t === "footprint" || t === "module") {
      const at = hijo(n, "at");
      const o = { x: num(at, 1), y: num(at, 2) }, g = num(at, 3);
      let ref = "", valor = "";
      for (const p of hijos(n, "property")) { if (texto(p, 1) === "Reference") ref = texto(p, 2); if (texto(p, 1) === "Value") valor = texto(p, 2); }
      for (const p of hijos(n, "fp_text")) { if (texto(p, 1) === "reference") ref = texto(p, 2); if (texto(p, 1) === "value") valor = texto(p, 2); }
      if (/MountingHole/i.test(texto(n, 1))) l.agujeros.push(o);
      if (ref && !l.huellas.has(ref)) l.huellas.set(ref, { x: o.x, y: o.y, giro: g, lado: capa(n), huella: texto(n, 1), valor });
      for (const p of hijos(n, "pad")) {
        const pa = hijo(p, "at"), sz = hijo(p, "size");
        const local = rotar({ x: num(pa, 1), y: num(pa, 2) }, g);
        const capas = expandir((hijo(p, "layers") ?? []).slice(1).map((a) => (esLista(a) ? "" : a.a)));
        l.pads.push({ ref, num: texto(p, 1), red: red(p, tabla), c: { x: o.x + local.x, y: o.y + local.y }, ang: num(pa, 3), mx: num(sz, 1) / 2, my: num(sz, 2, num(sz, 1)) / 2, capas });
      }
    } else if (t === "segment" || t === "arc") {
      l.tramos.push({ red: red(n, tabla), capa: capa(n), a: { x: num(hijo(n, "start"), 1), y: num(hijo(n, "start"), 2) }, b: { x: num(hijo(n, "end"), 1), y: num(hijo(n, "end"), 2) }, ancho: num(hijo(n, "width"), 1), mid: hijo(n, "mid") ? { x: num(hijo(n, "mid"), 1), y: num(hijo(n, "mid"), 2) } : undefined });
    } else if (t === "via") {
      const capasVia = (hijo(n, "layers") ?? []).slice(1).map((a) => (esLista(a) ? "" : a.a));
      const i0 = capasCobre.indexOf(capasVia[0]), i1 = capasCobre.indexOf(capasVia[1]);
      const span = i0 >= 0 && i1 >= 0 ? capasCobre.slice(Math.min(i0, i1), Math.max(i0, i1) + 1) : capasCobre;
      l.vias.push({ red: red(n, tabla), p: { x: num(hijo(n, "at"), 1), y: num(hijo(n, "at"), 2) }, r: num(hijo(n, "size"), 1) / 2, capas: span });
    } else if (t === "zone") {
      const r = red(n, tabla) || texto(hijo(n, "net_name"), 1);
      if (r) l.redesConZona.add(r);
      const pts = (x: Lista) => hijos(hijo(x, "pts") ?? [], "xy").map((xy) => ({ x: num(xy, 1), y: num(xy, 2) }));
      const rellenos = hijos(n, "filled_polygon");
      const capasZona = expandir(hijo(n, "layers") ? (hijo(n, "layers") ?? []).slice(1).map((a) => (esLista(a) ? "" : a.a)) : [capa(n)]);
      // El relleno es el cobre real y trae su capa; sin relleno solo se conoce el contorno de la zona.
      if (hijo(n, "keepout")) continue;
      if (rellenos.length) for (const f of rellenos) l.zonas.push({ red: r, capa: capa(f) || capasZona[0], puntos: pts(f), relleno: true });
      else for (const c of capasZona) for (const p of hijos(n, "polygon")) l.zonas.push({ red: r, capa: c, puntos: pts(p), relleno: false });
    } else if (t.startsWith("gr_") && capa(n) === "Edge.Cuts") {
      for (const k of ["start", "end", "mid"]) {
        const p = hijo(n, k);
        if (!p) continue;
        l.caja = [Math.min(l.caja[0], num(p, 1)), Math.min(l.caja[1], num(p, 2)), Math.max(l.caja[2], num(p, 1)), Math.max(l.caja[3], num(p, 2))];
      }
    }
  }
  return l;
}

const enPad = (q: Pt, p: PadGeo, holgura: number) => {
  const d = rotar({ x: q.x - p.c.x, y: q.y - p.c.y }, -p.ang);
  return Math.abs(d.x) <= p.mx + holgura && Math.abs(d.y) <= p.my + holgura;
};
const distSeg = (q: Pt, a: Pt, b: Pt) => {
  const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy;
  const t = L ? Math.max(0, Math.min(1, ((q.x - a.x) * vx + (q.y - a.y) * vy) / L)) : 0;
  return Math.hypot(q.x - a.x - t * vx, q.y - a.y - t * vy);
};

/** Islas de cobre por red: 1 significa que todos los pads de la red están unidos por pistas y vías. */
export function islas(l: Lectura): Map<string, { pads: number; islas: number; zona: boolean }> {
  const out = new Map<string, { pads: number; islas: number; zona: boolean }>();
  const porRed = new Map<string, { pads: PadGeo[]; tramos: Tramo[]; vias: Via[] }>();
  const de = (r: string) => { let x = porRed.get(r); if (!x) porRed.set(r, (x = { pads: [], tramos: [], vias: [] })); return x; };
  for (const p of l.pads) if (p.red) de(p.red).pads.push(p);
  for (const t of l.tramos) if (t.red) de(t.red).tramos.push(t);
  for (const v of l.vias) if (v.red) de(v.red).vias.push(v);
  for (const [r, g] of porRed) {
    if (g.pads.length < 2) continue;
    const n = g.pads.length + g.tramos.length + g.vias.length;
    const padre = Array.from({ length: n }, (_, i) => i);
    const raiz = (i: number): number => { while (padre[i] !== i) i = padre[i] = padre[padre[i]]; return i; };
    const unir = (a: number, b: number) => { padre[raiz(a)] = raiz(b); };
    const T = g.pads.length, V = T + g.tramos.length;
    g.tramos.forEach((t, i) => {
      const h = t.ancho / 2;
      g.pads.forEach((p, j) => { if (p.capas.includes(t.capa) && (enPad(t.a, p, h) || enPad(t.b, p, h))) unir(T + i, j); });
      g.vias.forEach((v, j) => { if (v.capas.includes(t.capa) && (Math.hypot(t.a.x - v.p.x, t.a.y - v.p.y) <= v.r + h || Math.hypot(t.b.x - v.p.x, t.b.y - v.p.y) <= v.r + h)) unir(T + i, V + j); });
      for (let k = i + 1; k < g.tramos.length; k++) {
        const u = g.tramos[k];
        if (u.capa !== t.capa) continue;
        const tol = (t.ancho + u.ancho) / 2;
        if (distSeg(t.a, u.a, u.b) <= tol || distSeg(t.b, u.a, u.b) <= tol || distSeg(u.a, t.a, t.b) <= tol || distSeg(u.b, t.a, t.b) <= tol) unir(T + i, T + k);
      }
    });
    g.vias.forEach((v, j) => g.pads.forEach((p, k) => { if (p.capas.some((c) => v.capas.includes(c)) && enPad(v.p, p, v.r)) unir(V + j, k); }));
    // Pads de una misma huella con el mismo número (pads repetidos) ya están unidos por dentro.
    g.pads.forEach((p, i) => g.pads.forEach((q, j) => { if (j > i && p.ref === q.ref && p.num === q.num) unir(i, j); }));
    const grupos = new Set(g.pads.map((_, i) => raiz(i)));
    out.set(r, { pads: g.pads.length, islas: grupos.size, zona: l.redesConZona.has(r) });
  }
  return out;
}

export interface Evaluacion {
  conexiones: { redesIguales: number; redesDistintas: { red: string; falta: string[]; sobra: string[] }[]; padsSinComparar: number };
  ubicacion: { iguales: number; movidas: { ref: string; delta_mm: number; giro: number }[]; faltan: string[]; sobran: string[] };
  contorno: { referencia_mm: [number, number]; generado_mm: [number, number]; agujeros: [number, number] };
  ruteo: { redes: number; completas: number; porZona: number; incompletas: { red: string; islas: number; pads: number; igualQueReferencia: boolean }[] };
}

export function evaluar(referencia: string, generado: string): Evaluacion {
  const a = leerPlaca(referencia), b = leerPlaca(generado);
  const conjunto = (l: Lectura) => {
    const m = new Map<string, Set<string>>();
    for (const p of l.pads) if (p.red && p.ref) { const s = m.get(p.red) ?? new Set(); s.add(`${p.ref}:${p.num}`); m.set(p.red, s); }
    return m;
  };
  const ca = conjunto(a), cb = conjunto(b);
  const refsB = new Set(b.huellas.keys());
  let iguales = 0;
  const distintas: Evaluacion["conexiones"]["redesDistintas"] = [];
  for (const [r, sa] of ca) {
    // Solo cuentan los pads de huellas que existen en las dos placas.
    const esperado = [...sa].filter((x) => refsB.has(x.split(":")[0]));
    const sb = cb.get(r) ?? new Set();
    const falta = esperado.filter((x) => !sb.has(x));
    const sobra = [...sb].filter((x) => !sa.has(x));
    if (!esperado.length && !sb.size) continue;
    if (falta.length || sobra.length) distintas.push({ red: r, falta, sobra }); else iguales++;
  }
  const movidas: Evaluacion["ubicacion"]["movidas"] = [];
  let mismas = 0;
  for (const [ref, h] of a.huellas) {
    const g = b.huellas.get(ref);
    if (!g) continue;
    const d = Math.hypot(g.x - h.x, g.y - h.y), giro = ((g.giro - h.giro) % 360 + 360) % 360;
    if (d < 1e-3 && giro < 1e-3) mismas++; else movidas.push({ ref, delta_mm: +d.toFixed(3), giro });
  }
  const isl = islas(b), base = islas(a);
  // Una red que ya estaba partida en la referencia (cobre que esta lectura no ve) no es culpa del diseño.
  const incompletas = [...isl].filter(([, v]) => v.islas > 1 && !v.zona).map(([red, v]) => ({ red, islas: v.islas, pads: v.pads, igualQueReferencia: (base.get(red)?.islas ?? 0) >= v.islas })).sort((x, y) => y.islas - x.islas);
  return {
    conexiones: { redesIguales: iguales, redesDistintas: distintas, padsSinComparar: [...a.huellas.keys()].filter((r) => !refsB.has(r)).length },
    ubicacion: { iguales: mismas, movidas, faltan: [...a.huellas.keys()].filter((r) => !refsB.has(r)), sobran: [...refsB].filter((r) => !a.huellas.has(r)) },
    contorno: {
      referencia_mm: [+(a.caja[2] - a.caja[0]).toFixed(3), +(a.caja[3] - a.caja[1]).toFixed(3)],
      generado_mm: [+(b.caja[2] - b.caja[0]).toFixed(3), +(b.caja[3] - b.caja[1]).toFixed(3)],
      agujeros: [a.agujeros.length, b.agujeros.length],
    },
    ruteo: { redes: isl.size, completas: [...isl.values()].filter((v) => v.islas === 1).length, porZona: [...isl.values()].filter((v) => v.islas > 1 && v.zona).length, incompletas },
  };
}
