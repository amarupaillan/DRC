/** Adaptador Panel: usa Manos sobre cualquier corrida, con propuesta reproducible y aprobación. */
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { CambioEdicion, aplicarCambio, aplicarCambioHuella, EdicionImposible } from '@/huecos/edicion/cambios';
import { construirInventario } from '../../../plataforma/src/kicad/inventario';
import { construirEscena } from '../../../plataforma/src/kicad/escena3d';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { dirCorrida, leerCorrida, runIdValido, leerMetricas } from '@/server/runs/almacen';
import { crearCorrida, congelarReglas } from '@/server/runs/ejecutar';
import { comparar, guardarComparacion } from '@/server/runs/comparar';
import { stateDir } from '@/server/state';
import { PCBQA_RUN_FILES } from '@/contracts/pcbqa';

const punto = z.object({ x: z.number().finite().min(-10000).max(10000), y: z.number().finite().min(-10000).max(10000) });
export const CambioExistente = z.discriminatedUnion('tipo', [
  ...CambioEdicion.options,
  z.object({ tipo: z.literal('contorno_poligono'), puntos: z.array(punto).min(3).max(128) }),
]);
export type CambioExistente = z.infer<typeof CambioExistente>;
const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const uuid = (seed: string) => { const h = sha(seed); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const grafico = /^(gr_line|gr_rect|gr_arc|gr_circle|gr_poly|gr_curve)$/;
const edge = (s: string) => /\(layer\s+"?Edge\.Cuts"?\s*\)/.test(s);
type Pt = z.infer<typeof punto>;
const cruz = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function validarPoligono(ps: Pt[]) {
  if (new Set(ps.map((p) => `${p.x},${p.y}`)).size !== ps.length) throw new EdicionImposible('Hay vértices repetidos; el cierre se agrega automáticamente.');
  let area = 0;
  const en = (a: Pt, b: Pt, p: Pt) => cruz(a, b, p) === 0 && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i], b = ps[(i + 1) % ps.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.001) throw new EdicionImposible('Un lado mide menos de 0,001 mm.');
    area += a.x * b.y - b.x * a.y;
    for (let j = i + 1; j < ps.length; j++) {
      if (j === i + 1 || (i === 0 && j === ps.length - 1)) continue;
      const c = ps[j], d = ps[(j + 1) % ps.length];
      if ((cruz(a, b, c) * cruz(a, b, d) < 0 && cruz(c, d, a) * cruz(c, d, b) < 0) || en(a, b, c) || en(a, b, d) || en(c, d, a) || en(c, d, b)) {
        throw new EdicionImposible('El contorno se cruza o se toca a sí mismo.');
      }
    }
    if (cruz(a, b, ps[(i + 2) % ps.length]) === 0) throw new EdicionImposible('Hay lados consecutivos colineales. Simplifica los vértices.');
  }
  if (Math.abs(area) < 0.02) throw new EdicionImposible('El contorno no encierra un área suficiente.');
}

