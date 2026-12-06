/**
 * Hueco 5 · Contexto del chat. Es el ÚNICO paquete que recibe el agente del chat (regla del cable):
 * lo arma el servidor con la revisión activa y se documenta aquí. El agente no lee la placa por su cuenta.
 * Contiene: la revisión y sus totales, hasta 40 hallazgos (primero los que la persona adjunta o elige),
 * las pistas que nombran esos hallazgos, las huellas de la placa (referencia, posición y cara), las
 * métricas, las fichas de knowledge/ que aplican, la ficha de producto vigente (entrevista de Contexto),
 * lo no comprobado y el catálogo de acciones.
 * También valida las acciones que vuelven del agente contra este mismo paquete y la placa.
 */
import type { PcbQaRun } from '@/contracts/pcbqa';
import { aplicarCambio, Cambio, describirCambio } from '@/huecos/edicion/cambios';
import { fichasParaHallazgo } from '@/huecos/conocimiento/fichas';
import type { Metricas } from '@/huecos/metricas/medir';
import type { FichaGuardada } from './entrevista';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { leerAnatomia } from '@/huecos/edicion/anatomia';

const num = (s: string | undefined) => (s === undefined ? null : Number(s));

/** Pistas que nombra un hallazgo (por uuid), con su geometría tal como está en la placa. */
function pistasImplicadas(placa: string, uuids: Set<string>) {
  if (!uuids.size) return [];
  return bloquesPlaca(placa).hijos
    .filter((b) => (b.cabeza === 'segment' || b.cabeza === 'arc') && [...uuids].some((u) => b.texto.includes(`(uuid "${u}")`)))
    .slice(0, 40)
    .map((b) => {
      const s = /\(start\s+(-?[\d.]+)\s+(-?[\d.]+)\)/.exec(b.texto), e = /\(end\s+(-?[\d.]+)\s+(-?[\d.]+)\)/.exec(b.texto);
      return {
        uuid: /\(uuid\s+"([^"]+)"\)/.exec(b.texto)?.[1],
        tipo: b.cabeza,
        inicio: s ? [num(s[1]), num(s[2])] : null,
        fin: e ? [num(e[1]), num(e[2])] : null,
        anchoMm: num(/\(width\s+([\d.]+)\)/.exec(b.texto)?.[1]),
        capa: /\(layer\s+"([^"]+)"\)/.exec(b.texto)?.[1],
      };
    });
}

/**
 * Huellas de la placa: referencia, posición y cara, y con la anatomía, valor, rol, riesgo de
 * quitarla y redes. Rol y riesgo son hipótesis (anatomía del hueco 4), no una medición.
 */
function huellas(placa: string) {
  try {
    return leerAnatomia(placa).piezas.slice(0, 250).map((p) => ({
      referencia: p.referencia, x: p.x, y: p.y, rot: p.giro, cara: p.capa?.startsWith('B') ? 'B' : 'F',
      valor: p.valor, rol: p.nombreRol, riesgoDeQuitar: p.riesgo, redes: p.redes.slice(0, 8),
    }));
  } catch { return huellasSimples(placa); }
}

