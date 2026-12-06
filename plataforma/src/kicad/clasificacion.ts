import type { ComponenteInventario, InventarioPlaca } from './inventario.ts';

export const NOMBRE_ROL = {
  alimentacion: 'Alimentación',
  desacoplo: 'Posible desacoplo',
  interfaz: 'Interfaz',
  proteccion: 'Protección',
  prueba: 'Punto de prueba',
  mecanico: 'Mecánico',
  pasivo: 'Pasivo',
  temporizacion: 'Temporización',
  indicacion: 'Indicación',
  circuito_integrado: 'Circuito integrado',
  desconocido: 'Función desconocida',
} as const;

export const NOMBRE_CONFIANZA = {
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
  sin_datos: 'Sin datos',
} as const;

export type RolComponente = keyof typeof NOMBRE_ROL;
export type ConfianzaClasificacion = keyof typeof NOMBRE_CONFIANZA;

type Fuente = 'hoja' | 'huella' | 'valor' | 'pines' | 'topologia' | 'humana';

interface Evidencia {
  fuente: Fuente;
  detalle: string;
}

export interface ClasificacionComponente {
  rol: RolComponente;
  secundarios: RolComponente[];
  bloque: string | null;
  origen: 'inferido' | 'humano' | 'desconocido';
  confianza: ConfianzaClasificacion;
  evidencia: Evidencia[];
}

export interface CorreccionClasificacion {
  rol: RolComponente;
  motivo: string;
}

const MASA = /^(?:A|D|P|CHASSIS)?GND(?:$|[_-])/i;
const ALIMENTACION = /^(?:V(?:CC|DD|BUS|IN|BAT|EE)(?:$|[_-])|[+−-]\d+(?:[.V]\d+)?V?$|\d+V\d*($|[_-]))/i;
const PARTE_RED = /[^/]+$/;
const esMasa = (red: string) => MASA.test(red.match(PARTE_RED)?.[0] ?? red);
const esAlimentacion = (red: string) => ALIMENTACION.test(red.match(PARTE_RED)?.[0] ?? red);

type Inferencia = Pick<ClasificacionComponente, 'rol' | 'secundarios' | 'origen' | 'confianza'>;

function inferir(pieza: ComponenteInventario, evidencia: Evidencia[]): Inferencia {
  const huella = pieza.huella;
  const valor = pieza.valor ?? '';
  const pines = pieza.pads.flatMap((pad) => pad.funcionPin ? [pad.funcionPin.toUpperCase()] : []);
  const redes = [...new Set(pieza.pads.flatMap((pad) => pad.red ? [pad.red] : []))];
  const masa = redes.find(esMasa);
  const riel = redes.find(esAlimentacion);
  const registrarHuella = (rol: RolComponente, confianza: ConfianzaClasificacion): Inferencia => {
    evidencia.push({ fuente: 'huella', detalle: huella });
    return { rol, secundarios: [], origen: 'inferido', confianza };
  };

  if (/(?:mountinghole|fiducial|toolinghole|mechanical)/i.test(huella)) return registrarHuella('mecanico', 'alta');
  if (/(?:testpoint|testpad)/i.test(huella)) return registrarHuella('prueba', 'alta');
  if (/(?:transient|tvs|surgeprotection)/i.test(huella)) return registrarHuella('proteccion', 'alta');
  if (/(?:regulator|power_management|power_supply|transformer|^battery:|barreljack)/i.test(huella)) {
    return registrarHuella('alimentacion', 'alta');
  }
  if (/(?:^connector|usb[ _-]|hdmi|rj45|ethernet|card:|microsd|sdcard|pciex\d)/i.test(huella)) return registrarHuella('interfaz', 'alta');
  if (/^conn_/i.test(valor)) {
    evidencia.push({ fuente: 'valor', detalle: valor });
    return { rol: 'interfaz', secundarios: [], origen: 'inferido', confianza: 'media' };
  }
  if (/^(?:crystal|oscillator)/i.test(huella)) return registrarHuella('temporizacion', 'alta');
  if (/^led/i.test(huella)) return registrarHuella('indicacion', 'alta');
  const perfilPotencia = pines.some((pin) => /^(?:VIN|IN|PVIN)$/.test(pin))
    && pines.some((pin) => /^(?:GND|PGND)$/.test(pin))
    && (pines.includes('FB') || pines.includes('ILIM'));
  if (perfilPotencia) {
    const relevantes = [...new Set(pines)].filter((pin) => /^(?:VIN|IN|PVIN|GND|PGND|FB|ILIM)$/.test(pin));
    evidencia.push({ fuente: 'pines', detalle: relevantes.join(', ') });
    return { rol: 'alimentacion', secundarios: [], origen: 'inferido', confianza: 'media' };
  }

  if (/capacitor/i.test(huella) && pieza.pads.length === 2 && pieza.pads.every((pad) => pad.red) && redes.length === 2 && masa && riel) {
    evidencia.push({ fuente: 'huella', detalle: huella });
    evidencia.push({ fuente: 'topologia', detalle: `Dos pads entre ${riel} y ${masa}. La conexión es compatible con desacoplo o filtrado.` });
    return { rol: 'desacoplo', secundarios: ['pasivo'], origen: 'inferido', confianza: 'media' };
  }

  if (/(?:resistor|capacitor|inductor|ferrite)/i.test(huella)) return registrarHuella('pasivo', 'alta');
  const integrado = /(?:package_(?:bga|dfn|qfn|qfp|so|sip)|module:)/i.test(huella);
  const pinesInterfaz = pieza.pads.filter((pad) => /^(?:usb|hdmi|pcie|i2c|spi|uart|mipi|sdio|trd)(?:$|[_\d-])/i.test(pad.funcionPin ?? ''));
  if (pinesInterfaz.length) {
    evidencia.push({ fuente: 'pines', detalle: pinesInterfaz.map((pad) => `${pad.numero || 'sin número'}: ${pad.funcionPin}`).join(', ') });
    if (integrado) return { ...registrarHuella('circuito_integrado', 'media'), secundarios: ['interfaz'] };
    return { rol: 'interfaz', secundarios: [], origen: 'inferido', confianza: 'baja' };
  }
  if (integrado) return registrarHuella('circuito_integrado', 'media');
  return { rol: 'desconocido', secundarios: [], origen: 'desconocido', confianza: 'sin_datos' };
}

export function clasificarInventario(
  inventario: Pick<InventarioPlaca, 'componentes'>,
  correcciones: Readonly<Record<string, CorreccionClasificacion>> = {},
): Map<string, ClasificacionComponente> {
  return new Map(inventario.componentes.map((pieza) => {
    const evidencia: Evidencia[] = [];
    if (pieza.hoja) evidencia.push({ fuente: 'hoja', detalle: pieza.hoja });
    const correccion = Object.hasOwn(correcciones, pieza.id) ? correcciones[pieza.id] : undefined;
    if (correccion) {
      evidencia.push({ fuente: 'humana', detalle: correccion.motivo });
      return [pieza.id, {
        rol: correccion.rol,
        secundarios: [],
        bloque: pieza.hoja,
        confianza: correccion.rol === 'desconocido' ? 'sin_datos' : 'alta',
        origen: 'humano',
        evidencia,
      }];
    }
    return [pieza.id, { ...inferir(pieza, evidencia), bloque: pieza.hoja, evidencia }];
  }));
}