export function editarTextoExistente(original: string, entrada: unknown) {
  const cambio = CambioExistente.parse(entrada);
  let r: { texto: string; descripcion: string };
  if (cambio.tipo === 'contorno_poligono') {
    validarPoligono(cambio.puntos);
    const { hijos } = bloquesPlaca(original);
    if (hijos.some((b) => /^(footprint|module)$/.test(b.cabeza) && edge(b.texto))) throw new EdicionImposible('Hay Edge.Cuts dentro de una huella: requiere revisión mecánica.');
    const quitar = hijos.filter((b) => grafico.test(b.cabeza) && edge(b.texto));
    if (quitar.length && construirEscena(original, 'base').contornos.length !== 1) throw new EdicionImposible('Hay calados o varios contornos: se conservan y requieren una edición específica.');
    let texto = original;
    for (const b of [...quitar].reverse()) texto = texto.slice(0, b.inicio) + texto.slice(b.fin);
    const seed = sha(original) + JSON.stringify(cambio);
    const lineas = cambio.puntos.map((a, i) => {
      const b = cambio.puntos[(i + 1) % cambio.puntos.length];
      return `(gr_line (start ${a.x} ${a.y}) (end ${b.x} ${b.y}) (stroke (width 0.05) (type default)) (layer "Edge.Cuts") (uuid "${uuid(seed + i)}"))`;
    });
    const fin = bloquesPlaca(texto).raiz.fin;
    texto = texto.slice(0, fin) + '\n' + lineas.join('\n') + '\n' + texto.slice(fin);
    r = { texto, descripcion: `Contorno propuesto con ${cambio.puntos.length} vértices. No mueve ni enruta componentes; encaje y zonas prohibidas pendientes.` };
  } else if (cambio.tipo === 'mover_huella' || cambio.tipo === 'quitar_huella') {
    const cs = construirInventario(original).componentes.filter((c) => c.referencia === cambio.referencia);
    if (cs.length !== 1) throw new EdicionImposible('Referencia inexistente o ambigua.');
    r = aplicarCambioHuella(original, { tipo: 'editar_huella', componenteId: cs[0].id, operacion: cambio.tipo === 'quitar_huella' ? { tipo: 'quitar' } : { tipo: 'mover', dxMm: cambio.dxMm, dyMm: cambio.dyMm } });
  } else if (cambio.tipo === 'editar_huella') {
    r = aplicarCambioHuella(original, cambio);
  } else {
    if (cambio.tipo === 'mover_pista' && cambio.dxMm === 0 && cambio.dyMm === 0) throw new EdicionImposible('La operación no cambia la pista.');
    if (cambio.tipo === 'mover_pista' || cambio.tipo === 'ancho_pista') {
      // KiCad 6 usa tstamp; Manos busca uuid entre comillas. Adaptar solo el identificador del tramo.
      const pistas = bloquesPlaca(original).hijos.filter((b) => /^(segment|arc)$/.test(b.cabeza) &&
        new RegExp(`\\((?:uuid|tstamp)\\s+"?${cambio.uuid}"?\\)`).test(b.texto));
      if (pistas.length !== 1) throw new EdicionImposible('Pista inexistente o ambigua.');
      const b = pistas[0];
      if (/\(locked(?:\s+yes)?\)|\slocked\b/.test(b.texto)) throw new EdicionImposible('La pista está bloqueada.');
      if (cambio.tipo === 'ancho_pista' && Number(/\(width\s+([\d.]+)\)/.exec(b.texto)?.[1]) === cambio.anchoMm) throw new EdicionImposible('La operación no cambia la pista.');
      const idOriginal = /\((?:uuid|tstamp)\s+"?[^\s()"]+"?\)/.exec(b.texto)![0];
      const idCanonico = `(uuid "${cambio.uuid}")`;
      const adaptado = original.slice(0, b.inicio) + b.texto.replace(idOriginal, idCanonico) + original.slice(b.fin);
      r = aplicarCambio(adaptado, cambio);
      const editada = bloquesPlaca(r.texto).hijos.find((h) => /^(segment|arc)$/.test(h.cabeza) && h.texto.includes(idCanonico))!;
      r.texto = r.texto.slice(0, editada.inicio) + editada.texto.replace(idCanonico, idOriginal) + r.texto.slice(editada.fin);
    } else r = aplicarCambio(original, cambio);
    if (cambio.tipo === 'recortar_contorno') {
      // Manos genera un UUID nuevo por llamada. Estabilizar solo ese gráfico para confirmar la misma propuesta.
      const nuevos = bloquesPlaca(r.texto).hijos.filter((b) => b.cabeza === 'gr_rect' && edge(b.texto));
      for (const b of [...nuevos].reverse()) r.texto = r.texto.slice(0, b.inicio) + b.texto.replace(/\(uuid "[^"]+"\)/, `(uuid "${uuid(sha(original) + JSON.stringify(cambio))}")`) + r.texto.slice(b.fin);
    }
  }
  if (r.texto === original) throw new EdicionImposible('La operación no cambia la placa.');
  if (congelarReglas(original, null, null).rulesHash !== congelarReglas(r.texto, null, null).rulesHash) throw new EdicionImposible('La operación altera las reglas.');
  return { ...r, cambio, previewHash: sha(r.texto) };
}

export class ErrorEdicion extends Error { constructor(public status: number, message: string) { super(message); } }
export async function prepararEdicion(baseRunId: string, boardHash: string, entrada: unknown) {
  if (!runIdValido(baseRunId)) throw new ErrorEdicion(400, 'Corrida inválida.');
  const base = await leerCorrida(baseRunId);
  if (!base) throw new ErrorEdicion(404, 'No existe la corrida.');
  const dir = dirCorrida(baseRunId);
  const original = await readFile(path.join(dir, PCBQA_RUN_FILES.board));
  if (base.boardHash !== boardHash || sha(original) !== boardHash) throw new ErrorEdicion(409, 'Cambió la placa base. Vuelve a previsualizar.');
  const optional = async (file: string, expected: { sha256: string } | null) => {
    if (!expected) return null;
    const bytes = await readFile(path.join(dir, file));
    if (sha(bytes) !== expected.sha256) throw new ErrorEdicion(409, 'Cambió un archivo de reglas de la base.');
    return bytes;
  };
  const [project, rules] = await Promise.all([optional(PCBQA_RUN_FILES.project, base.inputs.project), optional(PCBQA_RUN_FILES.rules, base.inputs.customRules)]);
  const r = editarTextoExistente(original.toString('utf8'), entrada);
  const propuestaHash = sha(JSON.stringify({ baseRunId, boardHash, previewHash: r.previewHash, cambio: r.cambio, project: project && sha(project), rules: rules && sha(rules) }));
  return { ...r, propuestaHash, base, project, rules };
}

export async function confirmarEdicion(baseRunId: string, boardHash: string, cambio: unknown, propuestaHash: string, aprobado: boolean) {
  if (aprobado !== true) throw new ErrorEdicion(400, 'Falta aprobar la propuesta de edición.');
  const p = await prepararEdicion(baseRunId, boardHash, cambio);
  if (p.propuestaHash !== propuestaHash) throw new ErrorEdicion(409, 'La propuesta no coincide con la vista previa.');
  const dir = path.join(stateDir(), 'ediciones-existentes', propuestaHash);
  await mkdir(path.dirname(dir), { recursive: true });
  try { await mkdir(dir); } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    const previa = await readFile(path.join(dir, 'resultado.json'), 'utf8').catch(() => null);
    if (previa) return JSON.parse(previa) as Awaited<ReturnType<typeof construirResultado>>;
    throw new ErrorEdicion(409, 'La edición ya está en proceso o requiere recuperar su registro. No se crea otra hija.');
  }
  await writeFile(path.join(dir, 'aprobacion.json'), JSON.stringify({ baseRunId, boardHash, propuestaHash, cambio: p.cambio, aprobado: true, fecha: new Date().toISOString() }, null, 2), { flag: 'wx' });
  const resultado = await construirResultado(p);
  await writeFile(path.join(dir, 'resultado.tmp'), JSON.stringify(resultado));
  await rename(path.join(dir, 'resultado.tmp'), path.join(dir, 'resultado.json'));
  return resultado;
}

async function construirResultado(p: Awaited<ReturnType<typeof prepararEdicion>>) {
  const { run, metricas } = await crearCorrida({
    board: { nombre: 'board.kicad_pcb', datos: Buffer.from(p.texto) },
    project: p.project ? { nombre: 'board.kicad_pro', datos: p.project } : null,
    rules: p.rules ? { nombre: 'board.kicad_dru', datos: p.rules } : null,
    projectId: p.base.projectId, revisionId: `edit-${p.propuestaHash.slice(0, 16)}`,
    revisionLabel: `Edición de ${p.base.revisionLabel}`.slice(0, 120),
    origen: { padreRunId: p.base.runId, padreBoardHash: p.base.boardHash, cambio: p.cambio, descripcion: p.descripcion },
  });
  const comparacion = comparar(p.base, run);
  await guardarComparacion(comparacion);
  return { run, comparacion, descripcion: p.descripcion, propuestaHash: p.propuestaHash, metricas: { antes: await leerMetricas(p.base.runId), despues: metricas },
    notChecked: ['ERC y paridad: esta ruta no transporta el esquema ni bibliotecas del proyecto. Ejecutar verificación del proyecto completo.', 'BOM, funcionamiento, integridad de señal, encaje y fabricación no comprobados.'] };
}
