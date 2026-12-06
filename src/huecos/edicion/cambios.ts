/**
 * Hueco 4 · Manos. Cambios concretos sobre una COPIA de la placa. Cada uno toca solo los bloques
 * que nombra y deja el resto del archivo byte a byte igual. Ninguno decide si el resultado sirve:
 * eso lo dice el DRC sobre la revisión nueva, y una persona aprueba antes de aplicarlo.
 */
import { z } from 'zod';
import { atomo, escribir, esLista, hijo, hijos, leer, mover, texto as leerAtomo } from '../../../plataforma/src/diseno/sexpr';
import { construirInventario, type ComponenteInventario } from '../../../plataforma/src/kicad/inventario';
import { bloquesPlaca, type Bloque } from '@/server/runs/sexpr-texto';
import { EdicionImposible, MARGEN_MAX_MM, MARGEN_MIN_MM, recortarContorno } from './recortar';
import { podarRedes } from './podar';
import { quitarBloques } from './placa';

const desplazamiento = z.number().min(-50).max(50);
const UUID = z.string().regex(/^[0-9a-fA-F-]{8,40}$/, 'uuid inválido');

export const Cambio = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('recortar_contorno'), margenMm: z.number().min(MARGEN_MIN_MM).max(MARGEN_MAX_MM) }),
  z.object({ tipo: z.literal('mover_pista'), uuid: UUID, dxMm: desplazamiento, dyMm: desplazamiento }),
  z.object({ tipo: z.literal('ancho_pista'), uuid: UUID, anchoMm: z.number().min(0.05).max(5) }),
  z.object({ tipo: z.literal('mover_huella'), referencia: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,31}$/, 'referencia inválida'), dxMm: desplazamiento, dyMm: desplazamiento }),
  z.object({ tipo: z.literal('quitar_huella'), referencia: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,31}$/, 'referencia inválida') }),
]);
export type Cambio = z.infer<typeof Cambio>;

export const CambioHuella = z.object({
  tipo: z.literal('editar_huella'),
  componenteId: z.string().min(1).max(512),
  operacion: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('mover'), dxMm: desplazamiento, dyMm: desplazamiento }),
    z.object({ tipo: z.literal('girar'), grados: z.number().min(-359).max(359) }),
    z.object({ tipo: z.literal('valor'), valor: z.string().trim().min(1).max(120).regex(/^[^\p{Cc}]+$/u) }),
    z.object({ tipo: z.literal('quitar') }),
    // Decisión humana explícita, en su propia revisión: el agente no la propone ni la encadena.
    z.object({ tipo: z.literal('desbloquear') }),
  ]),
});
export type CambioHuella = z.infer<typeof CambioHuella>;
export const CambioEdicion = z.discriminatedUnion('tipo', [...Cambio.options, CambioHuella]);
export type CambioEdicion = z.infer<typeof CambioEdicion>;

export interface ResultadoCambio { texto: string; descripcion: string }

type EstadoHuella = Pick<ComponenteInventario, 'x' | 'y' | 'giro' | 'valor'>;
export interface VistaPreviaHuella {
  referencia: string | null;
  antes: EstadoHuella;
  /** null cuando la operación quita la pieza. */
  despues: EstadoHuella | null;
  /** Cobre que se quitó con la pieza porque quedaba suelto. */
  poda?: Poda;
  redes: string[];
  paridadPendiente: boolean;
}

export interface Poda { tramos: number; vias: number; zonas: number; redesSinCobre: string[] }

/**
 * Quita la huella del bloque dado y poda, solo en sus redes, el cobre que queda suelto.
 * Lo demás del archivo queda igual. Si quedan pads sin unir, lo dice el DRC.
 */
