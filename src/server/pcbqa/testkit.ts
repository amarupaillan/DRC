/** Utilidades de prueba: rutas de la sonda real de KiCad 10.0.8 y carpeta de estado temporal. */
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const SONDA = path.join(process.cwd(), 'pcbqa', 'examples', 'kicad-10.0.8-sonda');
export const sondaFile = (rev: 'A' | 'B' | 'invalido', name: string) => readFile(path.join(SONDA, rev, name));
export const tempDir = (tag: string) => mkdtemp(path.join(os.tmpdir(), `pcbqa-${tag}-`));
