/**
 * Hueco 2 (Reglas): comprueba que KiCad cargó el `.kicad_dru` antes de dar por bueno un DRC (issue #29).
 *
 * KiCad 10.0.8 descarta el archivo entero, sin aviso ni código de salida, si una sola regla no se entiende:
 * una errata en el nombre de una restricción, una unidad desconocida, un paréntesis de más o una condición inválida.
 * El DRC sigue con sus reglas por defecto y puede devolver «sin hallazgos» con una infracción real.
 *
 * El motor decide si cargó las reglas: se agrega al final una regla canario que siempre falla sobre una placa
 * fija de dos pistas a 0,10 mm, y se corre `kicad-cli` sobre esa placa. Si el canario no aparece, el archivo no cargó.
 * Para decir qué regla falla, se prueba cada regla sola con el canario. El análisis de texto solo sugiere la causa.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PCBQA_DRC_ARGV, PCBQA_RUN_FILES } from '@/contracts/pcbqa';
import { kicadEnv } from '@/server/kicad/locate';

const CANARIO = 'pcbqa_canario';
const REGLA_CANARIO = `(rule "${CANARIO}"\n  (constraint clearance (min 5mm)))`;
const TIMEOUT_MS = 30_000;
const MAX_REGLAS_A_PROBAR = 30;

/** Placa A de la sonda KiCad 10.0.8 (pcbqa/examples/kicad-10.0.8-sonda/A): SIG_A y SIG_B a 0,10 mm. */
const PLACA_SONDA = `(kicad_pcb (version 20240108) (generator "pcbnew") (generator_version "8.0")
  (general (thickness 1.6))
  (paper "A4")
  (layers
    (0 "F.Cu" signal)
    (31 "B.Cu" signal)
    (44 "Edge.Cuts" user)
  )
  (setup (pad_to_mask_clearance 0))
  (net 0 "")
  (net 1 "SIG_A")
  (net 2 "SIG_B")
  (gr_rect (start 100 50) (end 130 80) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts") (uuid "11111111-1111-4111-8111-111111111111"))
  (segment (start 105 60) (end 125 60) (width 0.25) (layer "F.Cu") (net 1) (uuid "22222222-2222-4222-8222-222222222222"))
  (segment (start 105 60.35) (end 125 60.35) (width 0.25) (layer "F.Cu") (net 2) (uuid "33333333-3333-4333-8333-333333333333"))
)
`;

/** Restricciones del lenguaje de reglas de KiCad 10. Solo sirven para sugerir la causa; el motor decide. */
const RESTRICCIONES = new Set([
  'annular_width', 'assertion', 'bridged_mask', 'clearance', 'connection_width', 'courtyard_clearance', 'creepage',
  'diff_pair_gap', 'diff_pair_uncoupled', 'disallow', 'edge_clearance', 'hole_clearance', 'hole_size', 'hole_to_hole',
  'length', 'min_resolved_spokes', 'physical_clearance', 'physical_hole_clearance', 'silk_clearance', 'skew',
  'solder_mask_expansion', 'solder_paste_abs_margin', 'solder_paste_rel_margin', 'text_height', 'text_thickness',
  'thermal_relief_gap', 'thermal_spoke_width', 'track_angle', 'track_segment_length', 'track_width', 'via_count',
  'via_dangling', 'via_diameter', 'zone_connection',
]);

export type VerificacionReglas =
  | { estado: 'cargadas'; reglas: number }
  | { estado: 'no_cargadas'; reglas: number; reglasQueFallan: string[]; pistas: string[]; mensaje: string }
  | { estado: 'sin_verificar'; mensaje: string };

/** Bloques de primer nivel del archivo, respetando cadenas entre comillas. `null` si los paréntesis no cierran. */
export function bloquesDru(texto: string): string[] | null {
  const bloques: string[] = [];
  let nivel = 0, inicio = -1, enCadena = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (enCadena) {
      if (c === '\\') i++;
      else if (c === '"') enCadena = false;
      continue;
    }
    if (c === '"') enCadena = true;
    else if (c === '#' && nivel === 0) { const fin = texto.indexOf('\n', i); i = fin < 0 ? texto.length : fin; }
    else if (c === '(') { if (nivel === 0) inicio = i; nivel++; }
    else if (c === ')') {
      nivel--;
      if (nivel < 0) return null;
      if (nivel === 0) bloques.push(texto.slice(inicio, i + 1));
    }
  }
  return nivel === 0 && !enCadena ? bloques : null;
}

const nombreRegla = (bloque: string) => /^\(\s*rule\s+(?:"((?:[^"\\]|\\.)*)"|([^\s()]+))/.exec(bloque)?.slice(1).find(Boolean) ?? null;

