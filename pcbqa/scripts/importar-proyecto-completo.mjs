#!/usr/bin/env node
/** Importación local explícita; no es una ruta HTTP ni acepta código del modelo. Node 24+. */
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { copiarProyectoCanonico, proyectoZip, sha256 } from './proyecto-canonico.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
registerHooks({ resolve(specifier, context, next) {
  let base = specifier.startsWith('@/') ? path.join(repo, 'src', specifier.slice(2)) : null;
  if (!base && /^(?:\.\/|\.\.\/)/.test(specifier) && context.parentURL?.startsWith('file:')) base = fileURLToPath(new URL(specifier, context.parentURL));
  if (base) for (const ext of ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts']) if (existsSync(base + ext)) return next(pathToFileURL(base + ext).href, (base + ext).endsWith('.json') ? { ...context, importAttributes: { type: 'json' } } : context);
  return next(specifier, context);
} });

async function main() {
  const [entrada, projectId, revisionLabel, ...opciones] = process.argv.slice(2);
  if (!entrada || !projectId || !revisionLabel || opciones.length % 2) throw Error('Uso: node pcbqa/scripts/importar-proyecto-completo.mjs PROYECTO.kicad_pro PROJECT_ID ETIQUETA [--padre-run RUN_ID] [--atribucion ARCHIVO] [--evidencia ARCHIVO.json]');
  const opcionesMap = new Map();
  for (let i = 0; i < opciones.length; i += 2) { if (!['--padre-run', '--atribucion', '--evidencia'].includes(opciones[i]) || opcionesMap.has(opciones[i]) || !opciones[i + 1]) throw Error('Opción inválida o repetida.'); opcionesMap.set(opciones[i], opciones[i + 1]); }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(projectId) || revisionLabel.length > 160) throw Error('Identidad o etiqueta fuera del contrato.');
  const [{ stateDir }, { correrMotorProducto }, { congelarReglas }, { leerCorrida }, { PcbQaRun }] = await Promise.all([import('../../src/server/state.ts'), import('../../src/huecos/agente/diseno/producto/motor.ts'), import('../../src/server/runs/ejecutar.ts'), import('../../src/server/runs/almacen.ts'), import('../../src/contracts/pcbqa.ts')]);
  const padreId = opcionesMap.get('--padre-run'), padre = padreId ? await leerCorrida(padreId) : null;
  if (padreId && (!padre || padre.projectId !== projectId || padre.checkType !== 'pcb_drc')) throw Error('La revisión padre no corresponde a este proyecto.');
  const revisionId = randomUUID(), almacen = path.join(stateDir(), 'proyectos-importados'); await mkdir(almacen, { recursive: true });
  const destino = path.join(almacen, revisionId), fuente = await copiarProyectoCanonico(path.resolve(entrada), destino), cad = path.join(destino, 'cad');
  for (const opcion of ['--atribucion', '--evidencia']) if (opcionesMap.has(opcion)) {
    const nombre = opcion === '--atribucion' ? 'ATRIBUCION-IMPORTACION.txt' : path.basename(opcionesMap.get(opcion));
    if (opcion === '--evidencia' && !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}\.json$/.test(nombre)) throw Error('La evidencia debe tener un nombre de archivo JSON simple.');
    const bytes = await readFile(path.resolve(opcionesMap.get(opcion))); if (bytes.length > 1024 * 1024) throw Error('La atribución o evidencia supera 1 MiB.');
    await writeFile(path.join(cad, nombre), bytes, { flag: 'wx' }); fuente.canonicos.push({ nombre, sha256: sha256(bytes), bytes: bytes.length });
  }
  await writeFile(path.join(destino, 'manifiesto.json'), JSON.stringify(fuente, null, 2));
  const pcb = await readFile(path.join(cad, 'board.kicad_pcb')), pro = await readFile(path.join(cad, 'board.kicad_pro')), dru = await readFile(path.join(cad, 'board.kicad_dru')).catch(() => null);
  const boardHash = sha256(pcb), rulesHash = congelarReglas(pcb.toString(), pro, dru).rulesHash;
  const identidad = { sesionId: projectId, id: revisionId, boardHash, rulesHash, isSampleData: false };
  const corridas = [];
  for (const tipo of ['paridad', 'erc']) {
    const resultado = await correrMotorProducto(cad, identidad, tipo);
    const run = PcbQaRun.parse({ ...resultado.run, revisionLabel });
    const manifiestoBytes = await readFile(path.join(resultado.dir, 'entradas-proyecto.json'));
    const metadata = { version: 'pcbqa.importacion-proyecto.v1', projectId, revisionId, boardHash, rulesHash, manifiestoSha256: sha256(manifiestoBytes), fuenteCanonicaId: revisionId, modeloCanonico: true, isSampleData: false, descripcion: revisionLabel, padreRunId: padre?.runId ?? null, padreBoardHash: padre?.boardHash ?? null, creada: new Date().toISOString() };
    await writeFile(path.join(resultado.dir, 'run.json'), JSON.stringify(run, null, 2));
    await writeFile(path.join(resultado.dir, 'importacion-proyecto.json'), JSON.stringify(metadata, null, 2), { flag: 'wx' });
    if (padre && tipo === 'paridad') await writeFile(path.join(resultado.dir, 'origen.json'), JSON.stringify({ padreRunId: padre.runId, padreBoardHash: padre.boardHash, cambio: { tipo: 'proyecto_importado_candidato', revisionId, manifiestoSha256: metadata.manifiestoSha256 }, descripcion: revisionLabel }, null, 2), { flag: 'wx' });
    corridas.push({ tipo, runId: run.runId, result: run.result, findings: ['findings', 'no_findings'].includes(run.result) ? run.findings.length : null, error: run.toolError?.message ?? null });
  }
  for (const f of fuente.originales) if (sha256(await readFile(path.join(fuente.origen, f.nombre))) !== f.sha256) throw Error('El proyecto fuente cambió durante la importación; revisar evidencia.');
  const resultado = { projectId, revisionId, revisionLabel, boardHash, rulesHash, directorio: destino, originalesIntactos: true, transformaciones: fuente.transformaciones, corridas, agentes: `/pcbqa/agentes?runId=${corridas[0].runId}&modo=testear`, visor: `/pcbqa?revision=${corridas[0].runId}` };
  await writeFile(path.join(destino, 'importacion.json'), JSON.stringify(resultado, null, 2), { flag: 'wx' });
  const archivosZip = await Promise.all(fuente.canonicos.map(async f => { const bytes = await readFile(path.join(cad, f.nombre)); if (sha256(bytes) !== f.sha256) throw Error('Un archivo canónico cambió después de comprobarlo.'); return { nombre: f.nombre, bytes }; }));
  archivosZip.push({ nombre: 'PCBQA-manifiesto.json', bytes: Buffer.from(JSON.stringify(fuente, null, 2)) }, { nombre: 'PCBQA-importacion.json', bytes: Buffer.from(JSON.stringify(resultado, null, 2)) });
  await writeFile(path.join(destino, 'proyecto-completo.zip'), proyectoZip(archivosZip), { flag: 'wx' });
  process.stdout.write(JSON.stringify(resultado, null, 2) + '\n');
}
main().catch(e => { process.stderr.write((e instanceof Error ? e.message : String(e)) + '\n'); process.exitCode = 1; });
