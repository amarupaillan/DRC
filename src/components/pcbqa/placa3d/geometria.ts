import * as THREE from 'three';
import type { Escena3D } from '../../../../plataforma/src/kicad/escena3d';

/** Las caras y el volumen usan el polígono KiCad completo, incluidas concavidades y calados. */
export function formaPlaca(e: Pick<Escena3D, 'contornos' | 'agujeros'>, signoY: 1 | -1): THREE.Shape {
  const pts = (p: number[]) => {
    const out: THREE.Vector2[] = [];
    for (let k = 0; k + 1 < p.length; k += 2) out.push(new THREE.Vector2(p[k], signoY * p[k + 1]));
    return out;
  };
  const [exterior, ...recortes] = e.contornos;
  const s = new THREE.Shape(pts(exterior));
  for (const r of recortes) s.holes.push(new THREE.Path(pts(r)));
  for (let k = 0; k + 2 < e.agujeros.length; k += 3) {
    const h = new THREE.Path();
    h.absarc(e.agujeros[k], signoY * e.agujeros[k + 1], e.agujeros[k + 2] / 2, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  return s;
}
