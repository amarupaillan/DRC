/**
 * Simplificar una placa con el algoritmo de cinco pasos (skill aplicar-algoritmo-drc).
 *
 * 1. Requisitos: la persona fija qué piezas deben sobrevivir (por defecto, las de riesgo alto o
 *    esencial según la anatomía). Lo demás es candidato a desaparecer.
 * 2. Quitar: prueba quitar cada candidata en una COPIA, de menor a mayor riesgo.
 * 3. Medir: el DRC real de KiCad decide. Una candidata se acepta solo si no aparece ningún hallazgo
 *    nuevo (incluye pads sin unir) respecto de la versión vigente. Si no, se registra el motivo y
 *    se sigue desde la última versión admisible.
 * 4. Acortar el ensayo: antes del DRC, un chequeo barato descarta lo que cortaría un camino de señal
 *    entre dos piezas protegidas, y no se repite una variante ya probada (hash).
 * 5. Automatizar: pasadas sucesivas (generaciones) con presupuesto fijo. Cada generación que quita
 *    algo se guarda como revisión real, hija de la anterior. Al final, opcionalmente, se ajusta el
 *    contorno al cobre que quedó.
 *
 * Nada se da por aprobado: el DRC no mide la función eléctrica. Una persona revisa cada versión.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_ID_PATTERN, PCBQA_RUN_FILES, type PcbQaComparison, type PcbQaRun } from '@/contracts/pcbqa';
import { caminosCortados, leerAnatomia, particionProtegidas, type Pieza, type Riesgo } from '@/huecos/edicion/anatomia';
import { aplicarCambio, type Cambio } from '@/huecos/edicion/cambios';
import type { Metricas } from '@/huecos/metricas/medir';
import { dirCorrida, leerMetricas } from '@/server/runs/almacen';
import { comparar, guardarComparacion } from '@/server/runs/comparar';
import { crearCorrida, type Archivo } from '@/server/runs/ejecutar';
import { stateDir } from '@/server/state';
import { nombreRegla } from './acciones';

export const INTENTOS_MAX = 150;
export const GENERACIONES_MAX = 6;

export type ResultadoIntento = 'aceptada' | 'rechazada' | 'corta_senal' | 'no_aplica' | 'repetida' | 'error_motor';

export interface Version { generacion: number; runId: string; revisionId: string; quitadas: string[]; piezas: number; areaMm2: number | null; contorno: boolean }

export type EventoSimplificar =
  | { tipo: 'inicio'; sesion: string; base: { runId: string; revisionId: string }; piezas: number; protegidas: number; candidatas: number; requisitos: string[] }
  | { tipo: 'generacion'; generacion: number; candidatas: number; piezas: number }
  | { tipo: 'intento'; generacion: number; n: number; referencia: string; rol: string; riesgo: Riesgo; resultado: ResultadoIntento; motivo: string; siFalta: string }
  | { tipo: 'version'; version: Version; run: PcbQaRun; comparacion: PcbQaComparison }
  | { tipo: 'alto'; motivo: string }
  | { tipo: 'fin'; resumen: ResumenSimplificar }
  | { tipo: 'error'; mensaje: string };

export interface ResumenSimplificar {
  sesion: string;
  base: { runId: string; piezas: number; areaMm2: number | null };
  final: { runId: string; piezas: number; areaMm2: number | null } | null;
  versiones: Version[];
  quitadas: { referencia: string; rol: string; siFalta: string; generacion: number }[];
  rechazadas: { referencia: string; resultado: ResultadoIntento; motivo: string }[];
  intentos: number;
  parada: string;
}

export interface OpcionesSimplificar {
  protegidas: string[];
  intentosMax?: number;
  generacionesMax?: number;
  /** Margen en mm para ajustar el contorno al final. `null`: no se toca el contorno. */
  margenContornoMm?: number | null;
  emitir: (e: EventoSimplificar) => void;
  senal?: AbortSignal;
}

const ORDEN: Record<Riesgo, number> = { bajo: 0, medio: 1, alto: 2, esencial: 3 };
const REF_VALIDA = /^[A-Za-z][A-Za-z0-9_.-]{0,31}$/;
const sha = (t: string) => createHash('sha256').update(t).digest('hex');

