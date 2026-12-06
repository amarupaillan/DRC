import type { Componente, Escena3D } from '../../../../plataforma/src/kicad/escena3d';

export type TipoPieza = 'conectores' | 'chips' | 'pasivos' | 'otros';

export function fueraDelContorno({ origen: [x, y] }: Componente, [x0, y0, x1, y1]: Escena3D['bbox']) {
  return x < x0 || y < y0 || x > x1 || y > y1;
}

export function tipoPieza(pieza: Componente): TipoPieza {
  if (/^J\d/.test(pieza.ref)) return 'conectores';
  if (pieza.clase === 'ic' || /^U\d/.test(pieza.ref)) return 'chips';
  if (/^(C|R|L)\d/.test(pieza.ref)) return 'pasivos';
  return 'otros';
}

/** Desplazamiento máximo en mm en el marco Three.js (Y hacia arriba). */
export function prepararDespiece({ bbox: [x0, z0, x1, z1], componentes }: Escena3D) {
  const centroX = (x0 + x1) / 2;
  const centroZ = (z0 + z1) / 2;
  const offsets = new Map<string, [x: number, y: number, z: number]>();
  for (const lado of ['F', 'B'] as const) {
    const piezas = componentes.filter((pieza) => pieza.lado === lado)
      .sort((a, b) => a.alto - b.alto || a.id.localeCompare(b.id));
    const escalones = Math.max(1, piezas.length - 1);
    piezas.forEach((pieza, i) => {
      const altura = (4 + pieza.alto + 6 * i / escalones) * (lado === 'F' ? 1 : -1);
      offsets.set(pieza.id, [(pieza.x - centroX) * 0.2, altura, (pieza.y - centroZ) * 0.2]);
    });
  }
  return offsets;
}
