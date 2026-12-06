/**
 * Hueco 4 · Manos. Un cambio concreto sobre una COPIA de la placa: ajustar el contorno (Edge.Cuts)
 * a lo que ocupa el cobre, más un margen. Reemplaza solo los gráficos de Edge.Cuts de primer nivel;
 * el resto del archivo queda byte a byte igual, incluidas las reglas del bloque (setup …).
 * No decide si el resultado sirve: eso lo dice el DRC sobre la revisión nueva.
 */
import { randomUUID } from 'node:crypto';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { parseBoard } from '../../../prototipo-vite/src/lib/kicad';

export const MARGEN_MIN_MM = 0.25;
export const MARGEN_MAX_MM = 20;
const GRAFICOS = new Set(['gr_line', 'gr_rect', 'gr_arc', 'gr_circle', 'gr_poly', 'gr_curve']);
const enEdgeCuts = (t: string) => /\(layer\s+"?Edge\.Cuts"?\s*\)/.test(t);

export class EdicionImposible extends Error {}

export interface ResultadoRecorte {
  texto: string;
  contorno: { x0: number; y0: number; x1: number; y1: number };
  graficosQuitados: number;
  descripcion: string;
}

export function recortarContorno(original: string, margenMm: number): ResultadoRecorte {
  if (!(margenMm >= MARGEN_MIN_MM && margenMm <= MARGEN_MAX_MM)) throw new EdicionImposible(`El margen debe estar entre ${MARGEN_MIN_MM} y ${MARGEN_MAX_MM} mm.`);
  const board = parseBoard(original, 'board.kicad_pcb');
  const { raiz, hijos } = bloquesPlaca(original);
  if (hijos.some((b) => b.cabeza === 'footprint' && /\(fp_\w+[^]*?\(layer\s+"?Edge\.Cuts"?\)/.test(b.texto))) {
    throw new EdicionImposible('Una huella dibuja parte del contorno (Edge.Cuts dentro de un footprint). Recortarlo sin tocar la huella no es seguro.');
  }
  const xs: number[] = [], ys: number[] = [];
  const caja = (x: number, y: number, r: number) => { xs.push(x - r, x + r); ys.push(y - r, y + r); };
  for (const t of board.tracks) { caja(t.a.x, t.a.y, t.width / 2); caja(t.b.x, t.b.y, t.width / 2); }
  for (const v of board.vias) caja(v.at.x, v.at.y, v.size / 2);
  for (const p of board.pads) { if (p.shape.pts.length > 1) for (const q of p.shape.pts) caja(q.x, q.y, 0); else caja(p.at.x, p.at.y, Math.max(p.w, p.h) / 2); }
  for (const z of board.zones) for (const q of z.pts) caja(q.x, q.y, 0);
  if (!xs.length) throw new EdicionImposible('La placa no tiene cobre: no hay a qué ajustar el contorno.');

  const paso = 0.05; // grilla de 0,05 mm, hacia afuera
  const abajo = (v: number) => Math.floor(v / paso) * paso, arriba = (v: number) => Math.ceil(v / paso) * paso;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const contorno = { x0: r(abajo(Math.min(...xs) - margenMm)), y0: r(abajo(Math.min(...ys) - margenMm)), x1: r(arriba(Math.max(...xs) + margenMm)), y1: r(arriba(Math.max(...ys) + margenMm)) };

  const quitar = hijos.filter((b) => GRAFICOS.has(b.cabeza) && enEdgeCuts(b.texto));
  const ancho = /\(stroke\s+\(width\s+([\d.]+)\)/.exec(quitar[0]?.texto ?? '')?.[1] ?? '0.05';
  const nuevo = `(gr_rect (start ${contorno.x0} ${contorno.y0}) (end ${contorno.x1} ${contorno.y1}) (stroke (width ${ancho}) (type default)) (fill none) (layer "Edge.Cuts") (uuid "${randomUUID()}"))`;

  // Se reemplaza de atrás hacia adelante para no mover los índices pendientes.
  let texto = original;
  const orden = [...quitar].sort((a, b) => b.inicio - a.inicio);
  for (const b of orden) {
    let fin = b.fin;
    while (texto[fin] === ' ' || texto[fin] === '\t') fin++;
    if (texto[fin] === '\n') fin++;
    let ini = b.inicio;
    while (ini > 0 && (texto[ini - 1] === ' ' || texto[ini - 1] === '\t')) ini--;
    texto = texto.slice(0, ini) + texto.slice(fin);
  }
  const cierre = texto.lastIndexOf(')', raiz.fin - (original.length - texto.length) + 1);
  texto = `${texto.slice(0, cierre).replace(/\s*$/, '')}\n  ${nuevo}\n${texto.slice(cierre)}`;

  const w = r(contorno.x1 - contorno.x0), h = r(contorno.y1 - contorno.y0);
  return {
    texto, contorno, graficosQuitados: quitar.length,
    descripcion: `Contorno ajustado al cobre con ${margenMm} mm de margen: ${w} × ${h} mm (se reemplazaron ${quitar.length} gráficos de Edge.Cuts).`,
  };
}
