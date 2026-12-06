import type { PcbQaFinding } from '@/contracts/pcbqa';

export type SeveridadMotor = 'error' | 'warning' | 'exclusion' | 'unknown';
export function severidadMotor(f: Pick<PcbQaFinding, 'engineSeverity' | 'excluded'>): SeveridadMotor {
  const severity = f.engineSeverity.toLowerCase();
  if (f.excluded || severity === 'exclusion') return 'exclusion';
  return severity === 'error' || severity === 'warning' ? severity : 'unknown';
}
export function contarSeveridades(findings: readonly Pick<PcbQaFinding, 'engineSeverity' | 'excluded'>[]) {
  const counts = { errores: 0, avisos: 0, exclusiones: 0, desconocidos: 0, total: findings.length };
  for (const f of findings) {
    const severity = severidadMotor(f);
    if (severity === 'error') counts.errores++;
    else if (severity === 'warning') counts.avisos++;
    else if (severity === 'exclusion') counts.exclusiones++;
    else counts.desconocidos++;
  }
  return counts;
}
