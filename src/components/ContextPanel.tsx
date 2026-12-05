import { Download } from 'lucide-react';
import type { Feedback, UserContext, Verdict } from '../lib/bundle';
import { fmt, type Finding } from '../lib/engine';
import type { Rule } from '../lib/rules';
import { baseSolution } from '../lib/solutions';
import { Alert } from './ui';

const BOARD_TYPES = ['Placa base', 'Módulo de procesador', 'Fuente / alimentación', 'Radiofrecuencia', 'Otra'];

interface Props {
  context: UserContext;
  onContext: (c: UserContext) => void;
  finding: Finding | null;
  rule: Rule | null;
  feedback: Feedback;
  onFeedback: (patch: Feedback) => void;
  endpoint: string;
  onEndpoint: (v: string) => void;
  solving: boolean;
  modelError: string | null;
  onSolve: () => void;
  stats: { findings: number; confirmed: number; falsePositive: number };
  canExport: boolean;
  onExport: () => void;
}

export function ContextPanel(p: Props) {
  const set = (patch: Partial<UserContext>) => p.onContext({ ...p.context, ...patch });
  const verdict = (v: Verdict) => p.onFeedback({ verdict: p.feedback.verdict === v ? undefined : v });
  const f = p.finding;
  const isCount = p.rule?.check?.type === 'layer_count';
  const show = (v: number) => (isCount ? String(v) : fmt(v));

  return (
    <section className="area area-ctx" aria-labelledby="h-ctx">
      <header className="area-h">
        <span className="n">03</span>
        <h2 id="h-ctx">Contexto y entrenamiento</h2>
      </header>
      <div className="scroll">
        <div className="sec">
          <h3>Hallazgo</h3>
          {!f || !p.rule ? (
            <p className="hint">Elige un hallazgo en la tabla o en la placa para ver la medida, la corrección y dejar tu veredicto.</p>
          ) : (
            <>
              <p className="finding-msg">{f.message}</p>
              <div className="measure">
                <div className="is-bad">
                  <span className="label">Medido</span>
                  <b>{show(f.measured)}</b>
                </div>
                <div>
                  <span className="label">{f.bound === 'min' ? 'Mínimo' : 'Máximo'}</span>
                  <b>{show(f.required)}</b>
                </div>
              </div>
              <dl className="kv">
                <dt>Regla</dt>
                <dd>{p.rule.title}</dd>
                <dt>Posición</dt>
                <dd className="mono">
                  {f.at.x.toFixed(3)}, {f.at.y.toFixed(3)} mm
                </dd>
                {f.layer && (
                  <>
                    <dt>Capa</dt>
                    <dd className="mono">{f.layer}</dd>
                  </>
                )}
                {f.net && (
                  <>
                    <dt>Red</dt>
                    <dd className="mono">{f.net}</dd>
                  </>
                )}
              </dl>
              {p.rule.text && p.rule.text !== p.rule.title && <p className="quote">{p.rule.text}</p>}

              <div className="field">
                <span>Corrección base (calculada, sin modelo)</span>
                <p className="solution">{baseSolution(f, p.rule)}</p>
              </div>

              {p.feedback.modelSolution && (
                <div className="field">
                  <span>Propuesta del modelo</span>
                  <p className="solution">{p.feedback.modelSolution}</p>
                </div>
              )}
              <div className="row-actions">
                <button type="button" className="btn" disabled={!p.endpoint || p.solving} onClick={p.onSolve}>
                  {p.solving ? 'Consultando…' : p.feedback.modelSolution ? 'Volver a pedir al modelo' : 'Pedir solución al modelo'}
                </button>
              </div>
              {!p.endpoint && <p className="hint">Sin modelo conectado: la propuesta con contexto no está disponible todavía.</p>}

              <div className="field">
                <span>Veredicto</span>
                <div className="row-actions">
                  <button type="button" className="btn" aria-pressed={p.feedback.verdict === 'confirmado'} onClick={() => verdict('confirmado')}>
                    Es una violación real
                  </button>
                  <button type="button" className="btn" aria-pressed={p.feedback.verdict === 'falso_positivo'} onClick={() => verdict('falso_positivo')}>
                    Falso positivo
                  </button>
                </div>
              </div>
              <label className="field">
                <span>Por qué</span>
                <input className="input" value={p.feedback.note ?? ''} onChange={(e) => p.onFeedback({ note: e.target.value })} placeholder="Ej.: conector de canto, la cercanía al borde es intencional" />
              </label>
            </>
          )}
          {p.modelError && <Alert>{p.modelError}</Alert>}
        </div>

        <div className="sec">
          <h3>Contexto de la placa</h3>
          <label className="field">
            <span>Tipo de placa</span>
            <select className="input" value={p.context.boardType} onChange={(e) => set({ boardType: e.target.value })}>
              <option value="">Sin especificar</option>
              {BOARD_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Fabricante y clase</span>
            <input className="input" value={p.context.fabricator} onChange={(e) => set({ fabricator: e.target.value })} placeholder="Ej.: 4 capas estándar, 1.6 mm, ENIG" />
          </label>
          <label className="field">
            <span>Qué se busca con este diseño</span>
            <textarea className="input" rows={3} value={p.context.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Restricciones, prioridades, lo que no se puede mover" />
          </label>
          <p className="hint">Viaja en el paquete y en cada consulta al modelo. No cambia el resultado de los chequeos.</p>
        </div>

        <div className="sec">
          <h3>Modelo</h3>
          <label className="field">
            <span>URL del servicio</span>
            <input className="input mono" type="url" value={p.endpoint} onChange={(e) => p.onEndpoint(e.target.value.trim())} placeholder="http://localhost:8000" spellCheck={false} />
          </label>
          <p className="hint">
            {p.endpoint
              ? 'Se llamará a /interpret para las reglas pendientes y a /solve para las propuestas. La conexión se prueba recién al usarla.'
              : 'Sin conectar. Las reglas en texto se interpretan con la heurística local, que solo cubre reglas simples con un valor.'}
          </p>
        </div>

        <div className="sec">
          <h3>Paquete de entrenamiento</h3>
          <div className="counts">
            <div>
              <b>{p.stats.findings}</b>
              <span>hallazgos</span>
            </div>
            <div>
              <b>{p.stats.confirmed}</b>
              <span>confirmados</span>
            </div>
            <div>
              <b>{p.stats.falsePositive}</b>
              <span>falsos positivos</span>
            </div>
          </div>
          <div className="row-actions">
            <button type="button" className="btn" disabled={!p.canExport} onClick={p.onExport}>
              <Download aria-hidden="true" />
              Exportar paquete .json
            </button>
          </div>
          <p className="hint">Incluye reglas con su interpretación, resumen de la placa, cada hallazgo con su corrección, tu veredicto y el contexto.</p>
        </div>
      </div>
    </section>
  );
}
