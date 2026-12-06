/**
 * Sonda del hueco 10, Conocimiento.
 * `conectado`: la biblioteca carga, y para al menos un `ruleCode` de un hallazgo real devuelve fichas, todas con fuente.
 * Hallazgos reales: primero las corridas que guardó el servidor; si no hay, el reporte real de kicad-cli 10.0.8
 * de la sonda (`pcbqa/examples/kicad-10.0.8-sonda/A/drc.json`), que no está escrito a mano.
 * `error`: la biblioteca no carga, devuelve una ficha sin fuente o no aplica a ningún hallazgo real.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { HuecoEstado, Sonda } from '@/contracts/huecos';
import { leerCorridasReales } from '@/huecos/panel/corridasReales';
import { estadoBiblioteca, fichasParaHallazgo, tieneFuente } from './fichas';

const REPORTE_SONDA = 'pcbqa/examples/kicad-10.0.8-sonda/A/drc.json';

interface Prueba {
  ruleCode: string;
  message: string;
}

export const sonda: Sonda = async () => {
  let bib;
  try {
    bib = estadoBiblioteca();
  } catch (e) {
    return { tipo: 'error', detalle: `No carga la biblioteca knowledge/: ${(e as Error).message}` };
  }
  if (bib.fichas === 0) return { tipo: 'error', detalle: `No carga la biblioteca: ${bib.errores[0] ?? 'knowledge/ no tiene fichas.'}` };
  const cifras = `${bib.conFuente} fichas con fuente de ${bib.fichas}`;
  const avisoErrores = bib.errores.length ? ` ${bib.errores.length} archivos de knowledge/ no se pudieron leer.` : '';

  // 1) Corridas reales del servidor.
  let reales: Prueba[] = [];
  let nCorridas = 0;
  let avisoCorridas = '';
  try {
    const corridas = await leerCorridasReales();
    nCorridas = corridas.length;
    reales = corridas.flatMap((r) => r.findings.map((f) => ({ ruleCode: f.ruleCode, message: f.message })));
  } catch (e) {
    avisoCorridas = ` No se pudieron leer las corridas del servidor (${(e as Error).message}).`;
  }
  if (reales.length) {
    const r = probar(reales);
    if (r.sinFuente) return errorSinFuente(r.sinFuente);
    if (r.conFichas.length) {
      return { tipo: 'conectado', detalle: `${cifras}; aplica fichas a ${lista(r.conFichas)} de ${nCorridas} ${nCorridas === 1 ? 'corrida real' : 'corridas reales'}${r.sinFichas.length ? `; sin ficha: ${lista(r.sinFichas)}` : ''}.${avisoErrores}` };
    }
  }

  // 2) Sin corridas reales con ficha: el reporte real de kicad-cli de la sonda.
  let deSonda: Prueba[];
  try {
    const reporte = JSON.parse(readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), REPORTE_SONDA), 'utf8')) as {
      violations?: { type: string; description: string }[];
      unconnected_items?: { type: string; description: string }[];
    };
    deSonda = [...(reporte.violations ?? []), ...(reporte.unconnected_items ?? [])].map((v) => ({ ruleCode: v.type, message: v.description }));
  } catch (e) {
    return { tipo: 'error', detalle: `${cifras}, pero no hay hallazgos reales para probarla: ${REPORTE_SONDA} no se pudo leer (${(e as Error).message}).${avisoCorridas}` };
  }
  const r = probar(deSonda);
  if (r.sinFuente) return errorSinFuente(r.sinFuente);
  const previo = reales.length
    ? `las ${nCorridas} corridas reales no tienen ficha (${lista(unicos(reales.map((x) => x.ruleCode)))}); `
    : 'aún no hay corridas reales; ';
  if (!r.conFichas.length) {
    return { tipo: 'error', detalle: `${cifras}, pero ninguna aplica a ${lista(unicos(deSonda.map((x) => x.ruleCode)))} de la sonda real de KiCad 10.0.8; ${previo.replace(/; $/, '')}.${avisoCorridas}` };
  }
  return {
    tipo: 'conectado',
    detalle: `${cifras}; ${previo}aplica fichas a ${lista(r.conFichas)} de la sonda real de KiCad 10.0.8 (${REPORTE_SONDA}).${avisoErrores}${avisoCorridas}`,
  };
};

function probar(hallazgos: Prueba[]): { conFichas: string[]; sinFichas: string[]; sinFuente: string | null } {
  const conFichas: string[] = [];
  const sinFichas: string[] = [];
  const vistos = new Set<string>();
  for (const h of hallazgos) {
    if (vistos.has(h.ruleCode)) continue;
    vistos.add(h.ruleCode);
    const fichas = fichasParaHallazgo(h);
    const mala = fichas.find((f) => !tieneFuente(f));
    if (mala) return { conFichas, sinFichas, sinFuente: `${mala.id} (para ${h.ruleCode})` };
    (fichas.length ? conFichas : sinFichas).push(h.ruleCode);
  }
  return { conFichas, sinFichas, sinFuente: null };
}

function errorSinFuente(cual: string): HuecoEstado {
  return { tipo: 'error', detalle: `La búsqueda devolvió una ficha sin fuente: ${cual}.` };
}

function unicos(xs: string[]): string[] {
  return [...new Set(xs)];
}

function lista(xs: string[]): string {
  const v = xs.slice(0, 4);
  const resto = xs.length - v.length;
  const base = v.length <= 1 ? v.join('') : `${v.slice(0, -1).join(', ')} y ${v[v.length - 1]}`;
  return resto > 0 ? `${v.join(', ')} y ${resto} más` : base;
}
