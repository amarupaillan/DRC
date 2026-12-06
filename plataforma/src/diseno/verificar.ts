// Verificadores propios para pares rápidos (knowledge/interfaces/verificadores.md, prueba IFZ-GEOM).
// Leen el .kicad_pcb: con zonas rellenas la comprobación de plano es exacta; sin relleno, aproximada.
import { claseDeRed, miembroPar, type ClaseInterfaz } from "./clases.ts";
import { leerPlaca, type Lectura } from "./evaluar.ts";
import type { Pt } from "./sexpr.ts";

export type Estado = "cumple" | "no_cumple" | "no_ejecutado";
export interface Resultado {
  verificador: string;
  estado: Estado;
  objeto: string;
  valor?: number | string;
  criterio: string;
  en?: Pt & { capa?: string };
  nota?: string;
}
export interface Limites { viasMaxPorMiembro: Partial<Record<ClaseInterfaz, number>> }

const ES_TIERRA = /(^|\/)(GND|AGND|DGND|PGND)$/i;
const ES_ESD = /TPD\d|ESD|RCLAMP|TVS|PESD|USBLC|SRV05|SP30|IP4|ECMF/i;
const RIEL = /(^|\/)(\+?\d+V\d*|\+?\d+v\d*|VCC\w*|VDD\w*|\+3\.3v|\+5v|\+1\.8v|\+12v|3V3\w*|1V8\w*|5V\w*)$/i;

