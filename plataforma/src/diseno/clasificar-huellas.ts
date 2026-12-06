import type { ComponenteInventario, InventarioPlaca, PadInventario } from '../kicad/inventario.ts';
import { clasificarInventario, type ClasificacionComponente } from '../kicad/clasificacion.ts';

export const ROLES_HUELLA = {
  alimentacion: 'Alimentación', desacoplo: 'Desacoplo', interfaz: 'Interfaz',
  proteccion: 'Protección', test: 'Punto de prueba', mecanica: 'Mecánica',
  senalizacion: 'Señalización', temporizacion: 'Temporización',
  pasivo: 'Pasivo', circuito_integrado: 'Circuito integrado',
} as const;

export const ESTADOS_HUELLA = {
  confirmado: 'Confirmado', inferido: 'Inferido', desconocido: 'Desconocido',
} as const;

export const ORIGENES_HUELLA = {
  humano: 'Revisión humana', esquema: 'Esquema', bom: 'BOM', catalogo: 'Catálogo',
  kicad: 'KiCad', topologia: 'Topología',
} as const;

export type RolHuella = keyof typeof ROLES_HUELLA;
export type EstadoHuella = keyof typeof ESTADOS_HUELLA;
type Origen = keyof typeof ORIGENES_HUELLA;

export interface EvidenciaHuella {
  origen: Origen;
  fuente: string;
  detalle: string;
  regla: string;
}

export interface FuncionHuella {
  rol: RolHuella;
  confianza: Exclude<EstadoHuella, 'desconocido'>;
  evidencia: EvidenciaHuella;
}

export interface BloqueHuella {
  id: string;
  nombre: string;
  confianza: Exclude<EstadoHuella, 'desconocido'>;
  evidencia: EvidenciaHuella;
}

export interface FichaHuella {
  primaria: FuncionHuella | null;
  secundarias: FuncionHuella[];
  bloque: BloqueHuella | null;
  estado: EstadoHuella;
  evidencia: EvidenciaHuella[];
  requiereRevision: boolean;
  revisionEvidencia: string;
}

export type FichasHuellas = Readonly<Record<string, FichaHuella>>;

export interface FuentesHuella {
  esquema?: readonly FuncionHuella[];
  bom?: EvidenciaHuella;
  catalogo?: FuncionHuella;
  bloque?: BloqueHuella;
}

type Componente = ComponenteInventario;
type PadDeHuella = { componente: Componente; pad: PadInventario };

function funcion(rol: RolHuella, confianza: FuncionHuella['confianza'], origen: Origen,
  fuente: string, regla: string, detalle: string): FuncionHuella {
  return { rol, confianza, evidencia: { origen, fuente, regla, detalle } };
}

const esMasa = (red: string) => /^(?:[ADP]?GND|VSS)$/i.test(red.split('/').at(-1) ?? '');
const esRiel = (red: string) => /^(?:[+-]\d+(?:\.\d+)?V?|\d+V\d*|VBUS|VCC|VDD|VIN|VOUT)(?:_[A-Z0-9]+)?$/i.test(red.split('/').at(-1) ?? '');

export function normalizarRol(rol: ClasificacionComponente['rol']): RolHuella | null {
  if (rol === 'desconocido') return null;
  if (rol === 'prueba') return 'test';
  if (rol === 'mecanico') return 'mecanica';
  if (rol === 'indicacion') return 'senalizacion';
  return rol;
}

function porDeclaracion(base: ClasificacionComponente | undefined): FuncionHuella[] {
  if (!base) return [];
  const evidencia = base.evidencia.filter((e) => e.fuente !== 'hoja');
  if (!evidencia.length) return [];
  const fuente = evidencia.map((e) => e.fuente).join(', ');
  return [base.rol, ...base.secundarios].flatMap((valor) => {
    const rol = normalizarRol(valor);
    // La categoría de paquete por sí sola no establece el rol. El desacoplo usa la regla de topología.
    if (!rol || ['pasivo', 'circuito_integrado', 'desacoplo'].includes(rol)) return [];
    const explicita = rol === 'mecanica' || rol === 'test';
    return [funcion(rol, explicita ? 'confirmado' : 'inferido', explicita ? 'kicad' : 'catalogo',
      `KiCad · ${fuente}`, `declaracion-${rol}`, evidencia.map((e) => e.detalle).join(' · '))];
  });
}

