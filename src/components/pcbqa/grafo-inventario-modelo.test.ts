import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { construirInventario } from '../../../plataforma/src/kicad/inventario';
import { crearVecindad, indexarGrafo } from './grafo-inventario-modelo';

const placa = construirInventario(`(kicad_pcb
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal))
  (net 1 "GND") (net 2 "/SENSE")
  (footprint "Device:R" (layer "F.Cu") (at 1 2)
    (property "Reference" "R1") (property "Sheetname" "Sensor")
    (pad "1" smd rect (at 0 0) (layers "F.Cu") (net 2 "/SENSE"))
    (pad "2" smd rect (at 1 0) (layers "F.Cu") (net 1 "GND")))
  (footprint "Device:R" (layer "F.Cu") (at 4 2)
    (property "Reference" "R2") (property "Sheetname" "Sensor")
    (pad "1" smd rect (at 0 0) (layers "F.Cu") (net 2 "/SENSE"))
    (pad "2" smd rect (at 1 0) (layers "F.Cu") (net 2 "/SENSE")))
  (footprint "Device:C" (layer "F.Cu") (at 6 2)
    (property "Reference" "C1")
    (pad "1" smd rect (at 0 0) (layers "F.Cu") (net 1 "GND"))))`);

describe('vecindad a partir de KiCad', () => {
  it('agrupa por hoja declarada y conserva las huellas que no tienen hoja', () => {
    const indice = indexarGrafo(placa);
    expect(crearVecindad(indice, { tipo: 'placa' }, false).nodos.map((nodo) => nodo.nombre))
      .toEqual(['Sensor', 'Sin hoja declarada']);
    expect(crearVecindad(indice, { tipo: 'hoja', id: 'Sensor' }, false).nodos.map((nodo) => nodo.nombre))
      .toEqual(['R1', 'R2']);
  });

  it('oculta masa por defecto y devuelve todas las conexiones al mostrarla', () => {
    const indice = indexarGrafo(placa);
    const vista = { tipo: 'componente', id: placa.componentes[0].id } as const;
    const filtrada = crearVecindad(indice, vista, false);
    expect(filtrada.globales).toBe(1);
    expect(filtrada.nodos.map((nodo) => nodo.nombre)).toEqual(['/SENSE']);
    expect(crearVecindad(indice, vista, true).nodos.map((nodo) => nodo.nombre)).toEqual(['/SENSE', 'GND']);
  });

  it('agrupa los pads por componente en la red y no agrega enlaces transitivos', () => {
    const indice = indexarGrafo(placa);
    const vecindad = crearVecindad(indice, { tipo: 'red', id: '/SENSE' }, false);
    expect(vecindad.nodos.map((nodo) => [nodo.nombre, nodo.detalle]))
      .toEqual([['R1', 'Pad 1'], ['R2', 'Pads 1, 2']]);
  });

  it('indexa las hojas de la CM4 real y acota el grafo a la vecindad solicitada', () => {
    const cm4 = construirInventario(readFileSync(
      'pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb', 'utf8',
    ));
    const indice = indexarGrafo(cm4);
    const raices = crearVecindad(indice, { tipo: 'placa' }, false);
    expect(cm4.componentes).toHaveLength(151);
    expect(raices.nodos.length).toBeGreaterThan(1);
    expect(raices.nodos.length).toBeLessThan(cm4.componentes.length);
    expect(Array.from(indice.hojas.values()).flat()).toHaveLength(151);
  });
});