export function quitarHuellaBloque(placa: string, bloque: Bloque, redes: string[], referencia: string): ResultadoCambio & { poda: Poda } {
  if (/^\((?:footprint|module)\b[^]*?\(locked(?:\s+yes)?\)/.test(bloque.texto.slice(0, 400)) || /^\((?:footprint|module)\s+"[^"]*"\s+locked\b/.test(bloque.texto)) {
    throw new EdicionImposible(`La huella ${referencia} está bloqueada en KiCad.`);
  }
  const sinPieza = quitarBloques(placa, [bloque]);
  const r = podarRedes(sinPieza, new Set(redes));
  const poda = { tramos: r.tramos, vias: r.vias, zonas: r.zonas, redesSinCobre: r.redesSinCobre };
  const cobre = [r.tramos && `${r.tramos} ${r.tramos === 1 ? 'tramo' : 'tramos'}`, r.vias && `${r.vias} ${r.vias === 1 ? 'vía' : 'vías'}`, r.zonas && `${r.zonas} ${r.zonas === 1 ? 'zona' : 'zonas'}`].filter(Boolean).join(', ');
  return {
    texto: r.texto, poda,
    descripcion: `Pieza ${referencia} quitada${cobre ? `, con ${cobre} que quedaban sueltos` : ''}.${redes.length ? ` Redes que tocaba: ${redes.slice(0, 6).join(', ')}${redes.length > 6 ? '…' : ''}.` : ''} El DRC dice si quedó algo sin unir. La función eléctrica no se mide aquí.`,
  };
}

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

function estadoHuella({ x, y, giro, valor }: ComponenteInventario): EstadoHuella {
  return { x, y, giro, valor };
}

/** La posición ordinal identifica el bloque exacto que produjo el ID canónico. */
export function aplicarCambioHuella(placa: string, cambio: CambioHuella): ResultadoCambio & { vistaPrevia: VistaPreviaHuella } {
  const { componentes } = construirInventario(placa);
  const indice = componentes.findIndex(({ id }) => id === cambio.componenteId);
  const base = componentes[indice];
  if (!base) throw new EdicionImposible('La huella no existe en esta revisión.');
  const bloques = bloquesPlaca(placa).hijos.filter((h) => h.cabeza === 'footprint' || h.cabeza === 'module');
  const bloque = bloques[indice];
  const huella = bloque && leer(bloque.texto)[0];
  if (bloques.length !== componentes.length || !bloque || !esLista(huella)) {
    throw new EdicionImposible('No se pudo identificar la huella en el archivo de la placa.');
  }

  const operacion = cambio.operacion;
  const referencia = base.referencia ?? base.huella;
  const redesBase = [...new Set(base.pads.flatMap(({ red }) => red === null ? [] : [red]))].sort();
  if (operacion.tipo === 'desbloquear') {
    const sinCandado = huella.filter((n) => !(esLista(n) && n[0] && !esLista(n[0]) && n[0].a === 'locked') && !(!esLista(n) && n.a === 'locked'));
    if (sinCandado.length === huella.length) throw new EdicionImposible(`La huella ${referencia} no está bloqueada.`);
    const texto = reemplazar(placa, bloque, escribir(sinCandado));
    const resultante = construirInventario(texto).componentes[indice];
    if (!resultante || resultante.id !== base.id) throw new EdicionImposible('El cambio no conserva la identidad de la huella.');
    return {
      texto,
      descripcion: `${referencia}. Bloqueo quitado por decisión de la persona. La pieza no se movió; ahora se puede mover o quitar en otra revisión.`,
      vistaPrevia: { referencia: base.referencia, antes: estadoHuella(base), despues: estadoHuella(resultante), redes: redesBase, paridadPendiente: false },
    };
  }
  if (operacion.tipo === 'quitar') {
    const q = quitarHuellaBloque(placa, bloque, redesBase, referencia);
    return { ...q, vistaPrevia: { referencia: base.referencia, antes: estadoHuella(base), despues: null, redes: redesBase, paridadPendiente: true, poda: q.poda } };
  }
  let accion: string;
  if (operacion.tipo === 'valor') {
    const campo = hijos(huella, 'property').find((p) => leerAtomo(p, 1).toLowerCase() === 'value')
      ?? hijos(huella, 'fp_text').find((p) => leerAtomo(p, 1) === 'value');
    if (!campo) throw new EdicionImposible('La huella no declara un campo de valor editable.');
    campo[2] = atomo(operacion.valor, true);
    accion = 'Valor actualizado en la placa. Falta contrastarlo con el esquema.';
  } else {
    if (!hijo(huella, 'at')) throw new EdicionImposible('La huella no declara posición.');
    if (hijo(huella, 'locked') || huella.some((n) => !esLista(n) && n.a === 'locked')) {
      throw new EdicionImposible('La huella está bloqueada en KiCad.');
    }
    mover(huella, {
      centro: { x: base.x, y: base.y },
      dx: operacion.tipo === 'mover' ? operacion.dxMm : 0,
      dy: operacion.tipo === 'mover' ? operacion.dyMm : 0,
      giro: operacion.tipo === 'girar' ? operacion.grados : 0,
    });
    accion = operacion.tipo === 'mover' ? 'Posición actualizada.' : 'Ángulo actualizado.';
    if (base.pads.some((p) => p.red)) accion += ' Las pistas conservan su posición. Revisa la conectividad en el DRC.';
  }

  const texto = reemplazar(placa, bloque, escribir(huella));
  const resultante = construirInventario(texto).componentes[indice];
  if (!resultante || resultante.id !== base.id) throw new EdicionImposible('El cambio no conserva la identidad de la huella.');
  const antes = estadoHuella(base);
  const despues = estadoHuella(resultante);
  if (antes.x === despues.x && antes.y === despues.y && (antes.giro - despues.giro) % 360 === 0 && antes.valor === despues.valor) {
    throw new EdicionImposible('La operación no cambia la huella.');
  }
  const redes = [...new Set(base.pads.flatMap(({ red }) => red === null ? [] : [red]))].sort();
  return {
    texto,
    descripcion: `${referencia}. ${accion}`,
    vistaPrevia: { referencia: base.referencia, antes, despues, redes, paridadPendiente: operacion.tipo === 'valor' },
  };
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
    case 'quitar_huella': {
      const { componentes } = construirInventario(texto);
      const i = componentes.findIndex((p) => p.referencia === c.referencia);
      const bloques = bloquesPlaca(texto).hijos.filter((h) => h.cabeza === 'footprint' || h.cabeza === 'module');
      if (i < 0 || bloques.length !== componentes.length) throw new EdicionImposible(`No hay una pieza ${c.referencia} en esta revisión.`);
      const redes = [...new Set(componentes[i].pads.flatMap((p) => (p.red ? [p.red] : [])))];
      const r = quitarHuellaBloque(texto, bloques[i], redes, c.referencia);
      return { texto: r.texto, descripcion: r.descripcion };
    }
  }
}

export function describirCambio(c: Cambio): string {
  switch (c.tipo) {
    case 'recortar_contorno': return `Ajustar el contorno al cobre con ${c.margenMm} mm de margen`;
    case 'mover_pista': return `Mover la pista ${c.uuid.slice(0, 8)}… ${c.dxMm}, ${c.dyMm} mm`;
    case 'ancho_pista': return `Cambiar el ancho de la pista ${c.uuid.slice(0, 8)}… a ${c.anchoMm} mm`;
    case 'mover_huella': return `Mover la huella ${c.referencia} ${c.dxMm}, ${c.dyMm} mm`;
    case 'quitar_huella': return `Quitar la pieza ${c.referencia} y el cobre que quede suelto`;
  }
}

export { EdicionImposible };