/** Orden de ensayo del paso 2: primero lo que menos arriesga perder, y a igual riesgo lo más simple. */
export function ordenarCandidatas(piezas: Pieza[], protegidas: Set<string>): Pieza[] {
  return piezas
    .filter((p) => !protegidas.has(p.referencia) && REF_VALIDA.test(p.referencia))
    .sort((a, b) => ORDEN[a.riesgo] - ORDEN[b.riesgo] || a.pads - b.pads || a.referencia.localeCompare(b.referencia, 'es', { numeric: true }));
}

/** Chequeo barato del paso 4: ¿quitar `ref` separa dos protegidas unidas por señal? */
export function cortaSenal(piezas: Pieza[], ref: string, protegidas: Set<string>): [string, string][] {
  const antes = particionProtegidas(piezas, protegidas);
  const despues = particionProtegidas(piezas.filter((p) => p.referencia !== ref), protegidas);
  return caminosCortados(antes, despues);
}

let ocupado = false;
export const simplificadorOcupado = () => ocupado;

interface Estado { run: PcbQaRun; texto: string; piezas: Pieza[] }

export async function simplificarPlaca(base: PcbQaRun, o: OpcionesSimplificar): Promise<ResumenSimplificar> {
  if (ocupado) throw new Error('Ya hay una simplificación en curso. Espera a que termine.');
  ocupado = true;
  const { emitir, senal } = o;
  const intentosMax = Math.min(Math.max(1, o.intentosMax ?? 40), INTENTOS_MAX);
  const generacionesMax = Math.min(Math.max(1, o.generacionesMax ?? 3), GENERACIONES_MAX);
  const sesion = `simpl-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;
  const carpetaSesion = path.join(stateDir(), 'pcbqa', 'simplificar', sesion);
  const carpetaIntentos = path.join(carpetaSesion, 'intentos');
  const bitacora: EventoSimplificar[] = [];
  const emitirYGuardar = (e: EventoSimplificar) => { bitacora.push(e); emitir(e); };

  try {
    const dir = dirCorrida(base.runId);
    const original = await readFile(path.join(dir, PCBQA_RUN_FILES.board), 'utf8');
    const leerOpcional = (f: string) => readFile(path.join(dir, f)).catch(() => null);
    const [proyecto, reglas] = await Promise.all([leerOpcional(PCBQA_RUN_FILES.project), leerOpcional(PCBQA_RUN_FILES.rules)]);
    const project: Archivo | null = proyecto ? { nombre: base.inputs.project?.name ?? 'board.kicad_pro', datos: proyecto } : null;
    const rules: Archivo | null = reglas ? { nombre: base.inputs.customRules?.name ?? 'board.kicad_dru', datos: reglas } : null;
    const metricasBase: Metricas | null = await leerMetricas(base.runId);

    // Paso 1: requisitos.
    const anatomia = leerAnatomia(original);
    const refs = new Set(anatomia.piezas.map((p) => p.referencia));
    const protegidas = new Set(o.protegidas.filter((r) => refs.has(r)));
    const candidatasIniciales = ordenarCandidatas(anatomia.piezas, protegidas);
    const requisitos = [
      `Deben sobrevivir ${protegidas.size} piezas elegidas por la persona.`,
      'Ningún camino de señal entre dos piezas protegidas puede cortarse.',
      'El DRC de KiCad, con las mismas reglas, no puede mostrar hallazgos nuevos (incluye pads sin unir).',
      'Métrica primaria: número de piezas. Secundaria: área del contorno.',
      'No se mide la función eléctrica: cada versión necesita un ensayo de banco o simulación antes de fabricarla.',
    ];
    emitirYGuardar({ tipo: 'inicio', sesion, base: { runId: base.runId, revisionId: base.revisionId }, piezas: anatomia.piezas.length, protegidas: protegidas.size, candidatas: candidatasIniciales.length, requisitos });
    await mkdir(carpetaIntentos, { recursive: true });

    let actual: Estado = { run: base, texto: original, piezas: anatomia.piezas };
    let padre: PcbQaRun = base;
    const vistos = new Set<string>([sha(original)]);
    const versiones: Version[] = [];
    const quitadas: ResumenSimplificar['quitadas'] = [];
    const ultimoRechazo = new Map<string, { resultado: ResultadoIntento; motivo: string }>();
    const descartadas = new Set<string>(); // no se pueden quitar en ninguna versión (bloqueadas, sin bloque)
    let intentos = 0;
    let parada = '';

    const medir = async (texto: string) => (await crearCorrida({
      board: { nombre: 'intento.kicad_pcb', datos: Buffer.from(texto, 'utf8') }, project, rules,
      projectId: base.projectId, revisionId: `${base.revisionId}-intento`.slice(0, 64), carpeta: carpetaIntentos,
    })).run;

    const guardarVersion = async (generacion: number, quitadasGen: string[], contorno: boolean) => {
      const sufijo = `${base.revisionId}-g${generacion}${contorno ? 'c' : ''}`.slice(0, 64);
      const revisionId = PCBQA_ID_PATTERN.test(sufijo) ? sufijo : `g${generacion}`;
      const descripcion = contorno
        ? `Generación ${generacion}: contorno ajustado al cobre que quedó.`
        : `Generación ${generacion}: se quitaron ${quitadasGen.length} piezas (${quitadasGen.join(', ')}).`;
      const cambio: { tipo: 'simplificacion'; sesion: string; generacion: number; cambios: Cambio[] } = {
        tipo: 'simplificacion', sesion, generacion,
        cambios: contorno ? [{ tipo: 'recortar_contorno', margenMm: o.margenContornoMm ?? 1 }] : quitadasGen.map((referencia) => ({ tipo: 'quitar_huella', referencia })),
      };
      const { run, metricas } = await crearCorrida({
        board: { nombre: `${revisionId}.kicad_pcb`, datos: Buffer.from(actual.texto, 'utf8') }, project, rules,
        projectId: base.projectId, revisionId, revisionLabel: `${base.revisionLabel} · simplificada g${generacion}${contorno ? ' · contorno' : ''}`.slice(0, 120),
        origen: { padreRunId: padre.runId, padreBoardHash: padre.boardHash, cambio, descripcion },
      });
      const comparacion = comparar(padre, run);
      await guardarComparacion(comparacion);
      const version: Version = { generacion, runId: run.runId, revisionId, quitadas: quitadasGen, piezas: actual.piezas.length, areaMm2: metricas?.areaMm2 ?? null, contorno };
      versiones.push(version);
      emitirYGuardar({ tipo: 'version', version, run, comparacion });
      padre = run;
      actual = { ...actual, run };
    };

    let generacion = 0;
    for (; generacion < generacionesMax; ) {
      if (senal?.aborted) { parada = 'Detenido por la persona.'; break; }
      generacion++;
      const candidatas = ordenarCandidatas(actual.piezas, protegidas).filter((p) => !descartadas.has(p.referencia));
      emitirYGuardar({ tipo: 'generacion', generacion, candidatas: candidatas.length, piezas: actual.piezas.length });
      if (!candidatas.length) { parada = 'No quedan candidatas: todo lo que queda está protegido o no se puede quitar.'; generacion--; break; }
      const quitadasGen: string[] = [];

      for (const [n, p] of candidatas.entries()) {
        if (senal?.aborted || intentos >= intentosMax) break;
        const registrar = (resultado: ResultadoIntento, motivo: string) => {
          if (resultado !== 'aceptada') ultimoRechazo.set(p.referencia, { resultado, motivo }); else ultimoRechazo.delete(p.referencia);
          emitirYGuardar({ tipo: 'intento', generacion, n, referencia: p.referencia, rol: p.nombreRol, riesgo: p.riesgo, resultado, motivo, siFalta: p.siFalta });
        };
        // Paso 4: el chequeo barato va antes del DRC.
        const cortes = cortaSenal(actual.piezas, p.referencia, protegidas);
        if (cortes.length) { registrar('corta_senal', `Cortaría el camino de señal entre ${cortes.slice(0, 3).map(([a, b]) => `${a} y ${b}`).join('; ')}.`); continue; }
        let texto: string;
        try { texto = aplicarCambio(actual.texto, { tipo: 'quitar_huella', referencia: p.referencia }).texto; } catch (e) {
          descartadas.add(p.referencia);
          registrar('no_aplica', e instanceof Error ? e.message : String(e));
          continue;
        }
        const h = sha(texto);
        if (vistos.has(h)) { registrar('repetida', 'Esta variante ya se midió.'); continue; }
        vistos.add(h);
        intentos++;
        const run = await medir(texto);
        const c = comparar(actual.run, run);
        if (!c.comparable) { registrar('error_motor', c.notComparableReasons.join(' ') || 'El motor no dio un resultado comparable.'); continue; }
        const nuevos = c.items.filter((i) => i.status === 'new');
        if (nuevos.length) {
          const porRegla = new Map<string, number>();
          for (const i of nuevos) porRegla.set(i.ruleCode, (porRegla.get(i.ruleCode) ?? 0) + 1);
          registrar('rechazada', `El DRC muestra ${nuevos.length} ${nuevos.length === 1 ? 'hallazgo nuevo' : 'hallazgos nuevos'}: ${[...porRegla].map(([r, k]) => `${nombreRegla(r)} ×${k}`).join(', ')}.`);
          continue;
        }
        // Paso 3: se acepta y pasa a ser la versión vigente.
        actual = { run, texto, piezas: actual.piezas.filter((x) => x.referencia !== p.referencia) };
        quitadasGen.push(p.referencia);
        quitadas.push({ referencia: p.referencia, rol: p.nombreRol, siFalta: p.siFalta, generacion });
        registrar('aceptada', `Sin hallazgos nuevos en el DRC. Quedan ${actual.piezas.length} piezas.`);
      }

      if (quitadasGen.length) await guardarVersion(generacion, quitadasGen, false);
      else generacion--;
      if (senal?.aborted) { parada = 'Detenido por la persona.'; break; }
      if (intentos >= intentosMax) { parada = `Se agotó el presupuesto de ${intentosMax} ensayos con DRC.`; break; }
      if (!quitadasGen.length) { parada = 'Una pasada completa no pudo quitar nada más sin empeorar el DRC o cortar una señal protegida.'; break; }
    }
    if (!parada) parada = `Llegó al tope de ${generacionesMax} generaciones.`;

    // Paso 3 sobre lo que queda: ajustar el contorno, si la persona lo pidió.
    if (o.margenContornoMm != null && !senal?.aborted) {
      try {
        const texto = aplicarCambio(actual.texto, { tipo: 'recortar_contorno', margenMm: o.margenContornoMm }).texto;
        const { run, metricas } = await crearCorrida({ board: { nombre: 'contorno.kicad_pcb', datos: Buffer.from(texto, 'utf8') }, project, rules, projectId: base.projectId, revisionId: `${base.revisionId}-intento`.slice(0, 64), carpeta: carpetaIntentos });
        const antes = (versiones.length ? versiones[versiones.length - 1].areaMm2 : metricasBase?.areaMm2) ?? null;
        const c = comparar(actual.run, run);
        const nuevos = c.comparable ? c.items.filter((i) => i.status === 'new').length : -1;
        if (nuevos === 0 && metricas?.areaMm2 != null && (antes === null || metricas.areaMm2 < antes)) {
          actual = { ...actual, run, texto };
          await guardarVersion(generacion + 1, [], true);
        } else {
          emitirYGuardar({ tipo: 'alto', motivo: nuevos !== 0 ? 'El contorno ajustado empeora el DRC: se conserva el contorno.' : 'El contorno ajustado no reduce el área: se conserva.' });
        }
      } catch (e) {
        emitirYGuardar({ tipo: 'alto', motivo: `No se ajustó el contorno: ${e instanceof Error ? e.message : String(e)}` });
      }
    }

    const ultima = versiones[versiones.length - 1];
    const resumen: ResumenSimplificar = {
      sesion,
      base: { runId: base.runId, piezas: anatomia.piezas.length, areaMm2: metricasBase?.areaMm2 ?? null },
      final: ultima ? { runId: ultima.runId, piezas: ultima.piezas, areaMm2: ultima.areaMm2 } : null,
      versiones, quitadas,
      rechazadas: [...ultimoRechazo].map(([referencia, r]) => ({ referencia, ...r })),
      intentos, parada,
    };
    emitirYGuardar({ tipo: 'alto', motivo: parada });
    emitirYGuardar({ tipo: 'fin', resumen });
    await writeFile(path.join(carpetaSesion, 'bitacora.json'), JSON.stringify(bitacora, null, 2)).catch(() => {});
    return resumen;
  } catch (e) {
    emitirYGuardar({ tipo: 'error', mensaje: e instanceof Error ? e.message : String(e) });
    throw e;
  } finally {
    await rm(carpetaIntentos, { recursive: true, force: true }).catch(() => {});
    ocupado = false;
  }
}
