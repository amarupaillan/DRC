import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Componente } from '../../../../plataforma/src/kicad/escena3d';

const MAX_BYTES = 25 * 1024 * 1024;
const MM_POR_METRO = 1000;
const TOLERANCIA_MM = 0.1;

function recursos(raiz: THREE.Object3D) {
  const geometrias = new Set<THREE.BufferGeometry>();
  const materiales = new Set<THREE.Material>();
  const texturas = new Set<THREE.Texture>();
  raiz.traverse((n) => {
    if (!(n instanceof THREE.Mesh)) return;
    geometrias.add(n.geometry);
    for (const m of [n.material].flat() as THREE.Material[]) {
      materiales.add(m);
      for (const valor of Object.values(m)) if (valor instanceof THREE.Texture) texturas.add(valor);
    }
  });
  return { geometrias, materiales, texturas };
}

export async function cargarModelosKiCad(archivo: File, componentes: Componente[], grosor: number) {
  if (archivo.size > MAX_BYTES) throw new Error('El GLB supera 25 MiB. Exporta una versión más ligera desde KiCad.');
  const binario = await archivo.arrayBuffer();
  if (binario.byteLength < 20 || new DataView(binario).getUint32(0, true) !== 0x46546c67) {
    throw new Error('El archivo debe ser un GLB binario exportado por KiCad.');
  }

  const conexiones = new THREE.LoadingManager().setURLModifier((url) => {
    if (/^(blob|data):/i.test(url)) return url;
    throw new Error('El GLB debe contener todos sus recursos en el archivo.');
  });
  const gltf = await new GLTFLoader(conexiones).parseAsync(binario, '');
  const originales = recursos(gltf.scene);
  const liberar = (usados?: typeof originales) => {
    for (const recurso of originales.geometrias) if (!usados?.geometrias.has(recurso)) recurso.dispose();
    for (const recurso of originales.materiales) if (!usados?.materiales.has(recurso)) recurso.dispose();
    for (const recurso of originales.texturas) if (!usados?.texturas.has(recurso)) {
      recurso.dispose();
      if (typeof ImageBitmap !== 'undefined' && recurso.image instanceof ImageBitmap) recurso.image.close();
    }
  };
  const version = gltf.asset.extras?.generator;
  if (typeof version !== 'string' || !/^KiCad\s/i.test(version)) {
    liberar();
    throw new Error('El GLB no declara una exportación KiCad.');
  }

  const porRef = new Map<string, Componente | null>();
  for (const c of componentes) if (c.ref) porRef.set(c.ref, porRef.has(c.ref) ? null : c);
  const candidatos = new Map<Componente, THREE.Object3D | null>();
  const posicion = new THREE.Vector3();
  const giro = new THREE.Quaternion();
  const esperado = new THREE.Quaternion();
  const ejeY = new THREE.Vector3(0, 1, 0);
  const vuelta = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((n) => {
    const indice = gltf.parser.associations.get(n)?.nodes;
    const nombre: unknown = indice === undefined ? undefined : gltf.parser.json.nodes[indice]?.name;
    const c = typeof nombre === 'string' ? porRef.get(nombre) : undefined;
    if (!c) return;
    n.getWorldPosition(posicion).multiplyScalar(MM_POR_METRO);
    if (Math.hypot(posicion.x - c.origen[0], posicion.z - c.origen[1]) > TOLERANCIA_MM) return;
    if (Math.abs(posicion.y - (c.lado === 'F' ? grosor : 0)) > 0.2) return;
    esperado.setFromAxisAngle(ejeY, THREE.MathUtils.degToRad(c.a));
    if (c.lado === 'B') esperado.multiply(vuelta);
    if (n.getWorldQuaternion(giro).angleTo(esperado) > THREE.MathUtils.degToRad(1)) return;
    if (!n.getObjectByProperty('isMesh', true)) return;
    candidatos.set(c, candidatos.has(c) ? null : n);
  });

  const grupo = new THREE.Group();
  const porId = new Map<string, THREE.Object3D>();
  const estimados = new Set<string>();
  const porMalla = new Map<THREE.Object3D, Componente>();
  for (const [comp, nodo] of candidatos) {
    if (!nodo) continue;
    grupo.attach(nodo);
    porId.set(comp.id, nodo);
    if (nodo.userData.fuenteModelo === 'Innerscene') estimados.add(comp.id);
    nodo.traverse((n) => { if (n instanceof THREE.Mesh) porMalla.set(n, comp); });
  }
  if (!porId.size) {
    liberar();
    throw new Error('Ningún modelo coincide con las huellas. Exporta esta revisión desde KiCad con origen 0,0.');
  }

  // La placa del visor está en mm. KiCad exporta glTF en metros, con Y hacia arriba.
  grupo.scale.setScalar(MM_POR_METRO);
  const usados = recursos(grupo);
  liberar(usados);
  return {
    grupo, porId, porMalla, estimados, fuente: `${version} · ${archivo.name}`,
    destruir() {
      grupo.removeFromParent();
      for (const g of usados.geometrias) g.dispose();
      for (const m of usados.materiales) m.dispose();
      for (const t of usados.texturas) {
        t.dispose();
        if (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) t.image.close();
      }
    },
  };
}

export type ModelosKiCad = Awaited<ReturnType<typeof cargarModelosKiCad>>;
