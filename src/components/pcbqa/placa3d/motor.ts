// Escena three.js de una placa. Dibuja solo cuando algo cambia: sin bucle continuo de repintado.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Clase, Componente, Escena3D } from '../../../../plataforma/src/kicad/escena3d';
import { COLOR, pintarCara } from './texturas';

export type Vista = 'iso' | 'arriba' | 'abajo';
export interface Motor {
  mascara(visible: boolean): void;
  componentes(visible: boolean): void;
  vista(v: Vista): void;
  destruir(): void;
}

const COLOR_CLASE: Record<Clase, string> = {
  resistencia: '#1c1c1c', condensador: '#b08850', tantalio: '#d9a520', inductor: '#3a3a3a',
  led: '#f4efd8', ic: '#1e1f22', plastico: '#161616', gris: '#4a4a4a', modulo: '#1d5a32', metal: '#c8ccd2',
};
const METALICAS = new Set<Clase>(['metal']);
const ENTRADA_MS = 1700;

const suave = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));
const tramo = (t: number, a: number, b: number) => suave((t - a) / (b - a));

function forma(e: Escena3D, signoY: 1 | -1): THREE.Shape {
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

/** Plano de una cara con UV en coordenadas de placa: la textura se pinta en el mismo marco que KiCad. */
function plano(e: Escena3D, lado: 'F' | 'B', altura: number): THREE.ShapeGeometry {
  const g = new THREE.ShapeGeometry(forma(e, lado === 'F' ? -1 : 1), 24);
  g.rotateX(lado === 'F' ? -Math.PI / 2 : Math.PI / 2);
  g.translate(0, altura, 0);
  const [x0, y0, x1, y1] = e.bbox;
  const pos = g.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - x0) / (x1 - x0);
    uv[i * 2 + 1] = 1 - (pos.getZ(i) - y0) / (y1 - y0);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** THREE.Color no lee oklch(): el navegador lo resuelve a sRGB pintando un píxel. */
function rgbDeCss(css: string): string {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r},${g},${b})`;
}

interface Instancia { malla: THREE.InstancedMesh; i: number; pos: THREE.Vector3; rot: THREE.Quaternion; esc: THREE.Vector3; retraso: number; comp: number }

export function montarMotor(contenedor: HTMLElement, e: Escena3D, onSeleccion: (c: Componente | null) => void): Motor {
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  contenedor.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const ambiente = new RoomEnvironment();
  scene.environment = pmrem.fromScene(ambiente, 0.04).texture;
  scene.environmentIntensity = 0.75;
  ambiente.dispose();
  const sol = new THREE.DirectionalLight('#ffffff', 0.9);
  sol.position.set(-120, 260, 160);
  scene.add(sol);

  const [x0, y0, x1, y1] = e.bbox;
  const radioSombra = Math.hypot(x1 - x0, y1 - y0) / 2 + 10;
  sol.castShadow = true;
  sol.shadow.mapSize.set(1024, 1024);
  sol.shadow.camera.left = sol.shadow.camera.bottom = -radioSombra;
  sol.shadow.camera.right = sol.shadow.camera.top = radioSombra;
  sol.shadow.camera.updateProjectionMatrix();
  sol.shadow.normalBias = 0.08;
  sol.shadow.intensity = 0.65;
  const t = e.grosor;
  const placa = new THREE.Group();
  placa.position.set(-(x0 + x1) / 2, -t / 2, -(y0 + y1) / 2);
  scene.add(placa);

  // Texturas por cara: la superior con más resolución, que es la que se mira.
  const maxTex = renderer.capabilities.maxTextureSize;
  const fino = matchMedia('(pointer: coarse)').matches ? 2048 : 4096;
  const pxPorMm = Math.min(fino, maxTex) / Math.max(x1 - x0, y1 - y0);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textura = (c: HTMLCanvasElement, color: boolean) => {
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tx.anisotropy = aniso;
    return tx;
  };

  const mascaras: THREE.Mesh[] = [];
  for (const lado of ['F', 'B'] as const) {
    const lienzos = pintarCara(e, lado, lado === 'F' ? pxPorMm : pxPorMm / 2);
    const props = textura(lienzos.propiedades, false);
    const cobre = new THREE.Mesh(plano(e, lado, lado === 'F' ? t + 0.005 : -0.005), new THREE.MeshStandardMaterial({
      map: textura(lienzos.cobre, true), roughnessMap: props, metalnessMap: props, roughness: 1, metalness: 1,
    }));
    const mascara = new THREE.Mesh(plano(e, lado, lado === 'F' ? t + 0.03 : -0.03), new THREE.MeshStandardMaterial({
      map: textura(lienzos.mascara, true), transparent: true, opacity: 0.94, roughness: 0.32, metalness: 0, depthWrite: false,
    }));
    cobre.receiveShadow = mascara.receiveShadow = true;
    placa.add(cobre, mascara);
    mascaras.push(mascara);
  }
  const cuerpo = new THREE.ExtrudeGeometry(forma(e, -1), { depth: t, bevelEnabled: false, curveSegments: 24 });
  cuerpo.rotateX(-Math.PI / 2);
  placa.add(new THREE.Mesh(cuerpo, new THREE.MeshStandardMaterial({ color: '#8c8656', roughness: 0.8 })));

  // Componentes: tres mallas instanciadas (cuerpos, metal, pines dorados), pocas llamadas de dibujo.
  type Pieza = { metal: boolean; pin: boolean; x: number; y: number; z: number; w: number; h: number; alto: number; a: number; color: string; comp: number };
  const piezas: Pieza[] = [];
  e.componentes.forEach((c, idx) => {
    const s = c.lado === 'F' ? 1 : -1;
    const base = c.lado === 'F' ? t : 0;
    const zc = base + s * (c.z0 + c.alto / 2);
    piezas.push({ metal: METALICAS.has(c.clase), pin: false, x: c.x, y: c.y, z: zc, w: c.w, h: c.h, alto: c.alto, a: c.a, color: COLOR_CLASE[c.clase], comp: idx });
    for (let k = 0; k + 3 < c.terminales.length; k += 4) {
      const [x, y, w, h] = c.terminales.slice(k, k + 4);
      piezas.push({ metal: true, pin: false, x, y, z: zc, w: w + 0.02, h: h + 0.02, alto: c.alto + 0.02, a: c.a, color: '#d6d8dc', comp: idx });
    }
    const arriba = c.alto + 6, abajo = 3;
    for (let k = 0; k + 1 < c.pines.length; k += 2) {
      // El pin atraviesa la placa: sobresale `abajo` por la cara opuesta y `arriba` por la del componente.
      piezas.push({ metal: true, pin: true, x: c.pines[k], y: c.pines[k + 1], z: (t + s * (arriba - abajo)) / 2, w: 0.64, h: 0.64, alto: arriba + abajo + t, a: c.a, color: COLOR.oro, comp: idx });
    }
  });
  const caja = new THREE.BoxGeometry(1, 1, 1);
  const mallas = {
    cuerpo: new THREE.InstancedMesh(caja, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 }), Math.max(1, piezas.filter((p) => !p.metal).length)),
    metal: new THREE.InstancedMesh(caja, new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 1 }), Math.max(1, piezas.filter((p) => p.metal && !p.pin).length)),
    pin: new THREE.InstancedMesh(caja, new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 1 }), Math.max(1, piezas.filter((p) => p.pin).length)),
  };
  const usados = { cuerpo: 0, metal: 0, pin: 0 };
  const instancias: Instancia[] = [];
  const color = new THREE.Color();
  const ancho = x1 - x0;
  for (const p of piezas) {
    const k = p.pin ? 'pin' : p.metal ? 'metal' : 'cuerpo';
    const malla = mallas[k];
    const i = usados[k]++;
    const inst: Instancia = {
      malla, i, comp: p.comp,
      pos: new THREE.Vector3(p.x, p.z, p.y),
      rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (p.a * Math.PI) / 180, 0)),
      esc: new THREE.Vector3(p.w, p.alto, p.h),
      retraso: ((p.x - x0) / ancho) * 0.45,
    };
    instancias.push(inst);
    malla.setColorAt(i, color.set(p.color));
  }
  for (const [k, m] of Object.entries(mallas)) {
    m.count = usados[k as keyof typeof usados];
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = m.receiveShadow = true;
    placa.add(m);
  }
  const matriz = new THREE.Matrix4();
  const tmp = new THREE.Vector3();
  const colocar = (caida: (inst: Instancia) => number) => {
    for (const inst of instancias) {
      tmp.copy(inst.pos);
      tmp.y += caida(inst) * (inst.pos.y >= t / 2 ? 1 : -1);
      inst.malla.setMatrixAt(inst.i, matriz.compose(tmp, inst.rot, inst.esc));
    }
    for (const m of Object.values(mallas)) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
  };
  colocar(() => 0);

  // Cámara y controles.
  const camera = new THREE.PerspectiveCamera(32, contenedor.clientWidth / Math.max(contenedor.clientHeight, 1) || 1, 1, 5000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = true;
  const radio = Math.hypot(x1 - x0, y1 - y0) / 2;
  controls.minDistance = radio * 0.15;
  controls.maxDistance = radio * 12;
  // Encuadre según el formato del visor: la placa llena el lado que primero toca el borde.
  const distancia = () => {
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    return Math.max((y1 - y0) / 2 / tanV, (x1 - x0) / 2 / (tanV * camera.aspect)) * 1.12;
  };
  const posVista = (v: Vista) => (v === 'arriba' ? new THREE.Vector3(0, 1, 0.001) : v === 'abajo' ? new THREE.Vector3(0, -1, 0.001) : new THREE.Vector3(-0.3, 0.8, 0.62))
    .normalize().multiplyScalar(distancia() * (v === 'iso' ? 1.4 : 1));

  let pendiente = 0;
  let listo = false;
  let destruido = false;
  let animacion: ((ahora: number) => boolean) | null = null;
  const cuadro = (ahora: number) => {
    pendiente = 0;
    let sigue = animacion ? animacion(ahora) : false;
    if (!sigue) animacion = null;
    if (controls.update()) sigue = true;
    renderer.render(scene, camera);
    if (sigue) pedir();
  };
  const pedir = () => { if (listo && !pendiente) pendiente = requestAnimationFrame(cuadro); };
  controls.addEventListener('change', pedir);

  const moverCamara = (destino: THREE.Vector3, ms: number) => {
    const desde = camera.position.clone();
    const objetivo0 = controls.target.clone();
    const inicio = performance.now();
    animacion = (ahora) => {
      const k = suave((ahora - inicio) / ms);
      camera.position.lerpVectors(desde, destino, k);
      controls.target.lerpVectors(objetivo0, new THREE.Vector3(), k);
      return k < 1;
    };
    pedir();
  };

  // Entrada: cobre desnudo → máscara → componentes que caen en su lugar, una sola vez.
  const mascaraMat = mascaras.map((m) => m.material as THREE.MeshStandardMaterial);
  const terminarEntrada = () => { mascaraMat.forEach((m) => (m.opacity = 0.94)); colocar(() => 0); };
  const desde = posVista('iso').multiplyScalar(reducido ? 1 : 1.5);
  camera.position.copy(desde);
  camera.lookAt(0, 0, 0);
  const entrada = (inicio: number) => (ahora: number) => {
    const k = (ahora - inicio) / ENTRADA_MS;
    camera.position.lerpVectors(desde, posVista('iso'), suave(k));
    mascaraMat.forEach((m) => (m.opacity = 0.94 * tramo(k, 0.18, 0.45)));
    colocar((inst) => 14 * (1 - tramo(k, 0.42 + inst.retraso, 0.42 + inst.retraso + 0.2)));
    if (k >= 1) terminarEntrada();
    return k < 1;
  };
  // Los shaders se compilan sin bloquear la página; la entrada arranca cuando ya puede correr fluida.
  renderer.compileAsync(scene, camera).catch(() => undefined).then(() => {
    if (destruido) return;
    listo = true;
    if (!reducido) animacion = entrada(performance.now());
    pedir();
  });
  const cortarEntrada = () => { if (animacion) { animacion = null; terminarEntrada(); pedir(); } };
  renderer.domElement.addEventListener('pointerdown', cortarEntrada);

  // Selección por clic (sin arrastre).
  const acento = rgbDeCss(getComputedStyle(contenedor).getPropertyValue('--accent').trim() || '#3b82f6');
  const ray = new THREE.Raycaster();
  let abajo: { x: number; y: number } | null = null;
  let elegido: number | null = null;
  const pintarSeleccion = (comp: number | null, c: string | null) => {
    if (comp === null) return;
    for (const inst of instancias) if (inst.comp === comp && inst.malla !== mallas.pin) {
      inst.malla.setColorAt(inst.i, color.set(c ?? (inst.malla === mallas.metal ? (e.componentes[comp].clase === 'metal' ? COLOR_CLASE.metal : '#d6d8dc') : COLOR_CLASE[e.componentes[comp].clase])));
      inst.malla.instanceColor!.needsUpdate = true;
    }
  };
  const alBajar = (ev: PointerEvent) => { abajo = { x: ev.clientX, y: ev.clientY }; };
  const alSoltar = (ev: PointerEvent) => {
    if (!abajo || Math.hypot(ev.clientX - abajo.x, ev.clientY - abajo.y) > 4) return;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects([mallas.cuerpo, mallas.metal], false).find((h) => h.object.visible && h.instanceId !== undefined);
    const inst = hit ? instancias.find((x) => x.malla === hit.object && x.i === hit.instanceId) : undefined;
    pintarSeleccion(elegido, null);
    elegido = inst ? inst.comp : null;
    pintarSeleccion(elegido, acento);
    onSeleccion(elegido === null ? null : e.componentes[elegido]);
    pedir();
  };
  renderer.domElement.addEventListener('pointerdown', alBajar);
  renderer.domElement.addEventListener('pointerup', alSoltar);

  const ajustar = () => {
    const { clientWidth: w, clientHeight: h } = contenedor;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pedir();
  };
  const ro = new ResizeObserver(ajustar);
  ro.observe(contenedor);
  ajustar();

  return {
    mascara(visible) { cortarEntrada(); mascaras.forEach((m) => (m.visible = visible)); pedir(); },
    componentes(visible) { cortarEntrada(); Object.values(mallas).forEach((m) => (m.visible = visible)); pedir(); },
    vista(v) { cortarEntrada(); moverCamara(posVista(v), reducido ? 0.001 : 650); },
    destruir() {
      destruido = true;
      cancelAnimationFrame(pendiente);
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
          for (const tx of [m.map, m.roughnessMap, m.metalnessMap]) tx?.dispose();
          m.dispose();
        }
      });
      scene.environment?.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
