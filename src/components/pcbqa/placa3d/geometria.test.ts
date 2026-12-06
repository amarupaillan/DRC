import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { formaPlaca } from './geometria';

// Contorno guardado de la hija CM4 con muesca de 10 × 10 mm.
const escena = { contornos: [[79, 70, 239, 70, 239, 160, 104, 160, 104, 150, 94, 150, 94, 160, 79, 160]], agujeros: [90, 152, 2.7] };

describe('contorno KiCad en la malla dibujada por el frontend', () => {
  it.each(['cara', 'sustrato'] as const)('la %s deja la muesca y el taladro vacíos, desde ambas caras', (tipo) => {
    const forma = formaPlaca(escena, -1);
    const geo = tipo === 'cara' ? new THREE.ShapeGeometry(forma, 24) : new THREE.ExtrudeGeometry(forma, { depth: 1.6, bevelEnabled: false, curveSegments: 24 });
    geo.rotateX(-Math.PI / 2);
    const malla = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    malla.updateMatrixWorld(true);
    for (const lado of [1, -1]) {
      const hits = (x: number, z: number) => new THREE.Raycaster(new THREE.Vector3(x, 20 * lado, z), new THREE.Vector3(0, -lado, 0)).intersectObject(malla).length;
      expect(hits(99, 155)).toBe(0); // dentro de la muesca
      expect(hits(90, 152)).toBe(0); // dentro del taladro
      expect(hits(99, 145)).toBeGreaterThan(0); // material junto a la muesca
    }
    geo.dispose(); malla.material.dispose();
  });
  it('triangula un calado interior sin taparlo con la cara', () => {
    const forma = formaPlaca({ contornos: [[0, 0, 20, 0, 20, 20, 0, 20], [5, 5, 10, 5, 10, 10, 5, 10]], agujeros: [] }, 1);
    const geo = new THREE.ShapeGeometry(forma), material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const malla = new THREE.Mesh(geo, material); malla.updateMatrixWorld();
    const ray = new THREE.Raycaster(new THREE.Vector3(7, 7, 10), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(malla)).toHaveLength(0);
    geo.dispose(); material.dispose();
  });
});
