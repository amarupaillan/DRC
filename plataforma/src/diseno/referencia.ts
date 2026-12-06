// Extrae de una placa probada lo que el diseñador necesita para crear placas nuevas:
// piezas, pines del módulo, mecánica, clases de red y bloques con su ubicación y ruteo.
import { createHash } from "node:crypto";
import {
  capa, escribir, esLista, hijo, hijos, leer, nombre, num, red, rotar, texto,
  type Lista, type Pt,
} from "./sexpr.ts";

export type Borde = "N" | "S" | "E" | "O";
export interface Pieza {
  clave: string;
  huella: string;
  valor: string;
  mpn: string;
  fabricante: string;
  proveedor: string;
  codigoProveedor: string;
  descripcion: string;
  datasheet: string;
  modelos3d: string[];
  refs: string[];
  pads: number;
  cuerpo_mm: [number, number];
  categoria: string;
  /** Marca de evidencia: los datos salen de un diseño fabricado; los pines no se cruzaron con la hoja de datos. */
  marca: "Extraída";
}
export interface PinModulo { pad: string; red: string; grupo: string }
export interface Bloque {
  id: string;
  funcion: string;
  hoja: string;
  ancla: string;
  refs: string[];
  /** Posición y giro del ancla en la referencia: el bloque se mueve como un cuerpo rígido. */
  origen: { x: number; y: number; giro: number };
  caja: [number, number, number, number];
  bordeAncla: Borde | null;
  /** Redes que salen del bloque, con la pieza externa a la que llegan. */
  puertos: { red: string; hacia: string[] }[];
  redesInternas: string[];
  huellas: string[];
  pistas: string[];
  zonas: string[];
}
export interface Mecanica {
  caja: [number, number, number, number];
  contorno: string[];
  agujeros: { ref: string; x: number; y: number; diametro: number; huella: string }[];
  conectoresBorde: { ref: string; funcion: string; borde: Borde; x: number; y: number; giro: number; sobresale_mm: number }[];
  textosSerigrafia: string[];
  notas: string[];
  grosor_mm: number;
  capasCobre: string[];
}
export interface ClaseRed {
  nombre: string;
  pista_mm: number;
  separacion_mm: number;
  par_ancho_mm: number;
  par_separacion_mm: number;
  via_mm: number;
  taladro_mm: number;
  redes: string[];
  patrones: string[];
}
export interface Referencia {
  id: string;
  fuente: { archivo: string; version: string; generador: string; sha256: string };
  encabezado: string[];
  /** Planos de tierra y alimentación (zonas grandes): se rehacen con el contorno nuevo. */
  planos: string[];
  /** Huellas que no son componentes: agujeros de montaje, fiduciales, logos. */
  mecanicas: { ref: string; huella: string; x: number; y: number; nodo: string }[];
  /** Dibujos y textos de placa fuera del contorno, y otros elementos de nivel superior. */
  graficos: string[];
  otros: string[];
  tablaRedes: { numero: string; nombre: string }[];
  piezas: Pieza[];
  modulo: { ref: string; huella: string; pines: PinModulo[] } | null;
  bloques: Bloque[];
  mecanica: Mecanica;
  clases: ClaseRed[];
  reglas: Record<string, number | boolean>;
  avisos: string[];
}

const ES_TIERRA_O_RIEL = /(^|\/)(GND|AGND|DGND|PGND|GNDA|VBUS|VSYS|VIN|VCC|VDD|VBAT)[^/]*$|(^|\/)\+?\d+V\d*[^/]*$|(^|\/)[+-]?\d*V\d+[^/]*$|3V3|1V8|5V/i;
const NO_COMPONENTE = /MountingHole|Fiducial|Logo|NetTie|Symbol/i;
/** Distancia entre patios a partir de la cual dos piezas del mismo circuito son lugares distintos. */
const SEPARACION_BLOQUE_MM = 6;
export const CONECTOR = /Conn|Connector|PinHeader|PinSocket|USB|HDMI|RJ45|TRJG|MagJack|SDCARD|SD_|microSD|PCIe|M\.2|BarrelJack|DC-|FH12|FPC|JST|Battery|Jack|Header/i;