/** Pistas legibles sobre lo que KiCad pudo no entender. No deciden nada por sí solas. */
export function pistasDru(texto: string): string[] {
  const pistas: string[] = [];
  const bloques = bloquesDru(texto);
  if (!bloques) return ['Los paréntesis o las comillas no cierran.'];
  if (!bloques.some((b) => /^\(\s*version\s+\d+\s*\)$/.test(b))) pistas.push('Falta la línea «(version 1)» al inicio.');
  // KiCad 10.0.8 descarta el archivo entero si un comentario «#» va en la misma línea tras un «)».
  // Medido con el canario el 2026-12-06 sobre knowledge/interfaces/plantillas/interfaces.kicad_dru.
  const conComentario = texto.split('\n').filter((l) => /\)\s*#/.test(l.replace(/"(?:[^"\\]|\\.)*"/g, '""'))).length;
  if (conComentario) pistas.push(`${conComentario} ${conComentario === 1 ? 'línea tiene' : 'líneas tienen'} un comentario «#» después de «)». KiCad 10 no lo acepta: pon el comentario en su propia línea.`);
  for (const b of bloques) {
    const regla = nombreRegla(b);
    if (!regla) continue;
    for (const m of b.matchAll(/\(\s*constraint\s+([^\s()]+)/g)) {
      if (!RESTRICCIONES.has(m[1])) pistas.push(`En la regla «${regla}», «${m[1]}» no es una restricción de KiCad.`);
    }
  }
  return pistas;
}

function correr(bin: string, cwd: string): Promise<{ ok: boolean; mensaje: string }> {
  return new Promise((resolve) => {
    execFile(/* turbopackIgnore: true */ bin, [...PCBQA_DRC_ARGV], { cwd, timeout: TIMEOUT_MS, maxBuffer: 1024 * 1024, env: kicadEnv(), windowsHide: true },
      (err) => {
        const e = err as (Error & { code?: unknown; killed?: boolean }) | null;
        // 5 = hay infracciones (--exit-code-violations): es lo esperado con el canario.
        if (!e || e.code === 5) resolve({ ok: true, mensaje: '' });
        else resolve({ ok: false, mensaje: e.killed ? 'kicad-cli no terminó a tiempo.' : `kicad-cli salió con código ${String(e.code)}.` });
      });
  });
}

/** `true` si el motor aplicó la regla canario agregada al final de `dru`. */
async function canarioAplicado(bin: string, dir: string, dru: string): Promise<boolean | string> {
  await writeFile(path.join(dir, PCBQA_RUN_FILES.board), PLACA_SONDA);
  await writeFile(path.join(dir, PCBQA_RUN_FILES.rules), `${dru.trimEnd()}\n${REGLA_CANARIO}\n`);
  await rm(path.join(dir, PCBQA_RUN_FILES.drcReport), { force: true });
  const r = await correr(bin, dir);
  if (!r.ok) return r.mensaje;
  try {
    const reporte = JSON.parse(await readFile(path.join(dir, PCBQA_RUN_FILES.drcReport), 'utf8')) as { violations?: { description?: unknown }[] };
    // El texto viene en el idioma del sistema, pero el nombre de la regla va entre comillas simples tal cual.
    return (reporte.violations ?? []).some((v) => typeof v.description === 'string' && v.description.includes(`'${CANARIO}'`));
  } catch {
    return 'kicad-cli no dejó un reporte legible.';
  }
}

const cache = new Map<string, VerificacionReglas>();

/** Comprueba con el motor que `dru` se carga. Se recuerda por ejecutable, versión y contenido. */
export async function verificarReglas(bin: string, version: string, dru: Buffer): Promise<VerificacionReglas> {
  const clave = `${bin}|${version}|${createHash('sha256').update(dru).digest('hex')}`;
  const previa = cache.get(clave);
  if (previa) return previa;

  const texto = dru.toString('utf8');
  const bloques = bloquesDru(texto);
  const reglas = bloques?.filter((b) => nombreRegla(b)) ?? [];
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-reglas-'));
  let v: VerificacionReglas;
  try {
    const todo = await canarioAplicado(bin, dir, texto);
    if (typeof todo === 'string') v = { estado: 'sin_verificar', mensaje: `No se pudo comprobar que KiCad cargara las reglas: ${todo}` };
    else if (todo) v = { estado: 'cargadas', reglas: reglas.length };
    else {
      const version = bloques?.find((b) => /^\(\s*version\b/.test(b)) ?? '(version 1)';
      const fallan: string[] = [];
      if (bloques) {
        for (const b of reglas.slice(0, MAX_REGLAS_A_PROBAR)) {
          const sola = await canarioAplicado(bin, dir, `${version}\n${b}`);
          if (sola === false) fallan.push(nombreRegla(b)!);
        }
      }
      const pistas = pistasDru(texto);
      const partes = [`KiCad no cargó las reglas de ${PCBQA_RUN_FILES.rules}: las descartó enteras y habría usado sus reglas por defecto, así que el DRC no se ejecutó.`];
      if (fallan.length) partes.push(`Reglas que KiCad no entiende: ${fallan.map((n) => `«${n}»`).join(', ')}.`);
      if (pistas.length) partes.push(`Posible causa: ${pistas.join(' ')}`);
      partes.push('Corrige el archivo y vuelve a evaluar.');
      v = { estado: 'no_cargadas', reglas: reglas.length, reglasQueFallan: fallan, pistas, mensaje: partes.join(' ') };
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  if (v.estado !== 'sin_verificar') cache.set(clave, v);
  return v;
}
