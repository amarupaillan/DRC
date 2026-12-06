import type {
  ComponenteInventario,
  InventarioPlaca,
  PadInventario,
  RedInventario,
} from '../../../plataforma/src/kicad/inventario';

export type VistaGrafo =
  | { tipo: 'placa' }
  | { tipo: 'hoja'; id: string }
  | { tipo: 'componente'; id: string }
  | { tipo: 'red'; id: string; origen?: string };

export type NodoGrafo = {
  vista: Exclude<VistaGrafo, { tipo: 'placa' }>;
  nombre: string;
  detalle: string;
  buscar: string;
};

const orden = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const sinHoja = '';

export const nombreComponente = (componente: ComponenteInventario) =>
  componente.referencia || componente.huella || 'Huella sin referencia';

export const nombreHoja = (hoja: string) => hoja || 'Sin hoja declarada';

export function esRedGlobal(nombre: string) {
  return /^(?:\/?)(?:[+−-]\d[\d.Vv-]*|(?:A|D|P|CHASSIS)?GND[A-Z0-9_]*|VCC[A-Z0-9_]*|VDD[A-Z0-9_]*|VBUS[A-Z0-9_]*|VSS[A-Z0-9_]*|VEE[A-Z0-9_]*)$/i.test(nombre);
}

export function indexarGrafo(inventario: InventarioPlaca) {
  const componentes = new Map<string, ComponenteInventario>();
  const hojas = new Map<string, ComponenteInventario[]>();
  const pads = new Map<string, { componente: ComponenteInventario; pad: PadInventario }>();
  const redPorNombre = new Map<string, RedInventario>();
  for (const red of inventario.redes) redPorNombre.set(red.nombre, red);
  for (const componente of inventario.componentes) {
    componentes.set(componente.id, componente);
    const hoja = componente.hoja || sinHoja;
    const grupo = hojas.get(hoja) ?? [];
    if (!hojas.has(hoja)) hojas.set(hoja, grupo);
    grupo.push(componente);
    for (const pad of componente.pads) pads.set(pad.id, { componente, pad });
  }
  return { componentes, hojas, pads, redPorNombre };
}

type IndiceGrafo = ReturnType<typeof indexarGrafo>;

function nodoComponente(componente: ComponenteInventario, detalle?: string): NodoGrafo {
  const nombre = nombreComponente(componente);
  return {
    vista: { tipo: 'componente', id: componente.id },
    nombre,
    detalle: detalle ?? (componente.valor || componente.huella || 'Huella'),
    buscar: [nombre, componente.valor, componente.huella, componente.hoja].join(' '),
  };
}

export function crearVecindad(indice: IndiceGrafo, vista: VistaGrafo, mostrarGlobales: boolean) {
  let nombre = 'Hojas de la placa';
  let tipo = 'Placa';
  let nodos: NodoGrafo[] = [];
  let globales = 0;

  switch (vista.tipo) {
    case 'placa':
      nodos = Array.from(indice.hojas, ([hoja, componentes]) => ({
        vista: { tipo: 'hoja', id: hoja },
        nombre: nombreHoja(hoja),
        detalle: `${componentes.length} ${componentes.length === 1 ? 'componente' : 'componentes'}`,
        buscar: [hoja, ...componentes.map(nombreComponente)].join(' '),
      }));
      break;
    case 'hoja':
      nombre = nombreHoja(vista.id);
      tipo = 'Hoja';
      nodos = (indice.hojas.get(vista.id) ?? []).map((componente) => nodoComponente(componente));
      break;
    case 'componente': {
      const componente = indice.componentes.get(vista.id);
      if (!componente) break;
      nombre = nombreComponente(componente);
      tipo = 'Componente';
      const padsPorRed = new Map<string, typeof componente.pads>();
      for (const pad of componente.pads) {
        if (!pad.red || !indice.redPorNombre.has(pad.red)) continue;
        const pads = padsPorRed.get(pad.red) ?? [];
        if (!padsPorRed.has(pad.red)) padsPorRed.set(pad.red, pads);
        pads.push(pad);
      }
      for (const [red, pads] of padsPorRed) {
        if (!mostrarGlobales && esRedGlobal(red)) { globales++; continue; }
        const numeros = pads.map((pad) => pad.numero || 'sin número');
        nodos.push({
          vista: { tipo: 'red', id: red, origen: componente.id },
          nombre: red,
          detalle: `${pads.length === 1 ? 'Pad' : 'Pads'} ${numeros.join(', ')}`,
          buscar: [red, ...numeros, ...pads.map((pad) => pad.funcionPin)].join(' '),
        });
      }
      break;
    }
    case 'red': {
      nombre = vista.id;
      tipo = 'Red';
      const net = indice.redPorNombre.get(vista.id);
      const conectados = new Map<string, { componente: ComponenteInventario; numeros: string[] }>();
      for (const padId of net?.padIds ?? []) {
        const entrada = indice.pads.get(padId);
        if (!entrada) continue;
        const { componente, pad } = entrada;
        const conectado = conectados.get(componente.id) ?? { componente, numeros: [] };
        if (!conectados.has(componente.id)) conectados.set(componente.id, conectado);
        conectado.numeros.push(pad.numero || 'sin número');
      }
      nodos = Array.from(conectados.values(), ({ componente, numeros }) =>
        nodoComponente(componente, `${numeros.length === 1 ? 'Pad' : 'Pads'} ${numeros.join(', ')}`));
      break;
    }
  }
  return { nombre, tipo, nodos: nodos.sort((a, b) => orden.compare(a.nombre, b.nombre)), globales };
}
