// Pinta cada cara exterior de la placa en lienzos 2D, como hace pcb2blender con sus SVG por capa.
// La GPU recibe dos texturas opacas por cara: color y propiedades PBR empaquetadas.
import type { Cara, Escena3D, Lado, PadPlano, Trazo } from '../../../../plataforma/src/kicad/escena3d';
import { patronSuperficie, pintarDesgaste } from './acabados';

export const COLOR = {
  fr4: '#a89a5e',
  cobre: '#c27a45',
  oro: '#dcb24f',
  taladro: '#0d0f0c',
  mascara: '#165230',
  mascaraSobreCobre: '#23703f',
  serigrafia: '#f1f1ea',
};
// Mapa de propiedades: R = relieve, G = rugosidad, B = metalicidad.
const PROP: typeof COLOR = {
  fr4: 'rgb(0,220,0)', cobre: 'rgb(0,95,255)', oro: 'rgb(0,60,255)', taladro: 'rgb(0,255,0)',
  mascara: 'rgb(0,101,0)', mascaraSobreCobre: 'rgb(0,90,0)', serigrafia: 'rgb(0,210,0)',
};

export interface LienzosCara { color: HTMLCanvasElement; propiedades: HTMLCanvasElement }
type Pintura = string | CanvasPattern;

function lienzo(e: Escena3D, pxPorMm: number, c = document.createElement('canvas')) {
  const [x0, y0, x1, y1] = e.bbox;
  const w = x1 - x0, h = y1 - y0;
  c.width = Math.max(1, Math.ceil(w * pxPorMm));
  c.height = Math.max(1, Math.ceil(h * pxPorMm));
  const ctx = c.getContext('2d')!;
  const sx = c.width / w, sy = c.height / h;
  ctx.setTransform(sx, 0, 0, sy, -x0 * sx, -y0 * sy);
  return { c, ctx };
}

function poligono(ctx: CanvasRenderingContext2D, p: number[]) {
  ctx.moveTo(p[0], p[1]);
  for (let k = 2; k + 1 < p.length; k += 2) ctx.lineTo(p[k], p[k + 1]);
  ctx.closePath();
}

function pistas(ctx: CanvasRenderingContext2D, cara: Cara, color: Pintura) {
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

function pad(ctx: CanvasRenderingContext2D, p: PadPlano) {
  const { w, h } = p;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate((-p.a * Math.PI) / 180);
  ctx.beginPath();
  if (p.f === 'c') ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
  else if (p.f === 'o') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) / 2);
  else if (p.f === 'rr') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * Math.max(0, p.rr));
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
    if (t.w > 0) {
      ctx.lineWidth = t.w;
      ctx.stroke();
    }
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

function fondo(ctx: CanvasRenderingContext2D, e: Escena3D, color: Pintura) {
  const [x0, y0, x1, y1] = e.bbox;
  ctx.fillStyle = color;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
}

function metal(ctx: CanvasRenderingContext2D, e: Escena3D, cara: Cara, color: Pintura, expuesto = color) {
  ctx.fillStyle = color;
  // Zonas distintas se rellenan por separado para que los solapes no se anulen.
  for (const z of cara.zonas) {
    if (z.length < 6) continue;
    ctx.beginPath();
    poligono(ctx, z);
    ctx.fill('evenodd');
  }
  pistas(ctx, cara, color);
  ctx.beginPath();
  for (let k = 0; k + 3 < e.vias.length; k += 4) {
    const radio = e.vias[k + 2] / 2;
    ctx.moveTo(e.vias[k] + radio, e.vias[k + 1]);
    ctx.arc(e.vias[k], e.vias[k + 1], radio, 0, Math.PI * 2);
  }
  ctx.fill();
  for (const p of cara.pads) {
    ctx.fillStyle = p.abierto ? expuesto : color;
    pad(ctx, p);
  }
}

export function pintarCara(e: Escena3D, lado: Lado, pxPorMm: number, conMascara: boolean, realista: boolean): LienzosCara {
  const cara = e.caras[lado];
  const auxiliar = conMascara ? document.createElement('canvas') : undefined;
  const pintarMapa = (densidad: number, propiedades: boolean) => {
    const paleta = propiedades ? PROP : COLOR;
    const pintura = (ctx: CanvasRenderingContext2D, superficie: Parameters<typeof patronSuperficie>[1]) =>
      realista ? patronSuperficie(ctx, superficie, propiedades) : paleta[superficie];
    const base = lienzo(e, densidad);
    fondo(base.ctx, e, pintura(base.ctx, 'fr4'));
    metal(base.ctx, e, cara, pintura(base.ctx, 'cobre'), pintura(base.ctx, 'oro'));

    if (auxiliar) {
      const mascara = lienzo(e, densidad, auxiliar);
      const m = mascara.ctx;
      fondo(m, e, pintura(m, 'mascara'));
      metal(m, e, cara, pintura(m, 'mascaraSobreCobre'));
      if (realista) pintarDesgaste(m, e, lado, propiedades);
      const serigrafiaMate = realista && propiedades ? 'rgb(148,207,0)' : paleta.serigrafia;
      m.fillStyle = serigrafiaMate;
      m.strokeStyle = serigrafiaMate;
      serigrafia(m, cara.serigrafia);
      textos(m, cara, lado === 'B');
      m.globalCompositeOperation = 'destination-out';
      for (const p of cara.aperturas) pad(m, p);

      base.ctx.save();
      base.ctx.resetTransform();
      base.ctx.drawImage(auxiliar, 0, 0);
      base.ctx.restore();
    }

    base.ctx.fillStyle = realista && propiedades ? 'rgb(112,235,0)' : paleta.taladro;
    taladros(base.ctx, e);
    return base.c;
  };
  const color = pintarMapa(pxPorMm, false);
  const propiedades = pintarMapa(pxPorMm / 2, true);
  if (auxiliar) auxiliar.width = 0;

  return { color, propiedades };
}
