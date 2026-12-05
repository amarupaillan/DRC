import { Trash2 } from 'lucide-react';
import type { StepResult } from '../lib/engine';
import { describeCheck, type Interp, type RuleLayer } from '../lib/rules';
import { Alert, FileButton, Status } from './ui';

const INTERP: Record<Interp, { tag: string; title: string }> = {
  declarada: { tag: 'DECL', title: 'Chequeo declarado en el archivo' },
  heuristica: { tag: 'HEUR', title: 'Interpretada por la heurística local: revisar el chequeo' },
  modelo: { tag: 'MODELO', title: 'Interpretada por el modelo' },
  pendiente: { tag: 'PEND', title: 'Sin interpretar: no se ejecuta' },
};

interface Props {
  layers: RuleLayer[];
  steps: Map<string, StepResult>;
  selectedRule: string | null;
  error: string | null;
  pending: number;
  endpoint: string;
  interpreting: boolean;
  onFiles: (files: File[]) => void;
  onSamples: () => void;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onSelectRule: (id: string | null) => void;
  onInterpret: () => void;
}

export function RulesPanel(p: Props) {
  const total = p.layers.reduce((n, l) => n + l.rules.length, 0);
  return (
    <section className="area area-rules" aria-labelledby="h-rules">
      <header className="area-h">
        <span className="n">01</span>
        <h2 id="h-rules">Reglas</h2>
        <span className="grow hint mono">{total ? `${total} reglas` : ''}</span>
        <FileButton accept=".json,.kicad_dru,.md,.txt" multiple onFiles={p.onFiles}>
          Subir capa
        </FileButton>
      </header>
      <div className="scroll">
        {p.error && <Alert>{p.error}</Alert>}
        {!p.layers.length && (
          <div className="empty">
            <h3>Sin capas de reglas</h3>
            <p>
              Cada archivo que subas es una capa. Se aceptan <code>.json</code> con chequeos declarados, <code>.kicad_dru</code> de KiCad y <code>.md</code> / <code>.txt</code> con una regla por línea.
            </p>
            <button type="button" className="btn" onClick={p.onSamples}>
              Cargar las 3 capas de ejemplo
            </button>
          </div>
        )}
        {p.pending > 0 && (
          <div className="sec">
            <p className="hint">
              {p.pending} {p.pending === 1 ? 'regla sin interpretar' : 'reglas sin interpretar'}. No se ejecutan ni cuentan como aprobadas.
            </p>
            <div className="row-actions">
              <button type="button" className="btn" disabled={!p.endpoint || p.interpreting} onClick={p.onInterpret}>
                {p.interpreting ? 'Interpretando…' : 'Interpretar con el modelo'}
              </button>
            </div>
            {!p.endpoint && <p className="hint">Falta conectar el modelo en el área 03.</p>}
          </div>
        )}
        {p.layers.map((layer) => (
          <div key={layer.id} className={`layer${layer.enabled ? '' : ' off'}`}>
            <div className="layer-h">
              <input type="checkbox" checked={layer.enabled} onChange={() => p.onToggle(layer.id)} aria-label={`Aplicar la capa ${layer.name}`} />
              <div>
                <div className="layer-name">{layer.name}</div>
                <div className="layer-meta mono">
                  {layer.file}
                  {layer.author ? ` · ${layer.author}` : ''} · {layer.rules.length} reglas
                </div>
              </div>
              <button type="button" className="btn ghost" onClick={() => p.onRemove(layer.id)} aria-label={`Quitar la capa ${layer.name}`}>
                <Trash2 aria-hidden="true" />
              </button>
            </div>
            {layer.rules.map((rule) => {
              const step = p.steps.get(rule.id);
              return (
                <button key={rule.id} type="button" className="rule" aria-pressed={p.selectedRule === rule.id} onClick={() => p.onSelectRule(p.selectedRule === rule.id ? null : rule.id)}>
                  <Status value={step ? step.status : 'espera'} iconOnly />
                  <span>{rule.title}</span>
                  <span className={`tag ${rule.interp}`} title={INTERP[rule.interp].title}>
                    {INTERP[rule.interp].tag}
                  </span>
                  <span className={`rule-check${rule.check ? '' : ' note'}`}>{rule.check ? describeCheck(rule.check) : rule.note}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