function porTopologia(p: Componente, entradaPorRed: Map<string, PadDeHuella[]>): FuncionHuella[] {
  // Una C entre masa y un riel también puede ser reserva o filtro: exigimos valor y carga cercana.
  if (!/^Capacitor_(?:SMD|THT):C_/i.test(p.huella) || p.pads.length !== 2
      || !/^(?:\d+(?:\.\d+)?\s*(?:p|n)F?|0[.,][01]\d*\s*[uµ]F?)$/i.test(p.valor ?? '')) return [];
  const tierra = p.pads.find(({ red }) => red && esMasa(red));
  const riel = p.pads.find(({ red }) => red && esRiel(red));
  if (!tierra?.red || !riel?.red) return [];
  const cargas = (entradaPorRed.get(riel.red) ?? []).filter(({ componente, pad }) =>
    p.id !== componente.id && (!p.hoja || !componente.hoja || p.hoja === componente.hoja)
    && Math.hypot(pad.x - riel.x, pad.y - riel.y) <= 5);
  if (!cargas.length) return [];
  const referencias = [...new Set(cargas.map(({ componente }) => componente.referencia ?? componente.id))];
  return [funcion('desacoplo', 'inferido', 'topologia', 'Pads y redes de KiCad', 'condensador-riel-masa-carga',
    `${p.valor} entre ${riel.red} y ${tierra.red}, con entrada de alimentación a ≤5 mm en ${referencias.join(', ')}.`)];
}

export function clasificarHuellas(inventario: InventarioPlaca, fuentes: ReadonlyMap<string, FuentesHuella> = new Map()): FichasHuellas {
  const declaraciones = clasificarInventario(inventario);
  const entradaPorRed = new Map<string, PadDeHuella[]>();
  for (const componente of inventario.componentes) {
    for (const pad of componente.pads) {
      if (pad.tipoPin !== 'power_in' || !pad.red || !esRiel(pad.red)) continue;
      const entradas = entradaPorRed.get(pad.red);
      if (entradas) entradas.push({ componente, pad });
      else entradaPorRed.set(pad.red, [{ componente, pad }]);
    }
  }

  return Object.fromEntries(inventario.componentes.map((p): [string, FichaHuella] => {
    const fuente = fuentes.get(p.id);
    const bloque = fuente?.bloque ?? (p.hoja ? {
      id: `hoja:${p.hoja}`, nombre: p.hoja, confianza: 'confirmado',
      evidencia: { origen: 'kicad', fuente: 'Sheetname de KiCad', regla: 'hoja-declarada', detalle: p.hoja },
    } : null);
    const funciones = [...(fuente?.esquema ?? []), ...(fuente?.catalogo ? [fuente.catalogo] : []),
      ...porDeclaracion(declaraciones.get(p.id)), ...porTopologia(p, entradaPorRed)];
    const porRol = new Map<RolHuella, FuncionHuella>();
    for (const f of funciones) if (!porRol.has(f.rol)) porRol.set(f.rol, f);
    const [primaria = null, ...secundarias] = [...porRol.values()];
    const evidencia = [...(primaria ? [primaria, ...secundarias].map((f) => f.evidencia) : []),
      ...(fuente?.bom ? [fuente.bom] : []), ...(bloque ? [bloque.evidencia] : [])];
    const estado = primaria?.confianza ?? 'desconocido';
    const revisionEvidencia = JSON.stringify([p.referencia, p.huella, p.valor, p.hoja,
      p.pads.map((pad) => [pad.numero, pad.red, pad.funcionPin, pad.tipoPin]), primaria, secundarias, evidencia]);
    return [p.id, { primaria, secundarias, bloque, estado, evidencia, requiereRevision: estado !== 'confirmado', revisionEvidencia }];
  }));
}

export interface CorreccionHuella { rol: RolHuella | null; motivo: string; revisionEvidencia: string }

export function aplicarCorreccion(ficha: FichaHuella, correccion: CorreccionHuella): FichaHuella {
  if (correccion.revisionEvidencia !== ficha.revisionEvidencia) return { ...ficha, requiereRevision: true };
  const evidencia = { origen: 'humano', fuente: 'Revisión manual', regla: 'correccion-humana', detalle: correccion.motivo } as const;
  const primaria = correccion.rol ? { rol: correccion.rol, confianza: 'confirmado', evidencia } as const : null;
  const secundarias = primaria ? ficha.secundarias.filter((f) => f.rol !== primaria.rol) : [];
  return { ...ficha, primaria, secundarias, estado: primaria ? 'confirmado' : 'desconocido',
    evidencia: [evidencia, ...ficha.evidencia], requiereRevision: !primaria };
}
