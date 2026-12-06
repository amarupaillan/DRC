// Escena three.js de una placa. Dibuja solo cuando algo cambia: sin bucle continuo de repintado.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Clase, Componente, Escena3D } from '../../../../plataforma/src/kicad/escena3d';
import type { ModelosKiCad } from './modelos';
import { COLOR, pintarCara } from './texturas';
import { muestraSuperficie } from './acabados';
import { fueraDelContorno, prepararDespiece, tipoPieza, type TipoPieza } from './despiece';

export type Vista = 'iso' | 'arriba' | 'abajo';
export type Biblioteca = { ids: ReadonlySet<string>; estimados: ReadonlySet<string>; fuente: string };
export type VistaPiezas = { solo: string | null; tipo: TipoPieza | ''; ocultas: ReadonlySet<string>; separacion: number; corte: number; mostrarFuera: boolean };
export interface Motor {
  acabado(realista: boolean): void;
  mascara(visible: boolean): void;
  componentes(visible: boolean): void;
  vista(v: Vista): void;
  seleccionar(id: string | null): void;
  despiece(vista: VistaPiezas): void;
  modelos(archivo: File | null): Promise<Biblioteca | null>;
  destruir(): void;
}

const COLOR_CLASE: Record<Clase, string> = {
  resistencia: '#1c1c1c', condensador: '#b08850', tantalio: '#d9a520', inductor: '#3a3a3a',
  led: '#f4efd8', ic: '#1e1f22', plastico: '#161616', gris: '#4a4a4a', modulo: '#1d5a32', metal: '#c8ccd2',
};
const METALICAS = new Set<Clase>(['metal']);
const suave = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));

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