export function funcionDe(huella: string, valor: string, ref: string): string {
  const s = `${huella.split(":").pop()} ${valor}`;
  const tabla: [RegExp, string][] = [
    [/Compute-Module|Compute_Module|^CM[45]\b/i, "modulo"], [/HDMI|690-019/i, "hdmi"], [/TRJG|RJ45|MagJack/i, "ethernet"],
    [/USB_C|USB4105|Type-?C/i, "usb-c"], [/USB3|UBAF/i, "usb3-a"], [/USB_Micro|UCON|USB_OTG/i, "usb-micro"],
    [/67298|USB_A/i, "usb2-a"], [/USB/i, "usb"], [/PCIe|M\.2/i, "pcie"],
    [/SDCARD|SD_Card|microSD/i, "microsd"], [/FH12|FPC|DSI|CSI/i, "mipi"], [/PinHeader_2x20|PinSocket_2x20/i, "gpio40"],
    [/Battery|PCF85/i, "rtc"], [/BarrelJack|DC-0|Jack_DC/i, "entrada-dc"], [/Fan/i, "ventilador"],
    [/171826|Molex_Mini-Fit|Power_Conn/i, "entrada-12v"],
    [/PinHeader|PinSocket|Header/i, "cabezal"], [/JST/i, "jst"], [/AP6450|Buck|TPS54|AP3441/i, "fuente"],
  ];
  for (const [re, f] of tabla) if (re.test(s)) return f;
  return /^U/.test(ref) ? "ic" : "otro";
}

function categoriaDe(huella: string, ref: string): string {
  if (/^R\d|^R_/.test(ref) || /:R_\d/.test(huella)) return "resistencia";
  if (/^C\d/.test(ref) || /:C_\d|CP_/.test(huella)) return "condensador";
  if (/^L\d/.test(ref)) return "bobina";
  if (/^(D|LED)\d/.test(ref) || /LED_/.test(huella)) return "diodo";
  if (/^(Y|X)\d/.test(ref) || /Crystal/i.test(huella)) return "cristal";
  if (/^Q\d/.test(ref)) return "transistor";
  if (CONECTOR.test(huella) || /^(J|P|CN)\d/.test(ref)) return "conector";
  if (/^U\d/.test(ref)) return "ic";
  return "otro";
}

export interface Huella {
  nodo: Lista;
  ref: string;
  valor: string;
  huella: string;
  hoja: string;
  props: Record<string, string>;
  at: Pt;
  giro: number;
  lado: "F" | "B";
  pads: { num: string; red: string; at: Pt; tipo: string; taladro: number }[];
  caja: [number, number, number, number];
  modelos: string[];
}

function cajaLocal(n: Lista): [number, number, number, number] {
  // Patio (CrtYd) si existe; si no, la unión de pads, Fab, serigrafía y capas mecánicas,
  // porque las huellas propias de Raspberry traen el cuerpo dibujado en Eco1/Eco2.
  const crt: number[] = [Infinity, Infinity, -Infinity, -Infinity];
  const resto = [...crt];
  const crecer = (b: number[], x: number, y: number) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); };
  for (const c of n) {
    if (!esLista(c)) continue;
    const t = nombre(c);
    if (t === "pad") {
      const at = hijo(c, "at"), sz = hijo(c, "size");
      const r = Math.max(num(sz, 1), num(sz, 2, num(sz, 1))) / 2;
      crecer(resto, num(at, 1) - r, num(at, 2) - r); crecer(resto, num(at, 1) + r, num(at, 2) + r);
    } else if (t.startsWith("fp_") && t !== "fp_text") {
      const l = capa(c);
      const b = /\.CrtYd$/.test(l) ? crt : /\.Fab$|\.SilkS$|^Eco\d\.User$/.test(l) ? resto : null;
      if (!b) continue;
      for (const k of ["start", "end", "mid"]) { const p = hijo(c, k); if (p) crecer(b, num(p, 1), num(p, 2)); }
      const pts = hijo(c, "pts");
      if (pts) for (const xy of hijos(pts, "xy")) crecer(b, num(xy, 1), num(xy, 2));
    }
  }
  const ok = (b: number[]) => Number.isFinite(b[0]) && b[2] - b[0] > 0.05;
  const b = ok(crt) ? crt : ok(resto) ? resto : [0, 0, 0, 0];
  return b as [number, number, number, number];
}

