import type { Componente, Conexion, Diseno, Extremo } from "./tipos.ts";

export type Rect = { x0: number; y0: number; x1: number; y1: number };

export type Pad = { nombre: string; x: number; y: number; largo: number; ancho: number; forma: "circulo" | "rect" };

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Tamaño en planta del cuerpo, ya rotado. */
export function tamanoPlanta(c: Componente): { dx: number; dy: number } {
  return c.rot === 90 ? { dx: c.cuerpo.ancho_mm, dy: c.cuerpo.largo_mm } : { dx: c.cuerpo.largo_mm, dy: c.cuerpo.ancho_mm };
}

/** Rectángulo del cuerpo en coordenadas de placa (origen en la esquina de la placa). */
export function rectComponente(c: Componente): Rect {
  const { dx, dy } = tamanoPlanta(c);
  return { x0: r6(c.x_mm - dx / 2), y0: r6(c.y_mm - dy / 2), x1: r6(c.x_mm + dx / 2), y1: r6(c.y_mm + dy / 2) };
}

export function solapan(a: Rect, b: Rect, margen = 0): boolean {
  return a.x0 < b.x1 + margen && b.x0 < a.x1 + margen && a.y0 < b.y1 + margen && b.y0 < a.y1 + margen;
}

const LETRAS_BGA = "ABCDEFGHJKLMNPRTUVWY".split("");

/** Nombre de fila al estilo JEDEC: A, B, … Y (sin I, O, Q, S, X, Z), luego AA, AB, … */
export function filaBga(i: number): string {
  const n = LETRAS_BGA.length;
  if (i < n) return LETRAS_BGA[i];
  return LETRAS_BGA[Math.floor(i / n) - 1] + LETRAS_BGA[i % n];
}

/** Pads del componente, relativos a su centro y sin rotar. */
export function padsLocales(c: Componente): Pad[] {
  const p = c.pads;
  const out: Pad[] = [];
  if (p.patron === "matriz") {
    const ox = -((p.columnas - 1) * p.paso_mm) / 2;
    const oy = -((p.filas - 1) * p.paso_mm) / 2;
    for (let f = 0; f < p.filas; f++) {
      for (let k = 0; k < p.columnas; k++) {
        out.push({ nombre: `${filaBga(f)}${k + 1}`, x: r6(ox + k * p.paso_mm), y: r6(oy + f * p.paso_mm), largo: p.pad_mm, ancho: p.pad_mm, forma: "circulo" });
      }
    }
  } else if (p.patron === "perimetral") {
    const L = c.cuerpo.largo_mm;
    const W = c.cuerpo.ancho_mm;
    const span = (p.por_lado - 1) * p.paso_mm;
    let n = 1;
    // Lado izquierdo (de arriba a abajo), inferior, derecho, superior: antihorario como un QFN.
    for (let i = 0; i < p.por_lado; i++) out.push({ nombre: String(n++), x: r6(-L / 2 + p.pad_largo_mm / 2), y: r6(-span / 2 + i * p.paso_mm), largo: p.pad_largo_mm, ancho: p.pad_ancho_mm, forma: "rect" });
    for (let i = 0; i < p.por_lado; i++) out.push({ nombre: String(n++), x: r6(-span / 2 + i * p.paso_mm), y: r6(W / 2 - p.pad_largo_mm / 2), largo: p.pad_ancho_mm, ancho: p.pad_largo_mm, forma: "rect" });
    for (let i = 0; i < p.por_lado; i++) out.push({ nombre: String(n++), x: r6(L / 2 - p.pad_largo_mm / 2), y: r6(span / 2 - i * p.paso_mm), largo: p.pad_largo_mm, ancho: p.pad_ancho_mm, forma: "rect" });
    for (let i = 0; i < p.por_lado; i++) out.push({ nombre: String(n++), x: r6(span / 2 - i * p.paso_mm), y: r6(-W / 2 + p.pad_largo_mm / 2), largo: p.pad_ancho_mm, ancho: p.pad_largo_mm, forma: "rect" });
  } else if (p.patron === "dos") {
    const off = c.cuerpo.largo_mm / 2 - p.pad_largo_mm / 2;
    out.push({ nombre: "1", x: r6(-off), y: 0, largo: p.pad_largo_mm, ancho: p.pad_ancho_mm, forma: "rect" });
    out.push({ nombre: "2", x: r6(off), y: 0, largo: p.pad_largo_mm, ancho: p.pad_ancho_mm, forma: "rect" });
  }
  return out;
}

/** Pads en coordenadas de placa, con la rotación aplicada. */
export function padsAbsolutos(c: Componente): Pad[] {
  return padsLocales(c).map((p) =>
    c.rot === 90
      ? { ...p, x: r6(c.x_mm - p.y), y: r6(c.y_mm + p.x), largo: p.ancho, ancho: p.largo }
      : { ...p, x: r6(c.x_mm + p.x), y: r6(c.y_mm + p.y) },
  );
}