function huellasSimples(placa: string) {
  return bloquesPlaca(placa).hijos.filter((b) => b.cabeza === 'footprint').slice(0, 250).map((b) => {
    const at = /\(at\s+(-?[\d.]+)\s+(-?[\d.]+)(?:\s+(-?[\d.]+))?\)/.exec(b.texto);
    return {
      referencia: /\(property\s+"Reference"\s+"([^"]+)"/.exec(b.texto)?.[1] ?? /\(fp_text\s+reference\s+"?([^"\s)]+)/.exec(b.texto)?.[1] ?? '?',
      x: num(at?.[1]), y: num(at?.[2]), rot: num(at?.[3]) ?? 0,
      cara: /\(layer\s+"B\.Cu"\)/.test(b.texto.slice(0, 300)) ? 'B' : 'F',
    };
  });
}


export function armarContextoChat(run: PcbQaRun, placa: string, metricas: Metricas | null, p: { adjuntos: string[]; seleccionado: string | null }, ficha: FichaGuardada | null = null) {
  const prioridad = new Set([...p.adjuntos, ...(p.seleccionado ? [p.seleccionado] : [])]);
  const hallazgos = [...run.findings]
    .sort((a, b) => Number(prioridad.has(b.findingId)) - Number(prioridad.has(a.findingId)) || Number(b.severity === 'error') - Number(a.severity === 'error'))
    .slice(0, 40);
  const uuids = new Set(hallazgos.flatMap((f) => f.items.map((i) => i.uuid).filter((u): u is string => !!u)));
  const codigos = [...new Set(hallazgos.map((f) => f.ruleCode))].slice(0, 4);
  return {
    revision: { runId: run.runId, proyecto: run.projectId, revision: run.revisionId, etiqueta: run.revisionLabel, resultado: run.result, motor: `${run.engine.name} ${run.engine.version}`, rulesHash: run.rulesHash, boardHash: run.boardHash, datosDeEjemplo: run.isSampleData },
    totales: { hallazgos: run.findings.length, errores: run.findings.filter((f) => f.severity === 'error').length, avisos: run.findings.filter((f) => f.severity === 'warning').length, mostrados: hallazgos.length },
    adjuntosPorLaPersona: [...p.adjuntos],
    hallazgoSeleccionado: p.seleccionado,
    hallazgos: hallazgos.map((f) => ({ findingId: f.findingId, ruleCode: f.ruleCode, severidad: f.severity, mensaje: f.message, posicion: f.location, elementos: f.items.map((i) => ({ descripcion: i.description, uuid: i.uuid, posicion: i.position })) })),
    pistasImplicadas: pistasImplicadas(placa, uuids),
    huellas: huellas(placa),
    metricas,
    fichaProducto: ficha ? { id: ficha.id, modo: ficha.modo, campos: ficha.campos, preguntasAbiertas: ficha.abiertas } : null,
    fichasKnowledge: Object.fromEntries(codigos.map((c) => [c, fichasParaHallazgo({ ruleCode: c, message: hallazgos.find((f) => f.ruleCode === c)?.message ?? '' }).slice(0, 3).map((f) => ({ id: f.id, titulo: f.titulo, fuente: f.fuente.nombre, url: f.fuente.url }))])),
    noComprobado: run.coverage.notChecked,
    catalogoDeAcciones: {
      recortar_contorno: 'margenMm entre 0,25 y 20. Ajusta Edge.Cuts al cobre más el margen.',
      mover_pista: 'uuid de una pista de pistasImplicadas; dxMm y dyMm entre −50 y 50.',
      ancho_pista: 'uuid de una pista de pistasImplicadas; anchoMm entre 0,05 y 5.',
      mover_huella: 'referencia de huellas; dxMm y dyMm entre −50 y 50. Las pistas conectadas no la siguen.',
      quitar_huella: 'referencia de huellas. Quita la pieza y el cobre de sus redes que quede suelto; el DRC dice si algo quedó sin unir. No mide la función eléctrica: di en «motivo» qué se pierde según su rol.',
    },
    simplificacion: 'Para simplificar la placa completa (quitar todo lo que no haga falta, por generaciones, con KiCad como juez) la persona usa la hoja «Simplificar» del panel. Ahí marca qué debe sobrevivir; puedes recomendarle qué proteger y por qué, usando rol, riesgoDeQuitar y redes de huellas.',
  };
}

export type ContextoChat = ReturnType<typeof armarContextoChat>;
export interface AccionPropuesta { cambio: Cambio; motivo: string; descripcion: string }

/**
 * Una acción solo pasa si cumple el catálogo y nombra algo que está en el paquete y existe en la placa:
 * una pista (segmento o arco) de `pistasImplicadas`, o una huella de `huellas`. Además se prueba en seco
 * sobre la placa: lo que la persona acepta en el chat es lo que después se puede aplicar en una copia.
 */
export function validarAcciones(crudas: unknown, placa: string, contexto: { pistasImplicadas: readonly { uuid?: string }[]; huellas: readonly { referencia: string }[] }): { acciones: AccionPropuesta[]; descartadas: string[] } {
  const acciones: AccionPropuesta[] = [], descartadas: string[] = [];
  const pistasEnPlaca = new Set(bloquesPlaca(placa).hijos.filter((b) => b.cabeza === 'segment' || b.cabeza === 'arc').map((b) => /\(uuid\s+"([^"]+)"\)/.exec(b.texto)?.[1]).filter(Boolean));
  const pistasDelPaquete = new Set(contexto.pistasImplicadas.map((p) => p.uuid).filter(Boolean));
  const huellasDelPaquete = new Set(contexto.huellas.map((h) => h.referencia));
  for (const a of Array.isArray(crudas) ? crudas.slice(0, 3) : []) {
    const r = Cambio.safeParse(a);
    const motivo = typeof (a as { motivo?: unknown })?.motivo === 'string' ? (a as { motivo: string }).motivo.slice(0, 600) : '';
    if (!r.success) { descartadas.push(`Acción fuera del catálogo: ${r.error.issues[0]?.message ?? 'forma inválida'}.`); continue; }
    const c = r.data;
    if (c.tipo === 'mover_pista' || c.tipo === 'ancho_pista') {
      if (!pistasEnPlaca.has(c.uuid)) { descartadas.push(`${c.uuid} no es una pista de esta revisión.`); continue; }
      if (!pistasDelPaquete.has(c.uuid)) { descartadas.push(`La pista ${c.uuid} no está entre las pistas del contexto.`); continue; }
    }
    if ((c.tipo === 'mover_huella' || c.tipo === 'quitar_huella') && !huellasDelPaquete.has(c.referencia)) { descartadas.push(`La huella ${c.referencia} no está en esta revisión.`); continue; }
    let resultado: string;
    try { resultado = aplicarCambio(placa, c).texto; } catch (e) {
      descartadas.push(`${describirCambio(c)}: no se puede aplicar a esta revisión (${e instanceof Error ? e.message : String(e)}).`);
      continue;
    }
    // Una hija idéntica a la madre no sirve para nada (#41).
    if (resultado === placa) { descartadas.push(`${describirCambio(c)}: no cambia la placa; la revisión sería idéntica a la base.`); continue; }
    acciones.push({ cambio: c, motivo, descripcion: describirCambio(c) });
  }
  return { acciones, descartadas };
}
