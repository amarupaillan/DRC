/**
 * Agente autónomo: intenta resolver hallazgos solo, con el motor como juez.
 *
 * Bucle por pasos. En cada paso arma los cambios del planificador para los hallazgos que siguen
 * abiertos, aplica cada uno a una COPIA de la placa, corre el DRC real sobre la copia y la compara
 * con la revisión actual. Se queda con el cambio que resuelve más sin crear ningún hallazgo nuevo
 * (errores pesan 3, avisos 1). Si ninguno mejora, se detiene y dice por qué.
 *
 * - Los intentos se ejecutan en una carpeta aparte y se borran al terminar; solo el resultado final
 *   se guarda como revisión nueva, con la cadena de cambios en su `origen`.
 * - La placa original no cambia. Nada se da por aprobado: una persona revisa la revisión final.
 * - El agente no llama a un modelo de lenguaje: el planificador es determinista y el DRC decide.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PCBQA_ID_PATTERN, PCBQA_RUN_FILES, type PcbQaComparison, type PcbQaRun } from '@/contracts/pcbqa';
import { aplicarCambio, describirCambio, type Cambio } from '@/huecos/edicion/cambios';
import { dirCorrida } from '@/server/runs/almacen';
import { comparar, guardarComparacion } from '@/server/runs/comparar';
import { crearCorrida, type Archivo } from '@/server/runs/ejecutar';
import { stateDir } from '@/server/state';
import { enAlcance, nombreRegla, planearHallazgo, pistasPorUuid, type AccionRapida, type Alcance } from './acciones';

export const PASOS_MAX = 8;
export const INTENTOS_POR_PASO = 10;

export type Evento =
  | { tipo: 'inicio'; sesion: string; objetivo: number; alcance: Alcance; base: { runId: string; revisionId: string } }
  | { tipo: 'paso'; paso: number; abiertos: number; candidatos: number }
  | { tipo: 'intento'; paso: number; n: number; titulo: string; cambio: Cambio; resultado: 'mejora' | 'empeora' | 'igual' | 'no_aplica' | 'error_motor'; resueltos: number; nuevos: number; nota: string }
  | { tipo: 'aceptado'; paso: number; titulo: string; descripcion: string; resueltos: number; restantes: number }
  | { tipo: 'alto'; motivo: string }
  | { tipo: 'fin'; run: PcbQaRun | null; comparacion: PcbQaComparison | null; resumen: Resumen }
  | { tipo: 'error'; mensaje: string };

export interface Resumen {
  sesion: string;
  pasos: { titulo: string; descripcion: string; cambio: Cambio }[];
  objetivo: number;
  resueltos: number;
  restantes: number;
  intentos: number;
  motivoAlto: string;
}

const PESO = { error: 3, warning: 1 } as const;
const peso = (run: PcbQaRun, fp: string) => PESO[run.findings.find((f) => f.fingerprint === fp)?.severity ?? 'warning'];

interface Estado { run: PcbQaRun; texto: string }

let ocupado = false;
export const agenteOcupado = () => ocupado;

/**
 * Corre el agente sobre una corrida guardada. `emitir` recibe cada evento en orden.
 * Devuelve el resumen; la revisión final (si hubo pasos) queda guardada como corrida real.
 */
