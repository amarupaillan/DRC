import { capa, esAtomo, esLista, hijo, hijos, leer, nombre, num, red, rotar, texto, type Lista, type Pt } from '../diseno/sexpr.ts';

export const VERSION_INVENTARIO = 1;

export interface CapaInventario {
  id: number;
  nombre: string;
  tipo: string;
  alias: string | null;
}

export interface PadInventario extends Pt {
  id: string;
  uuid: string | null;
  numero: string;
  red: string | null;
  capas: string[];
  tipo: string;
  forma: string;
  funcionPin: string | null;
  tipoPin: string | null;
}

export interface ComponenteInventario extends Pt {
  id: string;
  uuid: string | null;
  referencia: string | null;
  valor: string | null;
  huella: string;
  capa: string | null;
  giro: number;
  pads: PadInventario[];
}

export interface RedInventario {
  id: string;
  nombre: string;
  padIds: string[];
}

export interface PistaInventario {
  id: string;
  tipo: 'segment' | 'arc';
  capa: string | null;
  red: string | null;
  inicio: Pt;
  fin: Pt;
  medio: Pt | null;
  ancho: number;
}

export interface ViaInventario extends Pt {
  id: string;
  capas: string[];
  red: string | null;
  diametro: number;
}

export interface ZonaInventario {
  id: string;
  capas: string[];
  red: string | null;
  poligonos: Pt[][];
  rellenos: { capa: string | null; puntos: Pt[] }[];
  keepout: boolean;
}

export interface InventarioPlaca {
  version: typeof VERSION_INVENTARIO;
  capas: CapaInventario[];
  componentes: ComponenteInventario[];
  redes: RedInventario[];
  pistas: PistaInventario[];
  vias: ViaInventario[];
  zonas: ZonaInventario[];
}

