import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const PI4_FILE = 'references/raspberry-pi/pi4-boardview/1.4/pi4_rev_1.4.kicad_pcb';
export const REVISION_PI4 = /^[a-f0-9]{64}$/;
const directorio = () => path.join(process.cwd(), '.pcbqa-state', 'demo-pi4');

export function leerPi4(revision?: string | null) {
  if (!revision) return readFileSync(path.join(process.cwd(), 'pcbqa', PI4_FILE), 'utf8');
  if (!REVISION_PI4.test(revision)) throw new Error('Revisión inválida.');
  return readFileSync(path.join(directorio(), revision, 'placa.kicad_pcb'), 'utf8');
}

export function moverPiezaPi4(ref: string, x: number, y: number) {
  const original = leerPi4();
  // Boardview 1.4 uses tabs for top-level footprints and their direct properties.
  const bloques = original.split(/(?=\n\t\(footprint\s)/);
  const coincidencias = bloques.filter((bloque) => {
    return bloque.match(/\n\t\t\(property "Reference" "([^"]+)"/)?.[1] === ref;
  });
  if (coincidencias.length !== 1) throw new Error('Referencia inexistente o ambigua.');
  const bloque = coincidencias[0];
  const posicion = /(\n\t\t\(at )(-?[\d.]+) (-?[\d.]+)(?=[ )])/;
  const at = bloque.match(posicion);
  if (!at) throw new Error('No se encontró la posición de la pieza.');
  const texto = bloques.map((actual) => actual === bloque
    ? actual.replace(posicion, (_todo, prefijo: string) => prefijo + x + ' ' + y)
    : actual).join('');
  const revision = createHash('sha256').update(texto).digest('hex');
  const dir = path.join(directorio(), revision);
  mkdirSync(dir, { recursive: true });
  const temporal = path.join(dir, randomUUID() + '.tmp');
  try {
    writeFileSync(temporal, texto, { flag: 'wx' });
    renameSync(temporal, path.join(dir, 'placa.kicad_pcb'));
  } finally {
    rmSync(temporal, { force: true });
  }
  return { revision, ref, antes: { x: Number(at[2]), y: Number(at[3]) }, despues: { x, y }, drc: 'not_executed' as const };
}