export async function resolverAutonomo(base: PcbQaRun, alcance: Alcance, opciones: { pasosMax?: number; emitir: (e: Evento) => void; senal?: AbortSignal }): Promise<Resumen> {
  if (ocupado) throw new Error('El agente ya está trabajando en otra revisión. Espera a que termine.');
  ocupado = true;
  const { emitir, senal } = opciones;
  const pasosMax = Math.min(Math.max(1, opciones.pasosMax ?? 5), PASOS_MAX);
  const sesion = `auto-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;
  const carpetaSesion = path.join(stateDir(), 'pcbqa', 'autonomo', sesion);
  const carpetaIntentos = path.join(carpetaSesion, 'intentos');
  const bitacora: Evento[] = [];
  const emitirYGuardar = (e: Evento) => { bitacora.push(e); emitir(e); };

  try {
    const dir = dirCorrida(base.runId);
    const original = await readFile(path.join(dir, PCBQA_RUN_FILES.board), 'utf8');
    const leerOpcional = (f: string) => readFile(path.join(dir, f)).catch(() => null);
    const [proyecto, reglas] = await Promise.all([leerOpcional(PCBQA_RUN_FILES.project), leerOpcional(PCBQA_RUN_FILES.rules)]);
    const project: Archivo | null = proyecto ? { nombre: base.inputs.project?.name ?? 'board.kicad_pro', datos: proyecto } : null;
    const rules: Archivo | null = reglas ? { nombre: base.inputs.customRules?.name ?? 'board.kicad_dru', datos: reglas } : null;

    const objetivo = new Set(enAlcance(base, alcance).map((f) => f.fingerprint));
    emitirYGuardar({ tipo: 'inicio', sesion, objetivo: objetivo.size, alcance, base: { runId: base.runId, revisionId: base.revisionId } });
    await mkdir(carpetaIntentos, { recursive: true });

    let actual: Estado = { run: base, texto: original };
    const pasos: Resumen['pasos'] = [];
    let intentos = 0;
    let motivoAlto = '';
    const abiertos = (r: PcbQaRun) => r.findings.filter((f) => objetivo.has(f.fingerprint) && !f.excluded);

    for (let paso = 1; paso <= pasosMax; paso++) {
      if (senal?.aborted) { motivoAlto = 'Detenido por la persona.'; break; }
      const vivos = abiertos(actual.run);
      if (!vivos.length) { motivoAlto = 'No quedan hallazgos abiertos en el alcance.'; break; }

      const pistas = pistasPorUuid(actual.texto);
      const vistos = new Set<string>();
      const candidatos: AccionRapida[] = [];
      for (const f of vivos) for (const a of planearHallazgo(f, actual.texto, pistas).acciones) {
        const clave = JSON.stringify(a.cambio);
        if (!vistos.has(clave)) { vistos.add(clave); candidatos.push(a); }
      }
      candidatos.sort((a, b) => ({ alta: 0, media: 1, baja: 2 })[a.confianza] - ({ alta: 0, media: 1, baja: 2 })[b.confianza]);
      const lote = candidatos.slice(0, INTENTOS_POR_PASO);
      emitirYGuardar({ tipo: 'paso', paso, abiertos: vivos.length, candidatos: lote.length });
      if (!lote.length) {
        const reglasSin = [...new Set(vivos.map((f) => nombreRegla(f.ruleCode)))].join(', ');
        motivoAlto = `El catálogo no tiene cambios para lo que queda (${reglasSin}). Eso se corrige en KiCad.`;
        break;
      }

      let mejor: { estado: Estado; accion: AccionRapida; descripcion: string; puntos: number; resueltos: number } | null = null;
      for (const [n, a] of lote.entries()) {
        if (senal?.aborted) break;
        intentos++;
        let texto: string, descripcion: string;
        try { ({ texto, descripcion } = aplicarCambio(actual.texto, a.cambio)); } catch (e) {
          emitirYGuardar({ tipo: 'intento', paso, n, titulo: a.titulo, cambio: a.cambio, resultado: 'no_aplica', resueltos: 0, nuevos: 0, nota: e instanceof Error ? e.message : String(e) });
          continue;
        }
        const { run } = await crearCorrida({
          board: { nombre: 'intento.kicad_pcb', datos: Buffer.from(texto, 'utf8') }, project, rules,
          projectId: base.projectId, revisionId: `${base.revisionId}-intento`.slice(0, 64), carpeta: carpetaIntentos,
        });
        const c = comparar(actual.run, run);
        if (!c.comparable) {
          emitirYGuardar({ tipo: 'intento', paso, n, titulo: a.titulo, cambio: a.cambio, resultado: 'error_motor', resueltos: 0, nuevos: 0, nota: c.notComparableReasons.join(' ') });
          continue;
        }
        const resueltos = c.items.filter((i) => i.status === 'resolved');
        const nuevos = c.items.filter((i) => i.status === 'new');
        const puntos = resueltos.reduce((s, i) => s + peso(actual.run, i.fingerprint), 0);
        const resultado = nuevos.length ? 'empeora' : puntos > 0 ? 'mejora' : 'igual';
        const nota = nuevos.length ? `Crea ${nuevos.map((i) => nombreRegla(i.ruleCode)).join(', ')}.` : resueltos.length ? `Resuelve ${resueltos.map((i) => nombreRegla(i.ruleCode)).join(', ')}.` : 'El DRC sigue igual.';
        emitirYGuardar({ tipo: 'intento', paso, n, titulo: a.titulo, cambio: a.cambio, resultado, resueltos: resueltos.length, nuevos: nuevos.length, nota });
        if (resultado === 'mejora' && (!mejor || puntos > mejor.puntos)) mejor = { estado: { run, texto }, accion: a, descripcion, puntos, resueltos: resueltos.length };
      }

      if (!mejor) { motivoAlto = senal?.aborted ? 'Detenido por la persona.' : 'Ningún cambio del catálogo resolvió algo sin crear un hallazgo nuevo.'; break; }
      actual = mejor.estado;
      pasos.push({ titulo: mejor.accion.titulo, descripcion: mejor.descripcion, cambio: mejor.accion.cambio });
      emitirYGuardar({ tipo: 'aceptado', paso, titulo: mejor.accion.titulo, descripcion: mejor.descripcion, resueltos: mejor.resueltos, restantes: abiertos(actual.run).length });
      if (paso === pasosMax) motivoAlto = `Llegó al tope de ${pasosMax} pasos.`;
    }

    const restantes = abiertos(actual.run).length;
    const resumen: Resumen = { sesion, pasos, objetivo: objetivo.size, resueltos: objetivo.size - restantes, restantes, intentos, motivoAlto: motivoAlto || 'Terminó.' };
    emitirYGuardar({ tipo: 'alto', motivo: resumen.motivoAlto });

    // Solo el resultado final se guarda como revisión real, medida de nuevo por el motor.
    let final: { run: PcbQaRun; comparacion: PcbQaComparison } | null = null;
    if (pasos.length) {
      const sufijo = `${base.revisionId}-agente`.slice(0, 64);
      const revisionId = PCBQA_ID_PATTERN.test(sufijo) ? sufijo : 'agente';
      const descripcion = `Agente autónomo, ${pasos.length} ${pasos.length === 1 ? 'cambio' : 'cambios'}: ${pasos.map((p) => describirCambio(p.cambio)).join('; ')}.`;
      const { run } = await crearCorrida({
        board: { nombre: `${revisionId}.kicad_pcb`, datos: Buffer.from(actual.texto, 'utf8') }, project, rules,
        projectId: base.projectId, revisionId, revisionLabel: `${base.revisionLabel} · agente`.slice(0, 120),
        origen: { padreRunId: base.runId, padreBoardHash: base.boardHash, cambio: { tipo: 'agente_autonomo', sesion, pasos: pasos.map((p) => p.cambio) }, descripcion },
      });
      const comparacion = comparar(base, run);
      await guardarComparacion(comparacion);
      final = { run, comparacion };
    }
    emitirYGuardar({ tipo: 'fin', run: final?.run ?? null, comparacion: final?.comparacion ?? null, resumen });
    await writeFile(path.join(carpetaSesion, 'bitacora.json'), JSON.stringify(bitacora, null, 2)).catch(() => {});
    return resumen;
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : String(e);
    emitirYGuardar({ tipo: 'error', mensaje });
    throw e;
  } finally {
    await rm(carpetaIntentos, { recursive: true, force: true }).catch(() => {});
    ocupado = false;
  }
}