export function leerHuella(n: Lista, tabla: Map<string, string>): Huella {
  const at = hijo(n, "at");
  const props: Record<string, string> = {};
  for (const p of hijos(n, "property")) props[texto(p, 1)] = texto(p, 2);
  for (const t of hijos(n, "fp_text")) {
    if (texto(t, 1) === "reference") props.Reference ??= texto(t, 2);
    if (texto(t, 1) === "value") props.Value ??= texto(t, 2);
  }
  const origen = { x: num(at, 1), y: num(at, 2) };
  const giro = num(at, 3);
  const aPlaca = (p: Pt): Pt => { const r = rotar(p, giro); return { x: origen.x + r.x, y: origen.y + r.y }; };
  const pads = hijos(n, "pad").map((p) => {
    const pa = hijo(p, "at");
    const d = hijo(p, "drill");
    const vals = (d ?? []).slice(1).filter((v) => !esLista(v) && v.a !== "oval").map((v) => parseFloat((v as { a: string }).a)).filter(Number.isFinite);
    return { num: texto(p, 1), red: red(p, tabla), at: aPlaca({ x: num(pa, 1), y: num(pa, 2) }), tipo: texto(p, 2), taladro: vals.length ? Math.min(...vals) : 0 };
  });
  const hojaProp = props.Sheetfile ?? texto(hijo(n, "sheetfile"), 1);
  return {
    nodo: n, ref: props.Reference ?? "", valor: props.Value ?? "", huella: texto(n, 1),
    hoja: hojaProp || "", props, at: origen, giro, lado: capa(n) === "B.Cu" ? "B" : "F", pads,
    caja: cajaLocal(n), modelos: hijos(n, "model").map((m) => texto(m, 1).split(/[\\/]/).pop() ?? ""),
  };
}

export function cajaEnPlaca(h: Huella): [number, number, number, number] {
  const [a, b, c, d] = h.caja;
  const pts = [[a, b], [c, b], [c, d], [a, d]].map(([x, y]) => { const r = rotar({ x, y }, h.giro); return { x: h.at.x + r.x, y: h.at.y + r.y }; });
  return [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y))];
}

function puntosDe(n: Lista): Pt[] {
  const out: Pt[] = [];
  for (const k of ["start", "end", "at", "mid"]) { const p = hijo(n, k); if (p) out.push({ x: num(p, 1), y: num(p, 2) }); }
  return out;
}

const grupoPin = (r: string) => {
  const base = r.split("/").pop() ?? r;
  const m = /^(HDMI\d|ETH|TRD\d|USB\d?|PCIE|CAM\d|DSI\d|CSI\d|SD|GPIO|ID_|RUN|GLOBAL_EN|EEPROM|LED|BOOT|PI_|CM_|nRPI|nPWR|WL_|BT_|VBAT|\+?\d+V\d*|GND|AIN|USBOTG|POE)/i.exec(base);
  return m ? m[1].toUpperCase().replace(/^TRD\d$/, "ETH") : "OTRO";
};

