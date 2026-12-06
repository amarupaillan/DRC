// Pinta cada cara exterior de la placa en lienzos 2D, como hace pcb2blender con sus SVG por capa.
// La GPU recibe tres texturas por cara en vez de miles de mallas: la vista se mueve sin costo por pista.
import type { Cara, Escena3D, Lado, PadPlano, Trazo } from '../../../../plataforma/src/kicad/escena3d';

export const COLOR = {
  fr4: '#a89a5e',
  cobre: '#c27a45',
  oro: '#dcb24f',
  taladro: '#0d0f0c',
  mascara: '#165230',
  mascaraSobreCobre: '#23703f',
  serigrafia: '#f1f1ea',
};
// Mapa de propiedades: G = rugosidad, B = metalicidad (convención de three.js).
const PROP = { fr4: 'rgb(0,220,0)', cobre: 'rgb(0,95,255)', oro: 'rgb(0,60,255)', taladro: 'rgb(0,255,0)' };

export interface LienzosCara { cobre: HTMLCanvasElement; propiedades: HTMLCanvasElement; mascara: HTMLCanvasElement }

function lienzo(e: Escena3D, pxPorMm: number) {
  const [x0, y0, x1, y1] = e.bbox;
  const c = document.createElement('canvas');
  c.width = Math.ceil((x1 - x0) * pxPorMm);
  c.height = Math.ceil((y1 - y0) * pxPorMm);
  const ctx = c.getContext('2d')!;
  ctx.setTransform(pxPorMm, 0, 0, pxPorMm, -x0 * pxPorMm, -y0 * pxPorMm);
  return { c, ctx };
}

function poligono(ctx: CanvasRenderingContext2D, p: number[]) {
  ctx.moveTo(p[0], p[1]);
  for (let k = 2; k + 1 < p.length; k += 2) ctx.lineTo(p[k], p[k + 1]);
  ctx.closePath();
}

function pistas(ctx: CanvasRenderingContext2D, cara: Cara, color: string) {
  const porAncho = new Map<number, number[]>();
  for (let k = 0; k + 4 < cara.pistas.length; k += 5) {
    const w = cara.pistas[k + 4];
    const l = porAncho.get(w) ?? [];
    l.push(k);
    porAncho.set(w, l);
  }
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (const [w, idx] of porAncho) {
    ctx.lineWidth = w;
    ctx.beginPath();
    for (const k of idx) { ctx.moveTo(cara.pistas[k], cara.pistas[k + 1]); ctx.lineTo(cara.pistas[k + 2], cara.pistas[k + 3]); }
    ctx.stroke();
  }
}

function pad(ctx: CanvasRenderingContext2D, p: PadPlano, crecer = 0) {
  const w = p.w + crecer * 2, h = p.h + crecer * 2;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate((-p.a * Math.PI) / 180);
  ctx.beginPath();
  if (p.f === 'c') ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
  else if (p.f === 'o') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) / 2);
  else if (p.f === 'rr') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * p.rr);
  else ctx.rect(-w / 2, -h / 2, w, h);
  ctx.fill();
  ctx.restore();
}

function taladros(ctx: CanvasRenderingContext2D, e: Escena3D) {
  ctx.beginPath();
  for (let k = 0; k + 3 < e.vias.length; k += 4) { ctx.moveTo(e.vias[k] + e.vias[k + 3] / 2, e.vias[k + 1]); ctx.arc(e.vias[k], e.vias[k + 1], e.vias[k + 3] / 2, 0, Math.PI * 2); }
  ctx.fill();
  for (let k = 0; k + 4 < e.taladros.length; k += 5) {
    const [x, y, w, h, a] = e.taladros.slice(k, k + 5);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((-a * Math.PI) / 180);
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) / 2);
    ctx.fill();
    ctx.restore();
  }
}

function serigrafia(ctx: CanvasRenderingContext2D, trazos: Trazo[]) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const t of trazos) {
    ctx.beginPath();
    ctx.moveTo(t.p[0], t.p[1]);
    for (let k = 2; k + 1 < t.p.length; k += 2) ctx.lineTo(t.p[k], t.p[k + 1]);
    if (t.relleno) ctx.fill();
    ctx.lineWidth = t.w;
    ctx.stroke();
  }
}

function textos(ctx: CanvasRenderingContext2D, cara: Cara, espejo: boolean) {
  ctx.textBaseline = 'middle';
  for (const t of cara.textos) {
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate((-t.a * Math.PI) / 180);
    if (espejo) ctx.scale(-1, 1);
    ctx.font = `${t.w > t.h * 0.17 ? 600 : 500} ${t.h * 1.32}px "IBM Plex Sans Condensed", "Arial Narrow", sans-serif`;
    ctx.textAlign = t.alin === 'izq' ? 'left' : t.alin === 'der' ? 'right' : 'center';
    ctx.fillText(t.t, 0, 0);
    ctx.restore();
  }
}

export function pintarCara(e: Escena3D, lado: Lado, pxPorMm: number): LienzosCara {
  const cara = e.caras[lado];
  const cobre = lienzo(e, pxPorMm);
  const props = lienzo(e, pxPorMm / 2);
  const mascara = lienzo(e, pxPorMm);

  for (const [{ c, ctx }, base] of [[cobre, COLOR.fr4], [props, PROP.fr4]] as const) {
    ctx.save(); ctx.resetTransform(); ctx.fillStyle = base; ctx.fillRect(0, 0, c.width, c.height); ctx.restore();
  }
  // Cobre sin máscara: bronce; pads expuestos con acabado de oro.
  for (const [ctx, cu, oro] of [[cobre.ctx, COLOR.cobre, COLOR.oro], [props.ctx, PROP.cobre, PROP.oro]] as const) {
    ctx.fillStyle = cu;
    ctx.beginPath();
    for (const z of cara.zonas) poligono(ctx, z);
    ctx.fill();
    pistas(ctx, cara, cu);
    ctx.beginPath();
    for (let k = 0; k + 3 < e.vias.length; k += 4) { ctx.moveTo(e.vias[k] + e.vias[k + 2] / 2, e.vias[k + 1]); ctx.arc(e.vias[k], e.vias[k + 1], e.vias[k + 2] / 2, 0, Math.PI * 2); }
    ctx.fill();
    for (const p of cara.pads) { ctx.fillStyle = p.abierto ? oro : cu; pad(ctx, p); }
    ctx.fillStyle = ctx === cobre.ctx ? COLOR.taladro : PROP.taladro;
    taladros(ctx, e);
  }

  // Máscara con serigrafía encima; las aperturas y los taladros se recortan.
  const m = mascara.ctx;
  m.save(); m.resetTransform(); m.fillStyle = COLOR.mascara; m.fillRect(0, 0, mascara.c.width, mascara.c.height); m.restore();
  m.fillStyle = COLOR.mascaraSobreCobre;
  m.beginPath();
  for (const z of cara.zonas) poligono(m, z);
  m.fill();
  pistas(m, cara, COLOR.mascaraSobreCobre);
  m.fillStyle = COLOR.serigrafia;
  m.strokeStyle = COLOR.serigrafia;
  serigrafia(m, cara.serigrafia);
  textos(m, cara, lado === 'B');
  m.globalCompositeOperation = 'destination-out';
  m.fillStyle = '#000';
  for (const p of cara.pads) if (p.abierto) pad(m, p, 0.05);
  taladros(m, e);
  m.globalCompositeOperation = 'source-over';

  return { cobre: cobre.c, propiedades: props.c, mascara: mascara.c };
}
