// Paquete de contexto: lo que se le entrega al modelo (como contexto o como ejemplos de entrenamiento).
import type { Finding, StepResult } from './engine';
import { summarize, type Board } from './kicad';
import type { RuleLayer } from './rules';
import { baseSolution } from './solutions';

export type Verdict = 'confirmado' | 'falso_positivo';
export interface Feedback {
  verdict?: Verdict;
  note?: string;
  /** Respuesta del modelo a /solve, si se pidió. */
  modelSolution?: string;
}
export interface UserContext {
  boardType: string;
  fabricator: string;
  notes: string;
}

export function buildBundle(board: Board | null, layers: RuleLayer[], steps: StepResult[], feedback: Record<string, Feedback>, context: UserContext) {
  const rules = new Map(layers.flatMap((l) => l.rules.map((r) => [r.id, r] as const)));
  return {
    schema: 'drc-contexto/1',
    generated_at: new Date().toISOString(),
    user_context: { board_type: context.boardType, fabricator: context.fabricator, notes: context.notes },
    board: board ? { ...summarize(board), warnings: board.warnings } : null,
    rule_layers: layers.map((l) => ({
      name: l.name,
      file: l.file,
      author: l.author,
      enabled: l.enabled,
      rules: l.rules.map((r) => ({ id: r.id, title: r.title, text: r.text, severity: r.severity, interpretation: r.interp, check: r.check ?? null, note: r.note ?? null })),
    })),
    run: steps.map((s) => ({ rule_id: s.ruleId, status: s.status, checked: s.checked, unit: s.unit, findings_total: s.total, ms: +s.ms.toFixed(2), detail: s.detail })),
    findings: steps.flatMap((s) =>
      s.findings.map((f: Finding) => {
        const rule = rules.get(f.ruleId);
        const fb = feedback[f.id] ?? {};
        return {
          id: f.id,
          rule_id: f.ruleId,
          rule_text: rule?.text ?? '',
          severity: f.severity,
          message: f.message,
          at_mm: [+f.at.x.toFixed(4), +f.at.y.toFixed(4)],
          layer: f.layer,
          net: f.net,
          measured: +f.measured.toFixed(4),
          required: f.required,
          bound: f.bound,
          base_solution: rule ? baseSolution(f, rule) : null,
          model_solution: fb.modelSolution ?? null,
          verdict: fb.verdict ?? null,
          verdict_note: fb.note ?? null,
        };
      }),
    ),
  };
}

export function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