export function resolverExtremo(d: Diseno, e: Extremo): { x: number; y: number } | null {
  if (typeof e !== "string") return { x: e.x_mm, y: e.y_mm };
  const [ref, pad] = e.split(".");
  const comp = d.componentes.find((c) => c.ref === ref);
  if (!comp) {
    const via = d.vias.find((v) => v.id === e);
    return via ? { x: via.x_mm, y: via.y_mm } : null;
  }
  const p = padsAbsolutos(comp).find((x) => x.nombre === pad);
  return p ? { x: p.x, y: p.y } : null;
}

/** Puntos de la conexión, en coordenadas de placa. `null` si un extremo no existe. */
export function puntosConexion(d: Diseno, c: Conexion): [number, number][] | null {
  const a = resolverExtremo(d, c.de);
  const b = resolverExtremo(d, c.a);
  if (!a || !b) return null;
  const pts: [number, number][] = [[a.x, a.y]];
  if (c.ruta && c.ruta.length > 0) pts.push(...c.ruta);
  else if (c.codo === "hv" && a.x !== b.x && a.y !== b.y) pts.push([b.x, a.y]);
  else if (c.codo === "vh" && a.x !== b.x && a.y !== b.y) pts.push([a.x, b.y]);
  pts.push([b.x, b.y]);
  return pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
}

export function longitudRuta(pts: [number, number][]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}

export type Apilado = {
  alturaSup: number;
  alturaInf: number;
  difusorPlaca: number;
  difusorParedSup: number;
  difusorParedInf: number;
  /** Alto total del módulo: componentes inferiores + placa + difusor de placa + componentes superiores. */
  altoModulo: number;
  /** Altura de la cara inferior de la placa sobre el interior de la pared inferior. */
  zPlaca: number;
  holguraSup: number;
  holguraInf: number;
  /** Placa centrada en planta dentro de la cavidad. */
  margenX: number;
  margenY: number;
};

/**
 * Apilado sin redondear. Las comprobaciones comparan con estos valores; `apilado` los redondea para
 * presentarlos. Redondear antes de comparar hacía desaparecer un margen de 0,4999998 mm frente a 0,50 mm (#43).
 */
export function apiladoExacto(d: Diseno): Apilado {
  const altos = (lado: "superior" | "inferior") => Math.max(0, ...d.componentes.filter((c) => c.lado === lado).map((c) => c.cuerpo.alto_mm));
  const suma = (sobre: string) => d.termica.difusores.filter((x) => x.sobre === sobre).reduce((s, x) => s + x.espesor_mm, 0);
  const alturaSup = altos("superior");
  const alturaInf = altos("inferior");
  const difusorPlaca = suma("placa");
  const difusorParedSup = suma("pared_superior");
  const difusorParedInf = suma("pared_inferior");
  const altoModulo = alturaInf + difusorPlaca + d.placa.espesor_mm + alturaSup;
  const disponible = d.envolvente.interior.alto_mm - difusorParedSup - difusorParedInf;
  const zPlaca = d.placa.z_mm ?? difusorParedInf + (disponible - altoModulo) / 2 + alturaInf + difusorPlaca;
  const holguraSup = d.envolvente.interior.alto_mm - difusorParedSup - (zPlaca + d.placa.espesor_mm + alturaSup);
  const holguraInf = zPlaca - difusorPlaca - alturaInf - difusorParedInf;
  return {
    alturaSup,
    alturaInf,
    difusorPlaca,
    difusorParedSup,
    difusorParedInf,
    altoModulo,
    zPlaca,
    holguraSup,
    holguraInf,
    margenX: (d.envolvente.interior.largo_mm - d.placa.largo_mm) / 2,
    margenY: (d.envolvente.interior.ancho_mm - d.placa.ancho_mm) / 2,
  };
}

/** Apilado redondeado a 6 decimales, para mostrar y guardar. No usar para decidir. */
export function apilado(d: Diseno): Apilado {
  const a = apiladoExacto(d);
  return {
    ...a,
    altoModulo: r6(a.altoModulo),
    zPlaca: r6(a.zPlaca),
    holguraSup: r6(a.holguraSup),
    holguraInf: r6(a.holguraInf),
    margenX: r6(a.margenX),
    margenY: r6(a.margenY),
  };
}

/** Espacio libre entre la cara superior (o inferior) de un componente y la pared o su difusor. */
export function huecoSobreComponente(d: Diseno, c: Componente, ap: Apilado = apilado(d)): number {
  if (c.lado === "superior") {
    return r6(d.envolvente.interior.alto_mm - ap.difusorParedSup - (ap.zPlaca + d.placa.espesor_mm + c.cuerpo.alto_mm));
  }
  return r6(ap.zPlaca - ap.difusorPlaca - c.cuerpo.alto_mm - ap.difusorParedInf);
}
