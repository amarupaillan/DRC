// Une el GLB de KiCad con piezas nominales de Innerscene convertidas desde STEP a GLB.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { construirEscena } from '../../plataforma/src/kicad/escena3d.ts';
import { referenciaKiCad, vistaReferencia } from '../../src/server/kicad/referencias.ts';

const require = createRequire(import.meta.url);
const { NodeIO } = require('@gltf-transform/core');
const { copyToDocument, unpartition } = require('@gltf-transform/functions');
const [kicadPath, innerscenePath, output] = process.argv.slice(2);
if (!output || !innerscenePath || !kicadPath) throw new Error('Uso: node pcbqa/scripts/armar-modelos-pi4.mjs KICAD.glb INNERSCENE.glb SALIDA.glb');

const referencias = {
  J1: /^USB_C_/,
  J3: /^Camera_FFC$/,
  J4: /^Display_FFC$/,
  J6: /^Micro_HDMI_0_/,
  J7: /^Audio_jack$/,
  J10: /^Ethernet_/,
  J11: /^USB_stack_0_/,
  J12: /^USB_stack_1_/,
  J13: /^Micro_HDMI_1_/,
  J9001: /^Micro_SD_socket$/,
  U2: /^PMIC$/,
  U9001: /^Processor$/,
  U9002: /^Memory$/,
  U9004: /^USB_controller$/,
};
const referencia = referenciaKiCad('pi4');
const pcb = await readFile(new URL(`../${referencia.archivo}`, import.meta.url), 'utf8');
const escena = vistaReferencia('pi4', construirEscena(pcb, referencia.nombre, referencia.contornoVisual));

const io = new NodeIO();
const destino = await io.read(kicadPath);
const origen = await io.read(innerscenePath);
const salida = destino.getRoot().getDefaultScene();
const existentes = new Set(destino.getRoot().listNodes().map((nodo) => nodo.getName()));
const nodos = origen.getRoot().listNodes().filter((nodo) => nodo.getMesh());
const deEjeZAEjeY = new Matrix4().makeRotationX(-Math.PI / 2);
const arriba = new Vector3(0, 1, 0);
const vuelta = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI);

for (const pieza of escena.componentes) {
  const patron = referencias[pieza.ref];
  if (!patron || existentes.has(pieza.ref)) continue;
  const partes = nodos.filter((nodo) => patron.test(nodo.getName())).map((nodo) => ({
    mesh: nodo.getMesh(), nombre: nodo.getName(),
    matriz: deEjeZAEjeY.clone().multiply(new Matrix4().fromArray(nodo.getWorldMatrix())),
  }));
  if (!partes.length) throw new Error(`No se encontró geometría de referencia para ${pieza.ref}.`);

  const limites = new Box3();
  for (const { mesh, matriz } of partes) {
    for (const primitiva of mesh.listPrimitives()) {
      const puntos = primitiva.getAttribute('POSITION');
      const caja = new Box3(new Vector3().fromArray(puntos.getMin([])), new Vector3().fromArray(puntos.getMax([])));
      limites.union(caja.applyMatrix4(matriz));
    }
  }
  const centro = limites.getCenter(new Vector3());
  const base = pieza.lado === 'F' ? escena.grosor / 1000 : 0;
  const traslacion = new Matrix4().makeTranslation(pieza.x / 1000 - centro.x,
    pieza.lado === 'F' ? base - limites.min.y : -limites.max.y, pieza.y / 1000 - centro.z);
  const giro = new Quaternion().setFromAxisAngle(arriba, pieza.a * Math.PI / 180);
  if (pieza.lado === 'B') giro.multiply(vuelta);
  const ancla = new Matrix4().makeRotationFromQuaternion(giro);
  ancla.setPosition(pieza.origen[0] / 1000, base, pieza.origen[1] / 1000);
  const aLocal = ancla.clone().invert().multiply(traslacion);

  const grupo = destino.createNode(pieza.ref).setMatrix(ancla.toArray()).setExtras({ fuenteModelo: 'Innerscene' });
  const copias = copyToDocument(destino, origen, [...new Set(partes.map(({ mesh }) => mesh))]);
  for (const { mesh, matriz, nombre } of partes) {
    grupo.addChild(destino.createNode(nombre).setMesh(copias.get(mesh)).setMatrix(aLocal.clone().multiply(matriz).toArray()));
  }
  salida.addChild(grupo);
  console.log(pieza.ref, partes.length);
}

await destino.transform(unpartition());
await io.write(output, destino);