/** Las bandas se limitan al canto de la PCB y comparten la llamada de dibujo del sustrato. */
function laminar(g: THREE.ExtrudeGeometry, grosor: number) {
  const bandas = ['#285737', '#bd9d61', '#9a7e51', '#c4a66c', '#a18854', '#bd9e63', '#275638'].map((rgb) => new THREE.Color(rgb));
  const pos = g.attributes.position;
  const rgb = new Float32Array(pos.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const capa = THREE.MathUtils.clamp(Math.round(pos.getY(i) / grosor * 6), 0, 6);
    const fibra = 0.94 + Math.sin(pos.getX(i) * 3.7 + pos.getZ(i) * 4.3) * 0.06;
    color.copy(bandas[capa]).multiplyScalar(fibra).toArray(rgb, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
}

/** THREE.Color no lee oklch(): el navegador lo resuelve a sRGB pintando un píxel. */
function rgbDeCss(css: string): string {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r},${g},${b})`;
}

interface Instancia { malla: THREE.InstancedMesh; i: number; color: string; comp: Componente; matriz: THREE.Matrix4 }

export function montarMotor(
  contenedor: HTMLElement,
  e: Escena3D,
  onSeleccion: (c: Componente | null) => void,
  { modoDespiece = false, realista = false } = {},
): Motor {
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tactil = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, tactil ? 1.25 : 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  contenedor.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const ambiente = new RoomEnvironment();
  // Paneles de estudio que aparecen solo en el mapa de reflejos, uno por cada cara.
  const panel = new THREE.PlaneGeometry(13, 3);
  const frontal = new THREE.Mesh(panel, new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 4.4, 4.6) }));
  frontal.position.set(1.5, 9, -6);
  frontal.rotation.set(Math.PI / 2, 0, -0.32);
  const reverso = new THREE.Mesh(panel, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 3.05, 3.2) }));
  reverso.position.set(-0.55, -0.76, 0.45);
  reverso.rotation.set(-Math.PI / 2, 0, 0.65);
  reverso.scale.set(0.12, 0.18, 1);
  ambiente.add(frontal, reverso);
  const entorno = pmrem.fromScene(ambiente, 0.04, 0.1, 100, { size: 128 });
  scene.environment = entorno.texture;
  ambiente.dispose();
  pmrem.dispose();
  const sol = new THREE.DirectionalLight('#ffffff', 0.9);
  sol.position.set(-120, 260, 160);
  scene.add(sol);

  const [x0, y0, x1, y1] = e.bbox;
  const t = e.grosor;
  const placa = new THREE.Group();
  placa.position.set(-(x0 + x1) / 2, -t / 2, -(y0 + y1) / 2);
  scene.add(placa);
  const planoCorte = new THREE.Plane(new THREE.Vector3(1, 0, 0));
  const intersectaVista = (punto: THREE.Vector3) => !renderer.clippingPlanes.length || planoCorte.distanceToPoint(punto) >= 0;
  const offsets = prepararDespiece(e);
  const desplazada = new THREE.Matrix4();
  const posicionModelo = new Map<string, THREE.Vector3>();
  const fuera = modoDespiece ? e.componentes.filter((c) => fueraDelContorno(c, e.bbox)) : [];
  const idsFuera = new Set(fuera.map((c) => c.id));
  const extX = fuera.reduce((b, c) => [Math.min(b[0], c.x - c.w / 2), Math.max(b[1], c.x + c.w / 2)], [x0, x1]);
  const extZ = fuera.reduce((b, c) => [Math.min(b[0], c.y - c.h / 2), Math.max(b[1], c.y + c.h / 2)], [y0, y1]);
  let despiece: VistaPiezas = { solo: null, tipo: '', ocultas: new Set(), separacion: 0, corte: 0, mostrarFuera: !modoDespiece };
  const mostrarPieza = (c: Componente) => (!despiece.solo || despiece.solo === c.id)
    && (!despiece.tipo || tipoPieza(c) === despiece.tipo) && !despiece.ocultas.has(c.id)
    && (despiece.mostrarFuera || !idsFuera.has(c.id));

  // La densidad queda acotada por tamaño físico y por memoria, incluso en placas pequeñas.
  const maxTex = renderer.capabilities.maxTextureSize;
  const largo = Math.max(x1 - x0, y1 - y0);
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const textura = (c: HTMLCanvasElement, color: boolean) => {
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tx.anisotropy = aniso;
    return tx;
  };

  const caras = (['F', 'B'] as const).map((lado) => {
    const limite = tactil ? 1536 : lado === 'F' ? 2560 : 2048;
    const densidad = Math.min(tactil ? 24 : 32, Math.min(limite, maxTex) / largo);
    const material = new THREE.MeshStandardMaterial({
      roughness: 1, metalness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    });
    const malla = new THREE.Mesh(plano(e, lado, lado === 'F' ? t + 0.005 : -0.005), material);
    placa.add(malla);
    return { lado, densidad, material };
  });
  let mascaraVisible = true;
  let acabadoRealista = realista;
  const pintarCaras = () => {
    for (const { lado, densidad, material } of caras) {
      const { color, propiedades } = pintarCara(e, lado, densidad, mascaraVisible, acabadoRealista);
      material.map?.dispose();
      material.roughnessMap?.dispose();
      material.map = textura(color, true);
      material.roughnessMap = material.metalnessMap = textura(propiedades, false);
      material.bumpMap = acabadoRealista ? material.roughnessMap : null;
      material.bumpScale = 0.28;
      material.needsUpdate = true;
    }
  };
  const cuerpo = new THREE.ExtrudeGeometry(forma(e, -1), { depth: t, steps: 6, bevelEnabled: false, curveSegments: 24 });
  cuerpo.rotateX(-Math.PI / 2);
  laminar(cuerpo, t);
  const sustrato = new THREE.Mesh(cuerpo, new THREE.MeshStandardMaterial({ color: '#8c8656', roughness: 0.8 }));
  placa.add(sustrato);

  // Componentes: tres mallas instanciadas (cuerpos, metal, pines dorados), pocas llamadas de dibujo.
  type Pieza = { metal: boolean; pin: boolean; x: number; y: number; z: number; w: number; h: number; alto: number; a: number; color: string; comp: Componente };
  const piezas: Pieza[] = [];
  e.componentes.forEach((c) => {
    const s = c.lado === 'F' ? 1 : -1;
    const base = c.lado === 'F' ? t : 0;
    const zc = base + s * (c.z0 + c.alto / 2);
    piezas.push({ metal: METALICAS.has(c.clase), pin: false, x: c.x, y: c.y, z: zc, w: c.w, h: c.h, alto: c.alto, a: c.a, color: COLOR_CLASE[c.clase], comp: c });
    for (let k = 0; k + 3 < c.terminales.length; k += 4) {
      const [x, y, w, h] = c.terminales.slice(k, k + 4);
      piezas.push({ metal: true, pin: false, x, y, z: zc, w: w + 0.02, h: h + 0.02, alto: c.alto + 0.02, a: c.a, color: '#d6d8dc', comp: c });
    }
    const arriba = c.alto + 6, abajo = 3;
    for (let k = 0; k + 1 < c.pines.length; k += 2) {
      // El pin atraviesa la placa: sobresale `abajo` por la cara opuesta y `arriba` por la del componente.
      piezas.push({ metal: true, pin: true, x: c.pines[k], y: c.pines[k + 1], z: (t + s * (arriba - abajo)) / 2, w: 0.64, h: 0.64, alto: arriba + abajo + t, a: c.a, color: COLOR.oro, comp: c });
    }
  });
  const caja = new THREE.BoxGeometry(1, 1, 1);
  const mallas = {
    cuerpo: new THREE.InstancedMesh(caja, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 }), Math.max(1, piezas.filter((p) => !p.metal).length)),
    metal: new THREE.InstancedMesh(caja, new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 1 }), Math.max(1, piezas.filter((p) => p.metal && !p.pin).length)),
    pin: new THREE.InstancedMesh(caja, new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 1 }), Math.max(1, piezas.filter((p) => p.pin).length)),
  };
  const acero = textura(muestraSuperficie('acero', true), false);
  const aplicarAcabado = () => {
    scene.environmentIntensity = acabadoRealista ? 0.82 : 0.75;
    sustrato.material.vertexColors = acabadoRealista;
    sustrato.material.color.set(acabadoRealista ? '#ffffff' : '#8c8656');
    sustrato.material.needsUpdate = true;
    mallas.metal.material.roughnessMap = acabadoRealista ? acero : null;
    mallas.metal.material.bumpMap = acabadoRealista ? acero : null;
    mallas.metal.material.bumpScale = 0.21;
    mallas.metal.material.roughness = acabadoRealista ? 1 : 0.28;
    mallas.metal.material.needsUpdate = true;
    pintarCaras();
  };
  aplicarAcabado();
  const lotes = Object.values(mallas).map((malla) => ({ malla, instancias: [] as Instancia[], activas: [] as Instancia[] }));
  const [loteCuerpo, loteMetal, lotePin] = lotes;
  const lotePorMalla = new Map<THREE.Object3D, typeof loteCuerpo>(lotes.map((lote) => [lote.malla, lote]));
  const porComponente = new Map<string, Instancia[]>();
  const color = new THREE.Color();
  const matriz = new THREE.Object3D();
  for (const p of piezas) {
    const lote = p.pin ? lotePin : p.metal ? loteMetal : loteCuerpo;
    matriz.position.set(p.x, p.z, p.y);
    matriz.rotation.y = THREE.MathUtils.degToRad(p.a);
    matriz.scale.set(p.w, p.alto, p.h);
    matriz.updateMatrix();
    const inst = { malla: lote.malla, i: -1, comp: p.comp, color: p.color, matriz: matriz.matrix.clone() };
    lote.instancias.push(inst);
    const grupo = porComponente.get(p.comp.id) ?? [];
    if (!grupo.length) porComponente.set(p.comp.id, grupo);
    grupo.push(inst);
  }
  let biblioteca: ModelosKiCad | null = null;
  const actualizarInstancias = () => {
    for (const { malla, instancias, activas } of lotes) {
      activas.length = 0;
      for (const inst of instancias) {
        inst.i = -1;
        if (biblioteca?.porId.has(inst.comp.id) || !mostrarPieza(inst.comp)) continue;
        inst.i = activas.length;
        activas.push(inst);
        const [x, y, z] = offsets.get(inst.comp.id)!;
        desplazada.copy(inst.matriz);
        desplazada.elements[12] += x * despiece.separacion;
        desplazada.elements[13] += y * despiece.separacion;
        desplazada.elements[14] += z * despiece.separacion;
        malla.setMatrixAt(inst.i, desplazada);
        malla.setColorAt(inst.i, color.set(inst.color));
      }
      malla.count = activas.length;
      malla.instanceMatrix.needsUpdate = true;
      if (malla.instanceColor) malla.instanceColor.needsUpdate = true;
      malla.boundingSphere = null;
      if (malla.count) placa.add(malla);
      else malla.removeFromParent();
    }
  };
  actualizarInstancias();
  const actualizarModelos = () => {
    if (!biblioteca) return;
    for (const comp of e.componentes) {
      const nodo = biblioteca.porId.get(comp.id);
      if (!nodo) continue;
      const [x, y, z] = offsets.get(comp.id)!;
      const origen = posicionModelo.get(comp.id)!;
      const factor = despiece.separacion / biblioteca.grupo.scale.x;
      nodo.position.set(origen.x + x * factor, origen.y + y * factor, origen.z + z * factor);
      nodo.visible = mostrarPieza(comp);
    }
  };

  // Cámara y controles.
  const camera = new THREE.PerspectiveCamera(32, contenedor.clientWidth / Math.max(contenedor.clientHeight, 1) || 1, 1, 5000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = true;
  const radio = Math.hypot(x1 - x0, y1 - y0) / 2;
  controls.minDistance = radio * 0.15;
  controls.maxDistance = radio * 12;
  const centroVista = (vista: VistaPiezas) => new THREE.Vector3(
    vista.mostrarFuera ? (extX[0] + extX[1] - x0 - x1) / 2 : 0,
    0,
    vista.mostrarFuera ? (extZ[0] + extZ[1] - y0 - y1) / 2 : 0,
  );
  const escalaVista = (vista: VistaPiezas) => {
    const ancho = vista.mostrarFuera ? extX[1] - extX[0] : x1 - x0;
    const largo = vista.mostrarFuera ? extZ[1] - extZ[0] : y1 - y0;
    const margenDespiece = tactil ? 0.3 : 0.52;
    return Math.max(ancho / (x1 - x0), largo / (y1 - y0)) * (1 + margenDespiece * vista.separacion);
  };
  // Encuadre según el formato del visor: la placa llena el lado que primero toca el borde.
  const distancia = () => {
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const margen = tactil ? 1.24 : modoDespiece ? 1.2 : 1.12;
    return Math.max((y1 - y0) / 2 / tanV, (x1 - x0) / 2 / (tanV * camera.aspect)) * margen;
  };
  const posVista = (v: Vista) => (v === 'arriba' ? new THREE.Vector3(0, 1, 0.001) : v === 'abajo' ? new THREE.Vector3(0, -1, -0.001) : new THREE.Vector3(modoDespiece ? 0.6 : -0.3, 0.8, 0.62))
    .normalize().multiplyScalar(distancia() * (v === 'iso' ? 1.4 : 1) * escalaVista(despiece)).add(centroVista(despiece));

  let pendiente = 0;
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
  const pedir = () => { if (!destruido && !pendiente) pendiente = requestAnimationFrame(cuadro); };
  controls.addEventListener('change', pedir);

  const moverCamara = (destino: THREE.Vector3, ms: number) => {
    const objetivo = centroVista(despiece);
    if (reducido) {
      camera.position.copy(destino);
      controls.target.copy(objetivo);
      controls.update();
      pedir();
      return;
    }
    const desde = camera.position.clone();
    const objetivo0 = controls.target.clone();
    const inicio = performance.now();
    animacion = (ahora) => {
      const k = suave((ahora - inicio) / ms);
      camera.position.lerpVectors(desde, destino, k);
      controls.target.lerpVectors(objetivo0, objetivo, k);
      return k < 1;
    };
    pedir();
  };

  camera.position.copy(posVista('iso'));
  controls.target.copy(centroVista(despiece));
  controls.update();

  // Selección por clic (sin arrastre).
  const acento = rgbDeCss(getComputedStyle(contenedor).getPropertyValue('--accent').trim() || '#3b82f6');
  const ray = new THREE.Raycaster();
  let abajo: { x: number; y: number; id: number } | null = null;
  let elegido: Componente | null = null;
  let piezasVisibles = true;
  let carga = 0;
  const seleccionGlb = new THREE.BoxHelper(new THREE.Object3D(), acento);
  seleccionGlb.visible = false;
  scene.add(seleccionGlb);
  const marcarModelo = () => {
    const nodo = elegido && biblioteca?.porId.get(elegido.id);
    seleccionGlb.visible = !!nodo?.visible && piezasVisibles;
    if (nodo) seleccionGlb.setFromObject(nodo);
  };
  const pintarSeleccion = (comp: Componente | null, c?: string) => {
    if (!comp) return;
    for (const inst of porComponente.get(comp.id) ?? []) {
      if (inst.i < 0) continue;
      inst.malla.setColorAt(inst.i, color.set(c ?? inst.color));
      inst.malla.instanceColor!.needsUpdate = true;
    }
  };
  const alBajar = (ev: PointerEvent) => {
    animacion = null;
    abajo = ev.isPrimary && ev.button === 0 ? { x: ev.clientX, y: ev.clientY, id: ev.pointerId } : null;
  };
  const alSoltar = (ev: PointerEvent) => {
    const origen = abajo;
    abajo = null;
    if (!origen || origen.id !== ev.pointerId || Math.hypot(ev.clientX - origen.x, ev.clientY - origen.y) > 4) return;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
    const cara = ray.intersectObject(sustrato, false).find((h) => intersectaVista(h.point))?.distance ?? Infinity;
    const objetos = piezasVisibles ? Object.values(mallas).filter((m) => m.count) as THREE.Object3D[] : [];
    if (piezasVisibles && biblioteca) objetos.push(...[...biblioteca.porId.values()].filter((nodo) => nodo.visible));
    const hit = ray.intersectObjects(objetos, true).find((h) => intersectaVista(h.point));
    pintarSeleccion(elegido);
    elegido = !hit || hit.distance > cara ? null : hit.instanceId !== undefined
      ? lotePorMalla.get(hit.object)?.activas[hit.instanceId]?.comp ?? null
      : biblioteca?.porMalla.get(hit.object) ?? null;
    pintarSeleccion(elegido, acento);
    marcarModelo();
    onSeleccion(elegido);
    pedir();
  };
  renderer.domElement.addEventListener('pointerdown', alBajar);
  renderer.domElement.addEventListener('pointerup', alSoltar);
  const cancelarPuntero = () => { abajo = null; };
  renderer.domElement.addEventListener('pointercancel', cancelarPuntero);

  const ajustar = () => {
    const { clientWidth: w, clientHeight: h } = contenedor;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pedir();
  };
  const ro = new ResizeObserver(ajustar);
  ro.observe(contenedor);
  ajustar();

  return {
    acabado(realista) {
      if (acabadoRealista === realista) return;
      acabadoRealista = realista;
      aplicarAcabado();
      pedir();
    },
    mascara(visible) {
      if (mascaraVisible === visible) return;
      mascaraVisible = visible;
      pintarCaras();
      pedir();
    },
    componentes(visible) {
      piezasVisibles = visible;
      Object.values(mallas).forEach((m) => (m.visible = visible));
      if (biblioteca) biblioteca.grupo.visible = visible;
      marcarModelo();
      pedir();
    },
    vista(v) { moverCamara(posVista(v), 450); },
    seleccionar(id) {
      pintarSeleccion(elegido);
      elegido = e.componentes.find((componente) => componente.id === id) ?? null;
      pintarSeleccion(elegido, acento);
      marcarModelo();
      pedir();
    },
    despiece(vista) {
      if (vista.separacion !== despiece.separacion || vista.mostrarFuera !== despiece.mostrarFuera) {
        animacion = null;
        const traslado = centroVista(vista).sub(centroVista(despiece));
        camera.position.sub(controls.target).multiplyScalar(escalaVista(vista) / escalaVista(despiece));
        controls.target.add(traslado);
        camera.position.add(controls.target);
        controls.update();
      }
      despiece = vista;
      planoCorte.constant = (x1 - x0) * (0.5 - vista.corte);
      renderer.clippingPlanes = vista.corte > 0 ? [planoCorte] : [];
      actualizarInstancias();
      actualizarModelos();
      pintarSeleccion(elegido, acento);
      marcarModelo();
      pedir();
    },
    async modelos(archivo) {
      const solicitud = ++carga;
      const nueva = archivo ? await (await import('./modelos')).cargarModelosKiCad(archivo, e.componentes, e.grosor) : null;
      if (destruido || solicitud !== carga) { nueva?.destruir(); return null; }
      biblioteca?.destruir();
      biblioteca = nueva;
      posicionModelo.clear();
      if (nueva) {
        nueva.grupo.visible = piezasVisibles;
        placa.add(nueva.grupo);
        for (const [id, nodo] of nueva.porId) posicionModelo.set(id, nodo.position.clone());
      }
      actualizarInstancias();
      actualizarModelos();
      pintarSeleccion(elegido, acento);
      marcarModelo();
      pedir();
      return nueva ? { ids: new Set(nueva.porId.keys()), estimados: nueva.estimados, fuente: nueva.fuente } : null;
    },
    destruir() {
      destruido = true;
      cancelAnimationFrame(pendiente);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', alBajar);
      renderer.domElement.removeEventListener('pointerup', alSoltar);
      renderer.domElement.removeEventListener('pointercancel', cancelarPuntero);
      biblioteca?.destruir();
      seleccionGlb.dispose();
      acero.dispose();
      for (const m of Object.values(mallas)) {
        m.dispose();
        m.material.dispose();
        placa.remove(m);
      }
      caja.dispose();
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
          for (const tx of new Set([m.map, m.roughnessMap, m.metalnessMap])) tx?.dispose();
          m.dispose();
        }
      });
      entorno.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
