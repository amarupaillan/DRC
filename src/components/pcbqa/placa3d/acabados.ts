import type { Escena3D, Lado } from '../../../../plataforma/src/kicad/escena3d';

type Superficie = 'fr4' | 'cobre' | 'oro' | 'mascara' | 'mascaraSobreCobre' | 'acero';

const MATERIALES = {
  fr4: { color: [151, 128, 78], relieve: 112, rugosidad: 205, metal: 0, grano: 10, pulido: 0 },
  cobre: { color: [194, 116, 69], relieve: 132, rugosidad: 76, metal: 255, grano: 4, pulido: 15 },
  oro: { color: [221, 180, 87], relieve: 148, rugosidad: 57, metal: 255, grano: 3, pulido: 16 },
  mascara: { color: [12, 67, 35], relieve: 127, rugosidad: 83, metal: 0, grano: 5, pulido: 0 },
  mascaraSobreCobre: { color: [19, 89, 49], relieve: 145, rugosidad: 74, metal: 0, grano: 5, pulido: 0 },
  acero: { color: [182, 187, 189], relieve: 132, rugosidad: 70, metal: 255, grano: 3, pulido: 40 },
} satisfies Record<Superficie, { color: [number, number, number]; relieve: number; rugosidad: number; metal: number; grano: number; pulido: number }>;

function generador(semilla: number) {
  let estado = semilla >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 4294967296;
  };
}

export function muestraSuperficie(superficie: Superficie, propiedades: boolean): HTMLCanvasElement {
  const m = MATERIALES[superficie];
  const muestra = document.createElement('canvas');
  const n = 128;
  muestra.width = muestra.height = n;
  const textura = muestra.getContext('2d')!;
  const pixeles = textura.createImageData(n, n);
  const azar = generador(21947);
  const vetas = Array.from({ length: n }, () => azar() - 0.5);
  const ondas = vetas.map((_, i) => Math.sin(i * 2 * Math.PI / 16));
  const fibra = m.grano * (superficie === 'fr4' ? 0.42 : 0.11);

  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    const grano = (azar() - 0.5) * m.grano;
    const tejido = (ondas[x] * ondas[y] + ondas[(x + 2 * y) % n]) * fibra;
    const pulido = vetas[y] * m.pulido;
    const valor = grano + tejido + pulido;
    if (propiedades) {
      pixeles.data[i] = m.relieve + valor * 0.85;
      pixeles.data[i + 1] = m.rugosidad - valor * 1.7;
      pixeles.data[i + 2] = m.metal;
    } else {
      pixeles.data[i] = m.color[0] + valor;
      pixeles.data[i + 1] = m.color[1] + valor * 1.2;
      pixeles.data[i + 2] = m.color[2] + valor;
    }
    pixeles.data[i + 3] = 255;
  }
  textura.putImageData(pixeles, 0, 0);
  return muestra;
}

/** Tejido de fibra y marcas del pulido en una muestra repetible de 8 mm. */
export function patronSuperficie(ctx: CanvasRenderingContext2D, superficie: Exclude<Superficie, 'acero'>, propiedades: boolean): CanvasPattern {
  const muestra = muestraSuperficie(superficie, propiedades);
  const patron = ctx.createPattern(muestra, 'repeat')!;
  patron.setTransform(new DOMMatrix().scale(8 / muestra.width));
  return patron;
}

/** Desgaste decorativo en la máscara: marcas de manejo y roce alrededor de los tornillos. */
export function pintarDesgaste(ctx: CanvasRenderingContext2D, e: Escena3D, lado: Lado, propiedades: boolean) {
  const [x0, y0, x1, y1] = e.bbox;
  const w = x1 - x0, h = y1 - y0;
  const azar = generador(lado === 'F' ? 51761 : 82919);
  const zonas = Math.min(22, Math.max(1, Math.round(w * h / 265)));
  ctx.save();
  ctx.lineCap = 'round';

  for (let i = 0; i < zonas; i++) {
    const x = x0 + w * (0.06 + azar() * 0.88);
    const y = y0 + h * (0.06 + azar() * 0.88);
    const direccion = (azar() - 0.5) * Math.PI;
    const marcas = 2 + Math.floor(azar() * 4);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(direccion);
    for (let j = 0; j < marcas; j++) {
      const largo = (0.6 + azar() * 5.8) * Math.min(1, w / 25, h / 25);
      const inicio = (azar() - 0.5) * 3;
      const quiebre = (azar() - 0.5) * 0.65;
      const yy = (azar() - 0.5) * 1.1;
      const ancho = 0.038 + azar() * 0.09;
      const surco = ctx.createLinearGradient(inicio, 0, inicio + largo, 0);
      surco.addColorStop(0, propiedades ? 'rgba(82,150,0,0)' : 'rgba(192,228,178,0)');
      surco.addColorStop(0.22, propiedades ? 'rgba(82,150,0,0.65)' : 'rgba(192,228,178,0.27)');
      surco.addColorStop(0.8, propiedades ? 'rgba(99,134,0,0.50)' : 'rgba(169,216,161,0.18)');
      surco.addColorStop(1, propiedades ? 'rgba(99,134,0,0)' : 'rgba(169,216,161,0)');
      ctx.strokeStyle = surco;
      ctx.lineWidth = ancho;
      ctx.beginPath();
      ctx.moveTo(inicio, yy);
      ctx.quadraticCurveTo(inicio + largo * 0.58, yy + quiebre, inicio + largo, yy + quiebre * 0.45);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (let i = 0; i + 2 < e.agujeros.length; i += 3) {
    const [x, y, d] = e.agujeros.slice(i, i + 3);
    const radio = d / 2 + 0.55;
    const angulo = azar() * 2 * Math.PI;
    for (let j = 0; j < 3; j++) {
      ctx.strokeStyle = propiedades ? 'rgba(103,142,0,0.37)' : 'rgba(189,214,160,0.21)';
      ctx.lineWidth = 0.055;
      ctx.beginPath();
      ctx.arc(x, y, radio + j * 0.17, angulo + j * 0.24, angulo + 2.9 - j * 0.23);
      ctx.stroke();
    }
  }
  ctx.restore();
}
