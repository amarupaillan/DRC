import { Play, RotateCcw, StepForward, X } from 'lucide-react';
import type { Finding, StepResult } from '../lib/engine';
import type { Rule } from '../lib/rules';
import { Status } from './ui';

interface Props {
  plan: Rule[];
  steps: StepResult[];
  running: boolean;
  hasBoard: boolean;
  selectedRule: string | null;
  selectedFinding: string | null;
  onRunAll: () => void;
  onStep: () => void;
  onReset: () => void;
  onSelectRule: (id: string | null) => void;
  onSelectFinding: (id: string) => void;
}

export function RunPanel(p: Props) {
  const done = p.steps.length;
  const finished = done > 0 && done >= p.plan.length;
  const blocked = !p.hasBoard ? 'Falta cargar una placa.' : !p.plan.length ? 'Falta una capa de reglas activa.' : '';
  const count = (s: StepResult['status']) => p.steps.filter((x) => x.status === s).length;
  const totalFindings = p.steps.reduce((n, s) => n + s.total, 0);
  const filterRule = p.selectedRule ? p.plan.find((r) => r.id === p.selectedRule) : undefined;
  const findings: Finding[] = p.steps.filter((s) => !p.selectedRule || s.ruleId === p.selectedRule).flatMap((s) => s.findings);
  const unread = count('sin_interprete');

  return (
    <section className="area area-run" aria-label="Ejecución de la prueba">
      <div className="runbar">
        <button type="button" className="btn primary" disabled={!!blocked || p.running || finished} onClick={p.onRunAll}>
          <Play aria-hidden="true" />
          {done && !finished ? 'Continuar' : 'Ejecutar todo'}
        </button>
        <button type="button" className="btn" disabled={!!blocked || p.running || finished} onClick={p.onStep}>
          <StepForward aria-hidden="true" />
          Paso
        </button>
        <button type="button" className="btn" disabled={!done} onClick={p.onReset}>
          <RotateCcw aria-hidden="true" />
          Reiniciar
        </button>
        <div className="cells" aria-hidden="true">
          {p.plan.map((r, i) => (
            <i key={r.id} className={p.steps[i]?.status ?? (i === done ? 'next' : '')} />
          ))}
        </div>
        <span className="hint mono" role="status">
          {blocked || `${done}/${p.plan.length} reglas · ${count('pasa')} pasan · ${count('falla')} fallan · ${totalFindings} hallazgos`}
        </span>
      </div>
      <div className="run-split">
        <div className="pane">
          <div className="scroll">
            {p.plan.length ? (
              <table>
                <thead>
                  <tr>
                    <th className="r">#</th>
                    <th>Estado</th>
                    <th>Regla</th>
                    <th className="r" title="Elementos evaluados">Eval.</th>
                    <th className="r" title="Hallazgos">Hall.</th>
                    <th className="r">ms</th>
                  </tr>
                </thead>
                <tbody>
                  {p.plan.map((rule, i) => {
                    const s = p.steps[i];
                    return (
                      <tr
                        key={rule.id}
                        className={s ? '' : i === done ? 'next' : 'wait'}
                        aria-selected={p.selectedRule === rule.id}
                        tabIndex={0}
                        onClick={() => p.onSelectRule(p.selectedRule === rule.id ? null : rule.id)}
                        onKeyDown={(e) => e.key === 'Enter' && p.onSelectRule(p.selectedRule === rule.id ? null : rule.id)}
                      >
                        <td className="r">{i + 1}</td>
                        <td>
                          <Status value={s ? s.status : 'espera'} />
                        </td>
                        <td className="cell-main">
                          {rule.title}
                          {s?.detail && <span className="cell-sub">{s.detail}</span>}
                        </td>
                        <td className="r">{s ? `${s.checked}` : ''}</td>
                        <td className="r">{s ? s.total : ''}</td>
                        <td className="r">{s ? (s.ms < 0.1 ? '<0.1' : s.ms.toFixed(1)) : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="pane-note">El plan de prueba se arma con las reglas de las capas activas, en el orden en que aparecen en el área 01.</p>
            )}
          </div>
        </div>
        <div className="pane">
          {filterRule && (
            <div className="filter">
              <span>
                Solo la regla: <b>{filterRule.title}</b>
              </span>
              <button type="button" className="btn ghost" onClick={() => p.onSelectRule(null)} aria-label="Quitar el filtro por regla">
                <X aria-hidden="true" />
              </button>
            </div>
          )}
          <div className="scroll">
            {findings.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Sev.</th>
                    <th>Hallazgo</th>
                    <th>Capa</th>
                    <th>Red</th>
                    <th className="r">x mm</th>
                    <th className="r">y mm</th>
                  </tr>
                </thead>
                <tbody>
                  {findings.map((f) => (
                    <tr key={f.id} aria-selected={p.selectedFinding === f.id} tabIndex={0} onClick={() => p.onSelectFinding(f.id)} onKeyDown={(e) => e.key === 'Enter' && p.onSelectFinding(f.id)}>
                      <td>
                        <span className={`st ${f.severity}`}>{f.severity === 'error' ? 'error' : 'aviso'}</span>
                      </td>
                      <td className="cell-main">{f.message}</td>
                      <td className="mono">{f.layer}</td>
                      <td className="mono">{f.net}</td>
                      <td className="r">{f.at.x.toFixed(2)}</td>
                      <td className="r">{f.at.y.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="pane-note">
                {!done
                  ? 'Los hallazgos aparecen acá a medida que cada regla se ejecuta.'
                  : filterRule
                    ? 'Esta regla no produjo hallazgos.'
                    : `Ninguna de las ${done} reglas ejecutadas produjo hallazgos.`}
                {done > 0 && unread > 0 && ` ${unread} ${unread === 1 ? 'regla quedó' : 'reglas quedaron'} sin interpretar y no se evaluaron.`}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