const enPoligono = (p: Pt, poly: Pt[]) => {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dentro = !dentro;
  }
  return dentro;
};
const clave = (p: Pt) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`;

/** Dirección de salida de un tramo desde uno de sus extremos; en un arco, la tangente. */
function salida(desde: Pt, hacia: Pt, mid?: Pt): Pt {
  if (!mid) return { x: hacia.x - desde.x, y: hacia.y - desde.y };
  const [a, b, c] = [desde, mid, hacia];
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return { x: hacia.x - desde.x, y: hacia.y - desde.y };
  const ux = ((a.x ** 2 + a.y ** 2) * (b.y - c.y) + (b.x ** 2 + b.y ** 2) * (c.y - a.y) + (c.x ** 2 + c.y ** 2) * (a.y - b.y)) / d;
  const uy = ((a.x ** 2 + a.y ** 2) * (c.x - b.x) + (b.x ** 2 + b.y ** 2) * (a.x - c.x) + (c.x ** 2 + c.y ** 2) * (b.x - a.x)) / d;
  const t = { x: -(a.y - uy), y: a.x - ux };
  return t.x * (b.x - a.x) + t.y * (b.y - a.y) >= 0 ? t : { x: -t.x, y: -t.y };
}

export function verificarPlaca(texto: string, limites: Limites): { resultados: Resultado[]; resumen: Record<string, Record<Estado, number>>; relleno: boolean } {
  const l: Lectura = leerPlaca(texto);
  const out: Resultado[] = [];
  const relleno = l.zonas.some((z) => z.relleno);
  const redes = new Set([...l.pads.map((p) => p.red), ...l.tramos.map((t) => t.red)].filter(Boolean));
  const clase = new Map<string, ClaseInterfaz>();
  for (const r of redes) { const c = claseDeRed(r); if (c) clase.set(r, c); }

  // Pares: P y N de la misma clase.
  const pares: { p: string; n: string; c: ClaseInterfaz }[] = [];
  for (const [r, c] of clase) {
    const m = miembroPar(r);
    if (m?.lado === "P" && clase.get(m.par) === c) pares.push({ p: r, n: m.par, c });
  }
  const viasDe = (r: string) => l.vias.filter((v) => v.red === r);
  const huecos = [
    ...l.vias.map((v) => ({ ...v.p, r: v.r + 0.5 })),
    ...l.pads.filter((p) => p.capas.length > 2).map((p) => ({ ...p.c, r: Math.max(p.mx, p.my) + 1.0 })),
  ];

  for (const { p, n, c } of pares) {
    const nombre = `${p.split("/").pop()} / ${n.split("/").pop()}`;
    // V-VIAS: mismo número en P y N, y bajo el máximo de la interfaz.
    const vp = viasDe(p).length, vn = viasDe(n).length, max = limites.viasMaxPorMiembro[c];
    out.push({ verificador: "V-VIAS", objeto: nombre, valor: `${vp} / ${vn}`, criterio: max !== undefined ? `iguales y ≤ ${max}` : "iguales",
      estado: vp === vn && (max === undefined || Math.max(vp, vn) <= max) ? "cumple" : "no_cumple", en: viasDe(vp >= vn ? p : n)[0]?.p });
    // V-COSTURA: cada vía de señal con una vía de tierra a menos de 5,08 mm.
    const senal = [...viasDe(p), ...viasDe(n)];
    if (senal.length) {
      const lejos = senal.map((v) => ({ v, d: Math.min(...l.vias.filter((g) => ES_TIERRA.test(g.red)).map((g) => Math.hypot(g.p.x - v.p.x, g.p.y - v.p.y))) })).sort((x, y) => y.d - x.d)[0];
      out.push({ verificador: "V-COSTURA", objeto: nombre, valor: Number.isFinite(lejos.d) ? +lejos.d.toFixed(2) : "sin vías de tierra", criterio: "vía de tierra a ≤ 5,08 mm de cada vía de señal", estado: lejos.d <= 5.08 ? "cumple" : "no_cumple", en: lejos.v.p });
    }
  }

  for (const [r, c] of clase) {
    const corto = r.split("/").pop()!;
    const tramos = l.tramos.filter((t) => t.red === r);
    // V-CURVA: el ángulo interior entre dos tramos consecutivos de la misma capa es mayor a 135°.
    const extremos = new Map<string, { t: (typeof tramos)[number]; desde: Pt; hacia: Pt }[]>();
    // Tramos de menos de 0,05 mm son restos de edición: no forman curvas.
    for (const t of tramos) if (Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) >= 0.05) for (const [a, b] of [[t.a, t.b], [t.b, t.a]] as const) {
      // Para la curva cuenta la tangente; el punto "hacia" queda solo para ubicar el hallazgo.
      const k = `${t.capa}|${clave(a)}`;
      extremos.set(k, [...(extremos.get(k) ?? []), { t, desde: a, hacia: b }]);
    }
    let peor = 180, donde: Pt | undefined;
    for (const [k, l2] of extremos) {
      if (l2.length !== 2) continue;
      const [u, w] = l2;
      const v1 = salida(u.desde, u.hacia, u.t.mid), v2 = salida(w.desde, w.hacia, w.t.mid);
      const n1 = Math.hypot(v1.x, v1.y), n2 = Math.hypot(v2.x, v2.y);
      if (n1 < 1e-6 || n2 < 1e-6) continue;
      const ang = (Math.acos(Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / (n1 * n2)))) * 180) / Math.PI;
      // Dos tramos superpuestos (ángulo ~0°) son cobre duplicado, no una curva.
      if (ang < 1) continue;
      if (ang < peor) { peor = ang; donde = { ...u.desde, capa: k.split("|")[0] } as Pt; }
    }
    if (tramos.length > 1) out.push({ verificador: "V-CURVA", objeto: corto, valor: +peor.toFixed(1), criterio: "ángulo interior ≥ 135° (curvas de 45° o arcos)", estado: peor >= 135 - 0.5 ? "cumple" : "no_cumple", en: donde });

    // V-STUB: sin puntos de prueba ni ramas (un punto donde se juntan tres tramos o más fuera de un pad).
    const pads = l.pads.filter((p) => p.red === r);
    const tp = pads.filter((p) => /^TP\d/.test(p.ref) || /TestPoint/i.test(l.huellas.get(p.ref)?.huella ?? ""));
    const ramas = [...extremos].filter(([k, x]) => {
      if (x.length < 3) return false;
      const [capa, xy] = k.split("|"), [px, py] = xy.split(",").map(Number);
      return !pads.some((p) => p.capas.includes(capa) && Math.hypot(p.c.x - px, p.c.y - py) <= Math.max(p.mx, p.my));
    });
    // Un conector con dos pads de la misma red (USB-C por ambas caras) exige la rama.
    const dobles = new Set(pads.map((p) => p.ref).filter((r, i, a) => a.indexOf(r) !== i && !/^(TP)d/.test(r)));
    if (dobles.size && !tp.length) ramas.length = 0;
    if (tp.length || ramas.length) out.push({ verificador: "V-STUB", objeto: corto, valor: tp.length ? `punto de prueba ${tp[0].ref}` : `${ramas.length} rama(s)`, criterio: "sin ramas ni puntos de prueba", estado: "no_cumple", en: tp[0]?.c ?? (() => { const [x, y] = ramas[0][0].split("|")[1].split(",").map(Number); return { x, y }; })() });
    else if (tramos.length) out.push({ verificador: "V-STUB", objeto: corto, criterio: "sin ramas ni puntos de prueba", estado: "cumple" });

    // V-SERIE: piezas de dos pads en serie sobre la red, 0603 o menor.
    for (const p of pads) {
      const h = l.huellas.get(p.ref);
      if (!h || l.pads.filter((q) => q.ref === p.ref).length !== 2 || !/^(C|R|L|FB)\d/.test(p.ref)) continue;
      const otro = l.pads.find((q) => q.ref === p.ref && q !== p)!;
      if (!otro.red || ES_TIERRA.test(otro.red) || RIEL.test(otro.red)) continue;
      const ok = /0201|0402|0603|1005|0603Metric|1608/.test(h.huella) && !/0805|1206|2012|3216/.test(h.huella);
      out.push({ verificador: "V-SERIE", objeto: `${corto} ${p.ref}`, valor: h.huella.split(":").pop(), criterio: "0603 o menor", estado: ok ? "cumple" : "no_cumple", en: p.c });
    }

    // V-ESD: si la red llega a un conector, la protección es lo primero que encuentra.
    const conector = pads.find((p) => /^(J|CN|P)\d/.test(p.ref) || /MagJack|TRJG/i.test(l.huellas.get(p.ref)?.valor ?? ""));
    if (conector && (c === "USB2" || c === "USB3" || c === "HDMI")) {
      const esd = pads.filter((p) => ES_ESD.test(l.huellas.get(p.ref)?.valor ?? ""));
      // Calibrado con la CM4 IO: no lleva ESD en USB-A ni en HDMI. La ausencia se informa sin juzgarla.
      if (!esd.length) out.push({ verificador: "V-ESD", objeto: corto, criterio: "protección ESD junto al conector", estado: "no_ejecutado", valor: "sin ESD en la red", en: conector.c, nota: "decide según la norma de la interfaz; la CM4 IO tampoco la lleva en USB-A ni en HDMI" });
      else {
        const d = (p: Pt) => Math.hypot(p.x - conector.c.x, p.y - conector.c.y);
        const dEsd = Math.min(...esd.map((p) => d(p.c)));
        const antes = pads.filter((p) => p.ref !== conector.ref && !esd.includes(p) && d(p.c) < dEsd);
        out.push({ verificador: "V-ESD", objeto: corto, valor: +dEsd.toFixed(2), criterio: "la ESD es la primera pieza desde el conector (umbral en mm por definir)", estado: antes.length ? "no_cumple" : "cumple", en: esd[0].c, nota: antes.length ? `antes está ${antes[0].ref}` : undefined });
      }
    }

    // V-REF: plano en la capa vecina bajo cada tramo, muestreado cada 0,5 mm.
    const idx = (capa: string) => l.capasCobre.indexOf(capa);
    // Calibrado con la CM4 IO: cruza dos huecos de 0,5 mm bajo el módulo. Se exige plano en todo
    // tramo continuo de 1 mm o más; los huecos menores se cuentan en la nota.
    let total = 0, cortos = 0, largos = 0, primero: (Pt & { capa: string }) | undefined;
    for (const t of tramos) {
      const i = idx(t.capa);
      const vecinas = [l.capasCobre[i - 1], l.capasCobre[i + 1]].filter(Boolean);
      const largo = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y), pasos = Math.max(1, Math.ceil(largo / 0.5));
      let racha = 0, inicio: Pt | undefined;
      const cerrar = () => { if (racha >= 3) { largos++; primero ??= { ...inicio!, capa: t.capa }; } else if (racha) cortos++; racha = 0; };
      for (let k = 0; k <= pasos; k++) {
        const q = { x: t.a.x + ((t.b.x - t.a.x) * k) / pasos, y: t.a.y + ((t.b.y - t.a.y) * k) / pasos };
        // Junto a vías y pads pasantes el plano tiene su despeje: ahí no se exige.
        if (huecos.some((h) => Math.hypot(h.x - q.x, h.y - q.y) <= h.r)) { cerrar(); continue; }
        total++;
        const cubierto = l.zonas.some((z) => vecinas.includes(z.capa) && (ES_TIERRA.test(z.red) || RIEL.test(z.red)) && enPoligono(q, z.puntos));
        if (cubierto) cerrar(); else { if (!racha) inicio = q; racha++; }
      }
      cerrar();
    }
    const notas = [cortos ? `${cortos} hueco(s) de menos de 1 mm` : "", relleno ? "" : "sin relleno: se usó el contorno de la zona; rellena antes de confiar en este resultado"].filter(Boolean).join("; ");
    if (total) out.push({ verificador: "V-REF", objeto: corto, valor: `${largos} cruce(s) de 1 mm o más sin plano`, criterio: "plano continuo en la capa vecina", estado: largos ? "no_cumple" : "cumple", en: primero, nota: notas || undefined });
  }

  out.push({ verificador: "V-ACOPLO", objeto: "todas", criterio: "acoplo AC en el lado correcto", estado: "no_ejecutado", nota: "necesita la dirección TX/RX del esquema" });
  const resumen: Record<string, Record<Estado, number>> = {};
  for (const r of out) { resumen[r.verificador] ??= { cumple: 0, no_cumple: 0, no_ejecutado: 0 }; resumen[r.verificador][r.estado]++; }
  return { resultados: out, resumen, relleno };
}
