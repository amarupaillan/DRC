/**
 * Datos para los tests del carril Panel. Los hallazgos de la sonda se arman a mano desde el reporte
 * real de KiCad 10.0.8 (`pcbqa/examples/kicad-10.0.8-sonda/A/drc.json`) mientras Motores no ofrezca
 * su normalizador; solo para tests, nunca para la interfaz.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { PcbQaFinding, PcbQaRun } from '@/contracts/pcbqa';
import { loadExamples } from '@/server/examples';

interface ItemCrudo { description: string; pos?: { x: number; y: number }; uuid?: string }
interface ViolacionCruda { type: string; severity: string; description: string; items: ItemCrudo[] }

export async function corridaDeEjemplo(): Promise<PcbQaRun> {
  const ex = await loadExamples();
  const run = ex.runs.find((r) => r.result === 'findings');
  if (!run) throw new Error('Los ejemplos no traen una corrida con hallazgos.');
  return run;
}

export async function corridaDeLaSonda(): Promise<PcbQaRun> {
  const base = await corridaDeEjemplo();
  const reporte = JSON.parse(readFileSync(path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda/A/drc.json'), 'utf8')) as { violations: ViolacionCruda[] };
  const findings: PcbQaFinding[] = reporte.violations.map((v, i) => ({
    findingId: `violations/${i}`,
    fingerprint: `prueba-${i}`,
    section: 'violations',
    ruleCode: v.type,
    severity: v.severity === 'error' ? 'error' : 'warning',
    engineSeverity: v.severity,
    message: v.description,
    items: v.items.map((it) => ({ description: it.description, uuid: it.uuid ?? null, position: it.pos ? { ...it.pos, units: 'mm' as const } : null })),
    location: v.items[0]?.pos ? { ...v.items[0].pos, units: 'mm' as const } : null,
    references: [],
    excluded: false,
    evidence: { reportName: 'drc.json', jsonPointer: `/violations/${i}`, raw: v },
    proposal: null,
    verification: { status: 'pending', verifiedByRunId: null },
  }));
  return { ...base, runId: 'prueba-sonda-a', findings };
}
