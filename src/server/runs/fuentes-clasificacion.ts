import { createHash } from 'node:crypto';
import bloquesCm4 from '../../../knowledge/diseno/referencias/cm4io/bloques.json';
import bloquesCm5 from '../../../knowledge/diseno/referencias/cm5io/bloques.json';
import piezasCm4 from '../../../knowledge/diseno/referencias/cm4io/piezas.json';
import piezasCm5 from '../../../knowledge/diseno/referencias/cm5io/piezas.json';
import type { FuentesHuella, FuncionHuella, RolHuella } from '../../../plataforma/src/diseno/clasificar-huellas';
import type { InventarioPlaca } from '../../../plataforma/src/kicad/inventario';

function indexar<T extends { refs: string[] }>(filas: T[]) {
  return new Map(filas.flatMap((fila) => fila.refs.map((ref) => [ref, fila] as const)));
}

// Huellas de los archivos de referencia versionados, con fin de línea normalizado.
const referencias = new Map([
  ['cad5cf1a346587fd0c2e7c90ce9ec291b91dcbc2620ea1ceb82650e8cbe46e3a', {
    id: 'cm4io', esquema: 'CM4IO/CM4IOv5.kicad_sch', bloques: indexar(bloquesCm4), piezas: indexar(piezasCm4),
  }],
  ['389b84aa17fff230d31fb4adc7e6981dfdf6508db9e4607407c6c66242e7c798', {
    id: 'cm5io', esquema: 'CM5IO/CM5IO.kicad_sch', bloques: indexar(bloquesCm5), piezas: indexar(piezasCm5),
  }],
]);

const funcionDeAncla = new Map<string, RolHuella>([
  ...['hdmi', 'ethernet', 'microsd', 'mipi', 'usb-c', 'usb-micro', 'usb2-a', 'usb3-a', 'usb-hub', 'gpio40', 'pcie']
    .map((nombre) => [nombre, 'interfaz'] as const),
  ...['fuente', 'entrada-dc', 'entrada-12v'].map((nombre) => [nombre, 'alimentacion'] as const),
]);

function funcionesEsquema(valor: string | null, referencia: string, esquema: string): FuncionHuella[] {
  const fuente = `pcbqa/references/raspberry-pi/${esquema} · ${referencia}`;
  function funcion(rol: RolHuella, regla: string, detalle: string): FuncionHuella {
    return { rol, confianza: 'confirmado', evidencia: { origen: 'esquema', fuente, regla, detalle } };
  }

  if (valor === 'TPD4EUSB30') return [
    funcion('proteccion', 'esquema-tvs', 'Símbolo de protección ESD conectado a señales y masa. TI: https://www.ti.com/product/TPD4EUSB30'),
  ];
  if (valor === 'AP64501SP-13' || valor === 'AP3441SHE-7B') return [
    funcion('alimentacion', 'esquema-buck', `Regulador reductor ${valor} en el esquema de referencia.`),
  ];
  if (valor === 'AP22653W6' || valor?.startsWith('RT9742')) return [
    funcion('alimentacion', 'esquema-interruptor-riel', `${valor} conmuta un riel entre los pines IN y OUT.`),
  ];
  if (valor === 'USB_OTG' || valor === 'USB_C_Receptacle_USB2.0') return [
    funcion('interfaz', 'esquema-conector-usb', `Conector ${valor} con señales D+ y D−.`),
    funcion('alimentacion', 'esquema-vbus-usb', 'El conector también tiene un pin de alimentación VBUS.'),
  ];
  return [];
}

export function fuentesDeReferencia(placa: string, inventario: InventarioPlaca): ReadonlyMap<string, FuentesHuella> {
  const hash = createHash('sha256').update(placa.replaceAll('\r\n', '\n')).digest('hex');
  const referencia = referencias.get(hash);
  const fuentes = new Map<string, FuentesHuella>();
  if (!referencia) return fuentes;

  const carpeta = `knowledge/diseno/referencias/${referencia.id}`;
  for (const p of inventario.componentes) {
    if (!p.referencia) continue;
    const pieza = referencia.piezas.get(p.referencia);
    const bloque = referencia.bloques.get(p.referencia);
    const datos: FuentesHuella = { esquema: funcionesEsquema(p.valor, p.referencia, referencia.esquema) };
    if (pieza?.huella === p.huella && pieza.valor === (p.valor ?? '')) datos.bom = {
      origen: 'bom', fuente: `${carpeta}/piezas.json · ${p.referencia}`, regla: 'pieza-referencia-exacta',
      detalle: [pieza.categoria, pieza.mpn, pieza.fabricante, pieza.descripcion?.trim()].filter(Boolean).join(' · '),
    };
    if (bloque) datos.bloque = {
      id: `catalogo:${bloque.id}`, nombre: bloque.id, confianza: 'inferido',
      evidencia: { origen: 'catalogo', fuente: `${carpeta}/bloques.json · ${bloque.id}`,
        regla: 'bloque-extraido', detalle: `${p.referencia} figura en el bloque extraído ${bloque.id}.` },
    };
    const rol = bloque?.ancla === p.referencia ? funcionDeAncla.get(bloque.funcion) : undefined;
    if (rol && datos.bloque) datos.catalogo = {
      rol, confianza: 'inferido', evidencia: { ...datos.bloque.evidencia, regla: 'ancla-de-bloque',
        detalle: `${p.referencia} es la pieza ancla del bloque ${bloque?.id}.` },
    };
    fuentes.set(p.id, datos);
  }
  return fuentes;
}
