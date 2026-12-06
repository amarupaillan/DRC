/** Orquestación de un ensayo en copia; el modelo nunca accede a estos archivos. */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { RevisionProducto } from '@/huecos/contexto/construccion';
import { correrMotorProducto } from '@/huecos/agente/diseno/producto/motor';
import { crearCorrida } from '@/server/runs/ejecutar';
import { leerCorrida, dirCorrida, runIdValido } from '@/server/runs/almacen';
import { comparar, guardarComparacion } from '@/server/runs/comparar';
import { stateDir } from '@/server/state';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
export async function repetirEnsayoPCB(runId: string, boardHash: string) {
  if (!runIdValido(runId)) throw Error('Corrida inválida.');
  const base = await leerCorrida(runId);
  if (!base || base.boardHash !== boardHash || base.checkType !== 'pcb_drc') throw Error('Selecciona la revisión PCB correcta y su hash actual.');
  const dir = dirCorrida(runId);
  const leer = async (name: string, expected: { sha256: string } | null) => {
    if (!expected) return null;
    const b = await readFile(path.join(dir, name));
    if (sha(b) !== expected.sha256) throw Error('Cambió un archivo de la revisión. No se ejecuta el ensayo.');
    return b;
  };
  const [board, project, rules] = await Promise.all([leer(PCBQA_RUN_FILES.board, base.inputs.board), leer(PCBQA_RUN_FILES.project, base.inputs.project), leer(PCBQA_RUN_FILES.rules, base.inputs.customRules)]);
  if (!board) throw Error('Falta el PCB de esta revisión.');
  let producto: RevisionProducto | null = null;
  if (z.string().uuid().safeParse(base.revisionId).success) {
    const raw = await readFile(path.join(stateDir(), 'productos', base.revisionId, 'revision.json'), 'utf8').catch(() => null);
    if (raw) {
      producto = RevisionProducto.parse(JSON.parse(raw));
      if (producto.id !== base.revisionId || producto.sesionId !== base.projectId || producto.boardHash !== base.boardHash || producto.rulesHash !== base.rulesHash) throw Error('El producto y la corrida no pertenecen a la misma revisión.');
      for (const f of producto.archivos) {
        if (path.isAbsolute(f.nombre) || f.nombre.split(/[\\/]/).includes('..')) throw Error('Manifiesto de producto inválido.');
        const bytes = await readFile(path.join(stateDir(), 'productos', producto.id, 'cad', f.nombre));
        if (sha(bytes) !== f.sha256) throw Error('Un archivo del proyecto cambió. No se ejecuta el ensayo.');
      }
    }
  }
  const out = producto
    ? await correrMotorProducto(path.join(stateDir(), 'productos', producto.id, 'cad'), producto, 'drc')
    : await crearCorrida({ board: { nombre: 'board.kicad_pcb', datos: board }, project: project ? { nombre: 'board.kicad_pro', datos: project } : null, rules: rules ? { nombre: 'board.kicad_dru', datos: rules } : null, projectId: base.projectId, revisionId: base.revisionId, revisionLabel: base.revisionLabel });
  // El adaptador ejecutó sobre otra carpeta. Comprobar también las fuentes después del motor.
  await Promise.all([leer(PCBQA_RUN_FILES.board, base.inputs.board), leer(PCBQA_RUN_FILES.project, base.inputs.project), leer(PCBQA_RUN_FILES.rules, base.inputs.customRules)]);
  if (producto) for (const f of producto.archivos) {
    const bytes = await readFile(path.join(stateDir(), 'productos', producto.id, 'cad', f.nombre));
    if (sha(bytes) !== f.sha256) throw Error('Cambió el proyecto fuente durante la comprobación. La nueva corrida necesita revisión.');
  }
  const notChecked = [...new Set([...base.coverage.notChecked, ...out.run.coverage.notChecked, 'Repetición de DRC: no ejecuta ERC, paridad ni pruebas eléctricas.', ...(!producto ? ['Solo se transportan PCB, proyecto y reglas disponibles. No se copiaron esquema ni bibliotecas locales.'] : [])])];
  const run = { ...out.run, isSampleData: base.isSampleData, coverage: { ...out.run.coverage, notChecked } };
  await writeFile(path.join(out.dir, 'run.json'), JSON.stringify(run, null, 2));
  await writeFile(path.join(out.dir, 'ensayo-origen.json'), JSON.stringify({ baseRunId: runId, boardHash, transporte: producto ? 'proyecto_completo' : 'pcb_pro_reglas', creado: new Date().toISOString() }, null, 2));
  const comparacion = comparar(base, run); await guardarComparacion(comparacion);
  return { run, comparacion, transporte: producto ? 'proyecto_completo' : 'pcb_pro_reglas', notChecked };
}