export function extraerReferencia(id: string, pcb: string, pro: unknown, archivo: string): Referencia {
  const root = leer(pcb).find((n) => nombre(n) === "kicad_pcb") as Lista | undefined;
  if (!root) throw new Error("No es un archivo .kicad_pcb.");
  const avisos: string[] = [];
  const tabla = new Map<string, string>();
  for (const n of hijos(root, "net")) tabla.set(texto(n, 1), texto(n, 2));

  const encabezado: string[] = [];
  const huellas: Huella[] = [];
  const pistas: { nodo: Lista; red: string; pts: Pt[] }[] = [];
  const zonas: { nodo: Lista; red: string; pts: Pt[] }[] = [];
  const contorno: string[] = [];
  const textosSerigrafia: string[] = [];
  const notas: string[] = [];
  const graficos: string[] = [];
  const otros: string[] = [];
  const contornoPts: Pt[] = [];
  for (const n of root.slice(1)) {
    if (!esLista(n)) continue;
    const t = nombre(n);
    if (["version", "generator", "generator_version", "general", "paper", "title_block", "layers", "setup"].includes(t)) encabezado.push(escribir(n));
    else if (t === "footprint" || t === "module") huellas.push(leerHuella(n, tabla));
    else if (t === "segment" || t === "arc" || t === "via") pistas.push({ nodo: n, red: red(n, tabla), pts: puntosDe(n) });
    else if (t === "zone") {
      const z = n.filter((c) => !(esLista(c) && nombre(c) === "filled_polygon"));
      const pts = hijos(hijo(n, "polygon") ?? [], "pts").flatMap((p) => hijos(p, "xy")).map((xy) => ({ x: num(xy, 1), y: num(xy, 2) }));
      zonas.push({ nodo: z, red: red(n, tabla) || texto(hijo(n, "net_name"), 1), pts });
    } else if (t.startsWith("gr_")) {
      const l = capa(n);
      if (l !== "Edge.Cuts") graficos.push(escribir(n));
      if (l === "Edge.Cuts") { contorno.push(escribir(n)); contornoPts.push(...puntosDe(n)); for (const p of hijos(hijo(n, "pts") ?? [], "xy")) contornoPts.push({ x: num(p, 1), y: num(p, 2) }); }
      else if (t === "gr_text") (/SilkS/.test(l) ? textosSerigrafia : notas).push(texto(n, 1));
    } else if (t !== "net") otros.push(escribir(n));
  }
  for (const h of huellas) for (const c of h.nodo) {
    if (esLista(c) && nombre(c).startsWith("fp_") && capa(c) === "Edge.Cuts") avisos.push(`${h.ref} trae contorno dentro de la huella; no se copia a la mecánica.`);
  }
  if (!contornoPts.length) throw new Error("Sin contorno en Edge.Cuts.");
  const caja: [number, number, number, number] = [
    Math.min(...contornoPts.map((p) => p.x)), Math.min(...contornoPts.map((p) => p.y)),
    Math.max(...contornoPts.map((p) => p.x)), Math.max(...contornoPts.map((p) => p.y)),
  ];

  // Piezas: una por huella, valor y número de parte.
  const piezas = new Map<string, Pieza>();
  for (const h of huellas) {
    if (NO_COMPONENTE.test(h.huella) || !h.ref || h.ref.startsWith("#")) continue;
    const mpn = h.props.Field6 ?? h.props.MPN ?? h.props["Manufacturer Part Number"] ?? "";
    const clave = `${h.huella}|${h.valor}|${mpn}`;
    const p = piezas.get(clave);
    if (p) { p.refs.push(h.ref); continue; }
    piezas.set(clave, {
      clave, huella: h.huella, valor: h.valor, mpn,
      fabricante: h.props.Field7 ?? h.props.Manufacturer ?? "",
      proveedor: h.props.Field4 ?? "", codigoProveedor: h.props.Field5 ?? "",
      descripcion: h.props["Part Description"] ?? h.props.Description ?? "",
      datasheet: h.props.Datasheet && h.props.Datasheet !== "~" ? h.props.Datasheet : "",
      modelos3d: h.modelos, refs: [h.ref], pads: h.pads.length,
      cuerpo_mm: [+(h.caja[2] - h.caja[0]).toFixed(3), +(h.caja[3] - h.caja[1]).toFixed(3)],
      categoria: categoriaDe(h.huella, h.ref), marca: "Extraída",
    });
  }

  // Módulo: la huella con más pads entre las que nombran un Compute Module.
  const modHuella = huellas.filter((h) => funcionDe(h.huella, h.valor, h.ref) === "modulo").sort((a, b) => b.pads.length - a.pads.length)[0];
  const modulo = modHuella ? {
    ref: modHuella.ref, huella: modHuella.huella,
    pines: modHuella.pads.filter((p) => p.num).map((p) => ({ pad: p.num, red: p.red, grupo: p.red ? grupoPin(p.red) : "SIN_CONEXION" }))
      .sort((a, b) => a.pad.localeCompare(b.pad, "en", { numeric: true })),
  } : null;
  if (!modulo) avisos.push("No se encontró un Compute Module: la placa no tiene módulo central.");

  // Bloques: componentes unidos por redes de señal, sin pasar por el módulo ni por tierras y rieles.
  const comps = huellas.filter((h) => h.ref && !NO_COMPONENTE.test(h.huella) && h !== modHuella);
  const padsPorRed = new Map<string, Huella[]>();
  for (const h of huellas) for (const p of h.pads) if (p.red) {
    const l = padsPorRed.get(p.red) ?? [];
    if (!l.includes(h)) l.push(h);
    padsPorRed.set(p.red, l);
  }
  const compartida = (r: string) => ES_TIERRA_O_RIEL.test(r) || (padsPorRed.get(r)?.length ?? 0) > 10;
  const padre = new Map<Huella, Huella>(comps.map((h) => [h, h]));
  const raiz = (h: Huella): Huella => { let r = h; while (padre.get(r) !== r) r = padre.get(r)!; return r; };
  for (const [r, hs] of padsPorRed) {
    if (compartida(r)) continue;
    // Solo dentro de la misma hoja: el diseñador ya separó las funciones al dibujar el esquema.
    const porHoja = new Map<string, Huella[]>();
    for (const h of hs) if (padre.has(h)) porHoja.set(h.hoja, [...(porHoja.get(h.hoja) ?? []), h]);
    for (const dentro of porHoja.values()) for (let i = 1; i < dentro.length; i++) padre.set(raiz(dentro[i]), raiz(dentro[0]));
  }
  // Piezas sueltas (desacople, pull-ups a rieles): al grupo de la pieza más cercana que comparte una red.
  const grupos = new Map<Huella, Huella[]>();
  for (const h of comps) { const r = raiz(h); grupos.set(r, [...(grupos.get(r) ?? []), h]); }
  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const [r, miembros] of [...grupos]) {
    if (miembros.length > 3 || miembros.some((h) => CONECTOR.test(h.huella) || /^U\d/.test(h.ref))) continue;
    let mejor: { d: number; h: Huella } | null = null;
    for (const h of miembros) for (const p of h.pads) for (const o of padsPorRed.get(p.red) ?? []) {
      if (miembros.includes(o) || !padre.has(o)) continue;
      for (const q of o.pads) if (q.red === p.red) { const d = dist(p.at, q.at); if (!mejor || d < mejor.d) mejor = { d, h: o }; }
    }
    const destino = mejor ? raiz(mejor.h) : r;
    if (destino === r || !grupos.has(destino)) continue;
    grupos.delete(r);
    for (const h of miembros) padre.set(h, destino);
    grupos.get(destino)!.push(...miembros);
  }

  // Un bloque es también un lugar: si sus piezas están en zonas separadas de la placa, se parte.
  const separacion = (a: Huella, b: Huella) => {
    const [a0, a1, a2, a3] = cajaEnPlaca(a), [b0, b1, b2, b3] = cajaEnPlaca(b);
    return Math.hypot(Math.max(0, b0 - a2, a0 - b2), Math.max(0, b1 - a3, a1 - b3));
  };
  for (const [r, miembros] of [...grupos]) {
    if (miembros.length < 2) continue;
    const resto = new Set(miembros);
    const partes: Huella[][] = [];
    while (resto.size) {
      const semilla = resto.values().next().value as Huella;
      const parte = [semilla];
      resto.delete(semilla);
      for (let i = 0; i < parte.length; i++) for (const o of [...resto]) if (separacion(parte[i], o) <= SEPARACION_BLOQUE_MM) { parte.push(o); resto.delete(o); }
      partes.push(parte);
    }
    if (partes.length === 1) continue;
    grupos.delete(r);
    for (const p of partes) grupos.set(p[0], p);
  }

  const duenoDePad = new Map<string, string>();
  const bloqueDe = new Map<Huella, string>();
  const bloques: Bloque[] = [];
  const usados = new Set<string>();
  const lista = [...grupos.values()].sort((a, b) => b.length - a.length);
  if (modHuella) lista.unshift([modHuella]);
  for (const miembros of lista) {
    const ancla = miembros.find((h) => h === modHuella)
      ?? [...miembros].filter((h) => CONECTOR.test(h.huella) || /^(J|P|CN)\d/.test(h.ref)).sort((a, b) => b.pads.length - a.pads.length)[0]
      ?? [...miembros].sort((a, b) => b.pads.length - a.pads.length)[0];
    const hub = miembros.some((h) => /USB25\d\d|USB57\d\d|VL80\d|FE1\.1/i.test(h.valor));
    const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
    const base = hub ? "usb-hub" : funcionDe(ancla.huella, ancla.valor, ancla.ref);
    const funcion = base === "ic" ? `ic-${slug(ancla.valor)}` : base === "otro" ? `pasivos-${slug(ancla.hoja.replace(/.kicad_sch$/, ""))}` : base;
    let id = funcion;
    for (let k = 2; usados.has(id); k++) id = `${funcion}-${k}`;
    usados.add(id);
    const hojas = new Map<string, number>();
    for (const h of miembros) hojas.set(h.hoja, (hojas.get(h.hoja) ?? 0) + 1);
    for (const h of miembros) { bloqueDe.set(h, id); for (const p of h.pads) duenoDePad.set(`${h.ref}:${p.num}`, id); }
    const cajas = miembros.map(cajaEnPlaca);
    bloques.push({
      id, funcion, hoja: [...hojas].sort((a, b) => b[1] - a[1])[0][0], ancla: ancla.ref,
      refs: miembros.map((h) => h.ref).sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
      origen: { x: ancla.at.x, y: ancla.at.y, giro: ancla.giro },
      caja: [Math.min(...cajas.map((c) => c[0])), Math.min(...cajas.map((c) => c[1])), Math.max(...cajas.map((c) => c[2])), Math.max(...cajas.map((c) => c[3]))],
      bordeAncla: null, puertos: [], redesInternas: [],
      huellas: miembros.map((h) => escribir(h.nodo)), pistas: [], zonas: [],
    });
  }
  const porId = new Map(bloques.map((b) => [b.id, b]));

  // Redes internas y puertos de cada bloque.
  for (const [r, hs] of padsPorRed) {
    const ids = new Set(hs.map((h) => bloqueDe.get(h)).filter((x): x is string => !!x));
    for (const id of ids) {
      const b = porId.get(id)!;
      if (ids.size === 1) b.redesInternas.push(r);
      else b.puertos.push({ red: r, hacia: [...ids].filter((x) => x !== id) });
    }
  }

  // Cada pista, vía y zona va al bloque del pad más cercano de su misma red.
  const padsRed = new Map<string, { at: Pt; bloque: string }[]>();
  for (const h of huellas) {
    const id = bloqueDe.get(h);
    if (!id) continue;
    for (const p of h.pads) if (p.red) padsRed.set(p.red, [...(padsRed.get(p.red) ?? []), { at: p.at, bloque: id }]);
  }
  const masCercano = (r: string, pts: Pt[]) => {
    let mejor: { d: number; b: string } | null = null;
    for (const p of padsRed.get(r) ?? []) for (const q of pts) { const d = dist(p.at, q); if (!mejor || d < mejor.d) mejor = { d, b: p.bloque }; }
    return mejor?.b;
  };
  let sinDueno = 0;
  for (const t of pistas) {
    const id = masCercano(t.red, t.pts);
    if (id) porId.get(id)!.pistas.push(escribir(t.nodo)); else sinDueno++;
  }
  const planos: string[] = [];
  const area = caja ? (caja[2] - caja[0]) * (caja[3] - caja[1]) : 1;
  for (const z of zonas) {
    const zx = z.pts.map((p) => p.x), zy = z.pts.map((p) => p.y);
    const a = zx.length ? (Math.max(...zx) - Math.min(...zx)) * (Math.max(...zy) - Math.min(...zy)) : 0;
    if (a > area * 0.4) { planos.push(escribir(z.nodo)); continue; }
    const c = { x: zx.reduce((s, v) => s + v, 0) / (zx.length || 1), y: zy.reduce((s, v) => s + v, 0) / (zy.length || 1) };
    const id = z.red ? masCercano(z.red, [c]) : undefined;
    if (id) porId.get(id)!.zonas.push(escribir(z.nodo)); else planos.push(escribir(z.nodo));
  }
  if (sinDueno) avisos.push(`${sinDueno} pistas o vías sin pad de su red: se descartan (restos o redes sin conexión).`);

  // Mecánica: agujeros y conectores que tocan el borde.
  const agujeros = huellas.flatMap((h) => {
    const soloTaladro = h.pads.length > 0 && h.pads.every((p) => p.tipo === "np_thru_hole");
    if (!/MountingHole/i.test(h.huella) && !soloTaladro) return [];
    const d = Math.max(...h.pads.map((p) => p.taladro), 0) || parseFloat(/(\d+(?:\.\d+)?)mm/.exec(h.huella)?.[1] ?? "0");
    return [{ ref: h.ref, x: h.at.x, y: h.at.y, diametro: d, huella: h.huella }];
  });
  const conectoresBorde: Mecanica["conectoresBorde"] = [];
  for (const h of huellas) {
    const id = bloqueDe.get(h);
    if (!id || h === modHuella || !(CONECTOR.test(h.huella) || /^(J|CN|BT)\d/.test(h.ref))) continue;
    const b = porId.get(id)!;
    const [x0, y0, x1, y1] = cajaEnPlaca(h);
    const lados: [Borde, number][] = [["O", caja[0] - x0], ["N", caja[1] - y0], ["E", x1 - caja[2]], ["S", y1 - caja[3]]];
    const [borde, fuera] = lados.sort((a, c) => c[1] - a[1])[0];
    if (fuera > -1.5) {
      if (h.ref === b.ancla) b.bordeAncla = borde;
      conectoresBorde.push({ ref: h.ref, funcion: funcionDe(h.huella, h.valor, h.ref), borde, x: h.at.x, y: h.at.y, giro: h.giro, sobresale_mm: +fuera.toFixed(3) });
    }
  }

  // Clases de red del proyecto (KiCad 6 guarda redes por clase; KiCad 9 usa patrones).
  const ns = (pro as { net_settings?: { classes?: Record<string, unknown>[]; netclass_patterns?: { netclass: string; pattern: string }[] } })?.net_settings;
  const clases: ClaseRed[] = (ns?.classes ?? []).map((c) => ({
    nombre: String(c.name), pista_mm: Number(c.track_width), separacion_mm: Number(c.clearance),
    par_ancho_mm: Number(c.diff_pair_width), par_separacion_mm: Number(c.diff_pair_gap),
    via_mm: Number(c.via_diameter), taladro_mm: Number(c.via_drill),
    redes: Array.isArray(c.nets) ? (c.nets as string[]) : [],
    patrones: (ns?.netclass_patterns ?? []).filter((p) => p.netclass === c.name).map((p) => p.pattern),
  }));
  const reglas = ((pro as { board?: { design_settings?: { rules?: Record<string, number | boolean> } } })?.board?.design_settings?.rules) ?? {};

  const capasCobre = hijos(hijo(root, "layers") ?? [], "").length ? [] : (hijo(root, "layers") ?? []).slice(1).filter(esLista).map((l) => texto(l, 1)).filter((l) => l.endsWith(".Cu"));
  const grosor = num(hijo(hijo(root, "general") ?? [], "thickness"), 1, 1.6);

  return {
    id,
    fuente: { archivo, version: texto(hijo(root, "version"), 1), generador: texto(hijo(root, "generator"), 1), sha256: createHash("sha256").update(pcb).digest("hex") },
    encabezado, planos, graficos, otros,
    mecanicas: huellas.filter((h) => NO_COMPONENTE.test(h.huella)).map((h) => ({ ref: h.ref, huella: h.huella, x: h.at.x, y: h.at.y, nodo: escribir(h.nodo) })),
    tablaRedes: [...tabla].map(([numero, n]) => ({ numero, nombre: n })),
    piezas: [...piezas.values()].sort((a, b) => b.refs.length - a.refs.length),
    modulo, bloques,
    mecanica: { caja, contorno, agujeros, conectoresBorde, textosSerigrafia, notas, grosor_mm: grosor, capasCobre },
    clases, reglas, avisos,
  };
}

/**
 * Archivos de conocimiento de una referencia. La geometría no se copia: queda en la placa fuente,
 * identificada por su hash, y el diseñador la vuelve a extraer al componer.
 */
export function archivosDeConocimiento(r: Referencia): Record<string, unknown> {
  const bloques = r.bloques.map(({ huellas, pistas, zonas, ...b }) => ({
    ...b, cuenta: { huellas: huellas.length, pistas: pistas.length, zonas: zonas.length },
  }));
  return {
    "resumen.json": {
      id: r.id, fuente: r.fuente,
      cuenta: { piezas: r.piezas.length, componentes: r.piezas.reduce((s, p) => s + p.refs.length, 0), bloques: r.bloques.length, redes: r.tablaRedes.length },
      modulo: r.modulo ? { ref: r.modulo.ref, huella: r.modulo.huella, pines: r.modulo.pines.length } : null,
      avisos: r.avisos,
    },
    "piezas.json": r.piezas,
    "modulo.json": r.modulo,
    "mecanica.json": { ...r.mecanica, contorno: r.mecanica.contorno.length },
    "clases-red.json": { clases: r.clases, reglas: r.reglas },
    "bloques.json": bloques,
  };
}
