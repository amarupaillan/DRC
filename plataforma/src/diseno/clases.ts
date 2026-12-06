// Clase de interfaz de cada red por su nombre. Los nombres son los de las placas de Raspberry Pi;
// la plantilla `knowledge/interfaces/plantillas/interfaces.kicad_dru` usa estas mismas clases.
import type { ClaseRed } from "./referencia.ts";

export type ClaseInterfaz = "HDMI" | "ETH" | "MIPI" | "PCIE" | "USB3" | "USB2";

const REGLAS: [ClaseInterfaz, RegExp][] = [
  ["HDMI", /HDMI\d?_(D\d|CK)_[PN]$/i],
  ["ETH", /(^|\/)TRD\d_[PN]$|ETH\d?_(TX|RX|TRD)\w*_[PN]$/i],
  ["MIPI", /(CAM|DSI|CSI|DPHY)\d?_(D\d|C|CK|CLK)_[PN]$/i],
  ["PCIE", /PCIE\w*_(TX|RX|CLK)\w*_[PN]$/i],
  ["USB3", /USB3[\w-]*(TX|RX)\w*_[PN]$/i],
  ["USB2", /(USB\d?|USB[DH]|HD\d|USB3-\d-D)_[PN]$|USB\d?_D[PM]$|(^|\/)D[PM]\d?$/i],
];

export function claseDeRed(nombre: string): ClaseInterfaz | null {
  const base = nombre.split("/").pop() ?? nombre;
  for (const [c, re] of REGLAS) if (re.test(base)) return c;
  return null;
}

/** Par diferencial: devuelve el nombre del otro miembro y cuál es este. */
export function miembroPar(nombre: string): { par: string; lado: "P" | "N" } | null {
  let m = /^(.*[_-])([PN])$/.exec(nombre);
  if (m) return { par: m[1] + (m[2] === "P" ? "N" : "P"), lado: m[2] as "P" | "N" };
  m = /^(.*D)([PM])$/.exec(nombre);
  if (m) return { par: m[1] + (m[2] === "P" ? "M" : "P"), lado: m[2] === "P" ? "P" : "N" };
  return null;
}

/**
 * Anchos de cada interfaz tomados de la clase de impedancia de la referencia, que ya está
 * calculada para su apilado: 90 Ω (USB, PCIe) y 100 Ω (HDMI, Ethernet, MIPI).
 */
export function clasesDeInterfaz(fuente: ClaseRed[]): Record<ClaseInterfaz, Omit<ClaseRed, "redes" | "patrones" | "nombre">> {
  const por = (n: string) => fuente.find((c) => c.nombre === n);
  const base = por("Default") ?? fuente[0];
  const de = (n: string) => {
    const c = por(n) ?? base;
    return { pista_mm: c.par_ancho_mm || c.pista_mm, separacion_mm: base.separacion_mm, par_ancho_mm: c.par_ancho_mm, par_separacion_mm: c.par_separacion_mm, via_mm: c.via_mm, taladro_mm: c.taladro_mm };
  };
  return { USB2: de("90R"), USB3: de("90R"), PCIE: de("90R"), HDMI: por("HDMI") ? de("HDMI") : de("100R"), ETH: de("100R"), MIPI: de("100R") };
}
