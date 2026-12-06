/**
 * Hueco 4 · Manos. Cambios concretos sobre una COPIA de la placa. Cada uno toca solo los bloques
 * que nombra y deja el resto del archivo byte a byte igual. Ninguno decide si el resultado sirve:
 * eso lo dice el DRC sobre la revisión nueva, y una persona aprueba antes de aplicarlo.
 */
import { z } from 'zod';
import { bloquesPlaca, type Bloque } from '@/server/runs/sexpr-texto';
import { EdicionImposible, MARGEN_MAX_MM, MARGEN_MIN_MM, recortarContorno } from './recortar';

const desplazamiento = z.number().min(-50).max(50);
const UUID = z.string().regex(/^[0-9a-fA-F-]{8,40}$/, 'uuid inválido');

export const Cambio = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('recortar_contorno'), margenMm: z.number().min(MARGEN_MIN_MM).max(MARGEN_MAX_MM) }),
  z.object({ tipo: z.literal('mover_pista'), uuid: UUID, dxMm: desplazamiento, dyMm: desplazamiento }),
  z.object({ tipo: z.literal('ancho_pista'), uuid: UUID, anchoMm: z.number().min(0.05).max(5) }),
  z.object({ tipo: z.literal('mover_huella'), referencia: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,31}$/, 'referencia inválida'), dxMm: desplazamiento, dyMm: desplazamiento }),
]);
export type Cambio = z.infer<typeof Cambio>;

export interface ResultadoCambio { texto: string; descripcion: string }

const fmt = (n: number) => String(Math.round(n * 1e6) / 1e6);
const reemplazar = (texto: string, b: Bloque, nuevo: string) => texto.slice(0, b.inicio) + nuevo + texto.slice(b.fin);

/** Hijos directos de una lista S-expression dada como texto (posiciones relativas a ese texto). */
function hijosDirectos(lista: string): Bloque[] {
  const envuelto = `(kicad_pcb ${lista.slice(1, -1)})`;
  const desfase = '(kicad_pcb '.length - 1;
  return bloquesPlaca(envuelto).hijos.map((h) => ({ ...h, inicio: h.inicio - desfase, fin: h.fin - desfase }));
}

function moverPunto(bloque: string, cabeza: 'start' | 'end' | 'mid', dx: number, dy: number): string {
  return bloque.replace(new RegExp(`\\(${cabeza}\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\)`), (_m, x, y) => `(${cabeza} ${fmt(Number(x) + dx)} ${fmt(Number(y) + dy)})`);
}

function buscarPista(texto: string, uuid: string): Bloque {
  const b = bloquesPlaca(texto).hijos.find((h) => (h.cabeza === 'segment' || h.cabeza === 'arc') && h.texto.includes(`(uuid "${uuid}")`));
  if (!b) throw new EdicionImposible(`No hay una pista con uuid ${uuid} en esta revisión.`);
  return b;
}

/** Nombre de la red de una pista: `(net "X")` en KiCad 10, o `(net N)` resuelto con la tabla de redes de la placa. */
function nombreRed(placa: string, pista: string): string | null {
  const m = /\(net\s+(\d+)?\s*(?:"([^"]*)")?\s*\)/.exec(pista);
  if (!m) return null;
  if (m[2]) return m[2];
  return new RegExp(`\\(net\\s+${m[1]}\\s+"([^"]*)"\\)`).exec(placa)?.[1] ?? null;
}

export function aplicarCambio(texto: string, c: Cambio): ResultadoCambio {
  switch (c.tipo) {
    case 'recortar_contorno': {
      const r = recortarContorno(texto, c.margenMm);
      return { texto: r.texto, descripcion: r.descripcion };
    }
    case 'mover_pista': {
      const b = buscarPista(texto, c.uuid);
      let nuevo = moverPunto(moverPunto(b.texto, 'start', c.dxMm, c.dyMm), 'end', c.dxMm, c.dyMm);
      if (b.cabeza === 'arc') nuevo = moverPunto(nuevo, 'mid', c.dxMm, c.dyMm);
      const red = nombreRed(texto, b.texto);
      return { texto: reemplazar(texto, b, nuevo), descripcion: `Pista ${c.uuid.slice(0, 8)}${red ? ` (${red})` : ''} movida ${fmt(c.dxMm)}, ${fmt(c.dyMm)} mm. Sus extremos pueden quedar desconectados: lo dice el DRC.` };
    }
    case 'ancho_pista': {
      const b = buscarPista(texto, c.uuid);
      if (!/\(width\s+[\d.]+\)/.test(b.texto)) throw new EdicionImposible('La pista no declara su ancho.');
      const antes = /\(width\s+([\d.]+)\)/.exec(b.texto)![1];
      return { texto: reemplazar(texto, b, b.texto.replace(/\(width\s+[\d.]+\)/, `(width ${fmt(c.anchoMm)})`)), descripcion: `Pista ${c.uuid.slice(0, 8)}: ancho ${antes} → ${fmt(c.anchoMm)} mm.` };
    }
    case 'mover_huella': {
      const ref = new RegExp(`\\(property\\s+"Reference"\\s+"${c.referencia.replace(/[.]/g, '\\.')}"|\\(fp_text\\s+reference\\s+"?${c.referencia.replace(/[.]/g, '\\.')}"?`);
      const b = bloquesPlaca(texto).hijos.find((h) => h.cabeza === 'footprint' && ref.test(h.texto));
      if (!b) throw new EdicionImposible(`No hay una huella ${c.referencia} en esta revisión.`);
      const at = hijosDirectos(b.texto).find((h) => h.cabeza === 'at');
      if (!at) throw new EdicionImposible(`La huella ${c.referencia} no declara su posición.`);
      const m = /^\(at\s+(-?[\d.]+)\s+(-?[\d.]+)(\s+-?[\d.]+)?\)$/.exec(at.texto);
      if (!m) throw new EdicionImposible(`No se entiende la posición de ${c.referencia}.`);
      const nuevoAt = `(at ${fmt(Number(m[1]) + c.dxMm)} ${fmt(Number(m[2]) + c.dyMm)}${m[3] ?? ''})`;
      const nuevo = b.texto.slice(0, at.inicio) + nuevoAt + b.texto.slice(at.fin);
      return { texto: reemplazar(texto, b, nuevo), descripcion: `Huella ${c.referencia} movida ${fmt(c.dxMm)}, ${fmt(c.dyMm)} mm. Las pistas conectadas no la siguen: lo dice el DRC.` };
    }
  }
}

export function describirCambio(c: Cambio): string {
  switch (c.tipo) {
    case 'recortar_contorno': return `Ajustar el contorno al cobre con ${c.margenMm} mm de margen`;
    case 'mover_pista': return `Mover la pista ${c.uuid.slice(0, 8)}… ${c.dxMm}, ${c.dyMm} mm`;
    case 'ancho_pista': return `Cambiar el ancho de la pista ${c.uuid.slice(0, 8)}… a ${c.anchoMm} mm`;
    case 'mover_huella': return `Mover la huella ${c.referencia} ${c.dxMm}, ${c.dyMm} mm`;
  }
}

export { EdicionImposible };
