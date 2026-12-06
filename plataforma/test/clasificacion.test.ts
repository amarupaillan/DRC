import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { clasificarInventario } from '../src/kicad/clasificacion.ts';
import { construirInventario, type ComponenteInventario, type PadInventario } from '../src/kicad/inventario.ts';

const pad = (numero: string, red: string | null = null, funcionPin: string | null = null): PadInventario => ({
  id: numero, uuid: null, numero, red, funcionPin, x: 0, y: 0, capas: ['F.Cu'], tipo: 'smd', forma: 'rect', tipoPin: null,
});
const pieza = (id: string, huella: string, pads: PadInventario[] = []): ComponenteInventario => ({
  id, uuid: null, referencia: id, valor: null, huella, hoja: 'Entradas', capa: 'F.Cu', x: 0, y: 0, giro: 0, pads,
});

test('clasifica las huellas de CM4 IO y conserva las hojas declaradas', () => {
  const placa = readFileSync(new URL('../../pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb', import.meta.url), 'utf8');
  const inventario = construirInventario(placa);
  const fichas = clasificarInventario(inventario);
  assert.equal(fichas.size, 151);
  for (const componente of inventario.componentes) {
    const ficha = fichas.get(componente.id);
    assert.ok(ficha);
    assert.equal(ficha.bloque, componente.hoja);
  }
});

test('distingue tipos explícitos, pines de interfaz y componentes desconocidos', () => {
  const fichas = clasificarInventario({ componentes: [
    pieza('TP1', 'TestPoint:Pad'),
    pieza('J1', 'Conector propio', [pad('1', 'D+', 'USB_DP')]),
    pieza('H1', 'MountingHole:3mm'),
    pieza('U2', 'Huella desconocida'),
    pieza('D1', 'Diode_SMD:TVS'),
    pieza('U3', 'Huella de proveedor', [pad('1', null, 'VIN'), pad('2', null, 'GND'), pad('3', null, 'FB')]),
  ] });
  assert.equal(fichas.get('TP1')?.rol, 'prueba');
  assert.equal(fichas.get('J1')?.rol, 'interfaz');
  assert.equal(fichas.get('J1')?.evidencia[1]?.fuente, 'pines');
  assert.equal(fichas.get('H1')?.rol, 'mecanico');
  assert.equal(fichas.get('D1')?.rol, 'proteccion');
  assert.equal(fichas.get('U3')?.rol, 'alimentacion');
  assert.equal(fichas.get('U2')?.rol, 'desconocido');
  assert.equal(fichas.get('U2')?.confianza, 'sin_datos');
});

test('solo propone desacoplo cuando la topología aporta un riel y retorno', () => {
  const fichas = clasificarInventario({ componentes: [
    pieza('C1', 'Capacitor_SMD:C_0402', [pad('1', '/fuente/+3.3V'), pad('2', 'GND')]),
    pieza('C2', 'Capacitor_SMD:C_0402', [pad('1', 'SIGNAL'), pad('2', 'GND')]),
    pieza('C3', 'Capacitor_SMD:C_0402', [pad('1', 'GND'), pad('2', 'VSS')]),
  ] });
  assert.equal(fichas.get('C1')?.rol, 'desacoplo');
  assert.deepEqual(fichas.get('C1')?.secundarios, ['pasivo']);
  assert.match(fichas.get('C1')?.evidencia.at(-1)?.detalle ?? '', /\+3\.3V y GND/);
  assert.equal(fichas.get('C2')?.rol, 'pasivo');
  assert.equal(fichas.get('C3')?.rol, 'pasivo');
});

test('una corrección humana prevalece y conserva su motivo', () => {
  const fichas = clasificarInventario({ componentes: [pieza('TP1', 'TestPoint:Pad')] }, {
    TP1: { rol: 'mecanico', motivo: 'La documentación de montaje lo identifica como contacto de sujeción.' },
  });
  assert.equal(fichas.get('TP1')?.rol, 'mecanico');
  assert.equal(fichas.get('TP1')?.origen, 'humano');
  assert.deepEqual(fichas.get('TP1')?.evidencia.at(-1), {
    fuente: 'humana', detalle: 'La documentación de montaje lo identifica como contacto de sujeción.',
  });
});