const UUID = /^(?:[a-f0-9]{8}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;

function uuidKiCad(nodo: Lista): string | null {
  for (const campo of ['uuid', 'tstamp']) {
    const valor = texto(hijo(nodo, campo), 1);
    if (UUID.test(valor)) return valor.toLowerCase();
  }
  return null;
}

/** Para elementos indistinguibles sin UUID, el orden del archivo solo desempata dentro del grupo. */
function asignarId(usados: Map<string, number>, base: string): string {
  const n = (usados.get(base) ?? 0) + 1;
  usados.set(base, n);
  return n === 1 ? base : `${base}~${n}`;
}

function propiedadHuella(nodo: Lista, campo: 'reference' | 'value'): string | null {
  const propiedad = hijos(nodo, 'property').find((p) => texto(p, 1).toLowerCase() === campo);
  const legado = hijos(nodo, 'fp_text').find((p) => texto(p, 1) === campo);
  return texto(propiedad ?? legado, 2) || null;
}

function leerCapas(nodo: Lista): string[] {
  const declaradas = hijo(nodo, 'layers');
  if (declaradas) return declaradas.slice(1).filter(esAtomo).map((c) => c.a);
  const individual = capa(nodo);
  return individual ? [individual] : [];
}

function resolverCapas(entradas: string[], declaradas: string[]): string[] {
  const resultado = entradas.flatMap((ns) => {
    if (ns === 'F&B.Cu') return ['F.Cu', 'B.Cu'].filter((c) => declaradas.includes(c));
    if (ns.startsWith('*.')) return declaradas.filter((c) => c.endsWith(ns.slice(1)));
    return [ns];
  });
  return [...new Set(resultado)];
}

const punto = (nodo: Lista | undefined): Pt => ({ x: num(nodo, 1), y: num(nodo, 2) });
const puntos = (nodo: Lista): Pt[] => hijos(hijo(nodo, 'pts') ?? [], 'xy').map(punto);

export function construirInventario(contenido: string): InventarioPlaca {
  const raiz = leer(contenido.replace(/^\uFEFF/, '')).filter(esLista).find((n) => nombre(n) === 'kicad_pcb');
  if (!raiz) throw new Error('No es un archivo .kicad_pcb.');

  const capas = (hijo(raiz, 'layers') ?? []).slice(1).filter(esLista).map((n) => ({
    id: num(n, 0), nombre: texto(n, 1), tipo: texto(n, 2), alias: texto(n, 3) || null,
  }));
  const nombresCapas = capas.map((c) => c.nombre);
  const capasCobre = nombresCapas.filter((c) => c.endsWith('.Cu'));
  const tabla = new Map(hijos(raiz, 'net').map((n) => [texto(n, 1), texto(n, 2)]));
  const redes = new Map<string, RedInventario>();
  const inventario: InventarioPlaca = { version: VERSION_INVENTARIO, capas, componentes: [], redes: [], pistas: [], vias: [], zonas: [] };
  const ids = new Map<string, number>();

  function registrarRed(nombreRed: string): RedInventario | null {
    if (!nombreRed) return null;
    const existente = redes.get(nombreRed);
    if (existente) return existente;
    const nueva = { id: nombreRed, nombre: nombreRed, padIds: [] };
    redes.set(nombreRed, nueva);
    return nueva;
  }

  function redDelNodo(nodo: Lista) {
    const token = hijo(nodo, 'net');
    const valor = token?.[1];
    // En formatos recientes, `(net "42")` es el nombre de la red y no el índice antiguo.
    const explicita = token?.length === 2 && esAtomo(valor) && valor.q;
    return registrarRed(explicita ? valor.a : red(nodo, tabla) || texto(hijo(nodo, 'net_name'), 1));
  }

  for (const nombreRed of tabla.values()) registrarRed(nombreRed);

  for (const nodo of raiz.slice(1)) {
    if (!esLista(nodo)) continue;
    const tipo = nombre(nodo);
    const uuid = uuidKiCad(nodo);
    if (tipo === 'footprint' || tipo === 'module') {
      const at = hijo(nodo, 'at');
      const origen = punto(at);
      const giro = num(at, 3);
      const huella = texto(nodo, 1);
      const referencia = propiedadHuella(nodo, 'reference');
      // La referencia única mantiene la identidad al cambiar valor, posición u orientación.
      const id = asignarId(ids, uuid ?? `huella:${JSON.stringify([referencia, referencia ? null : huella])}`);
      const pads = hijos(nodo, 'pad').map((p): PadInventario => {
        const numero = texto(p, 1);
        const uuidPad = uuidKiCad(p);
        const idPad = asignarId(ids, uuidPad ?? `pad:${JSON.stringify([id, numero])}`);
        const posicion = rotar(punto(hijo(p, 'at')), giro);
        const redPad = redDelNodo(p);
        redPad?.padIds.push(idPad);
        return {
          id: idPad, uuid: uuidPad, numero, red: redPad?.nombre ?? null,
          capas: resolverCapas(leerCapas(p), nombresCapas),
          x: origen.x + posicion.x, y: origen.y + posicion.y,
          tipo: texto(p, 2), forma: texto(p, 3),
          funcionPin: texto(hijo(p, 'pinfunction'), 1) || null,
          tipoPin: texto(hijo(p, 'pintype'), 1) || null,
        };
      });
      inventario.componentes.push({
        id, uuid, referencia, valor: propiedadHuella(nodo, 'value'), huella,
        capa: capa(nodo) || null, ...origen, giro, pads,
      });
    } else if (tipo === 'segment' || tipo === 'arc') {
      const medio = hijo(nodo, 'mid');
      inventario.pistas.push({
        id: asignarId(ids, uuid ?? 'pista:legada'), tipo, capa: capa(nodo) || null,
        red: redDelNodo(nodo)?.nombre ?? null,
        inicio: punto(hijo(nodo, 'start')), fin: punto(hijo(nodo, 'end')),
        medio: medio ? punto(medio) : null, ancho: num(hijo(nodo, 'width'), 1),
      });
    } else if (tipo === 'via') {
      const declaradas = resolverCapas(leerCapas(nodo), nombresCapas);
      const i0 = capasCobre.indexOf(declaradas[0]);
      const i1 = capasCobre.indexOf(declaradas[1]);
      const span = declaradas.length === 2 && i0 >= 0 && i1 >= 0
        ? capasCobre.slice(Math.min(i0, i1), Math.max(i0, i1) + 1)
        : declaradas;
      inventario.vias.push({
        id: asignarId(ids, uuid ?? 'via:legada'), capas: span,
        red: redDelNodo(nodo)?.nombre ?? null, ...punto(hijo(nodo, 'at')), diametro: num(hijo(nodo, 'size'), 1),
      });
    } else if (tipo === 'zone') {
      inventario.zonas.push({
        id: asignarId(ids, uuid ?? 'zona:legada'),
        capas: resolverCapas(leerCapas(nodo), nombresCapas), red: redDelNodo(nodo)?.nombre ?? null,
        poligonos: hijos(nodo, 'polygon').map(puntos),
        rellenos: hijos(nodo, 'filled_polygon').map((n) => ({ capa: capa(n) || null, puntos: puntos(n) })),
        keepout: Boolean(hijo(nodo, 'keepout')),
      });
    }
  }
  inventario.redes = [...redes.values()];
  return inventario;
}
