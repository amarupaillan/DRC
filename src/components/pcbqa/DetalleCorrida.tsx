'use client';

import type { ReactNode } from 'react';
import type { PcbQaFinding, PcbQaRun } from '@/contracts/pcbqa';
import { ResultadoCorrida } from '@/marco/marcas';
import { EstadoVerificacion, EtiquetaEjemplo, Severidad } from './etiquetas';

/** RU-24: una cifra sin fuente sale «no medido», nunca cero. */
export const NoMedido = () => <span className="pq-nomedido">no medido</span>;
const pos = (p: PcbQaFinding['location']) => (p ? `${p.x}, ${p.y} ${p.units}` : null);

function Kv({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div>
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const SIN_HALLAZGOS: Record<PcbQaRun['result'], string> = {
  no_findings: 'El motor terminó con código 0 y el reporte no trae entradas. Eso no significa que la placa funcione: mira arriba lo que esta corrida no comprueba.',
  findings: '',
  tool_error: 'El motor no terminó bien: no hay hallazgos que mostrar, y eso no es aprobación.',
  not_executed: 'La comprobación no se ejecutó: no hay hallazgos que mostrar, y eso no es aprobación.',
};

export function DetalleCorrida({ run, hallazgo, onHallazgo }: { run: PcbQaRun; hallazgo: string | null; onHallazgo: (id: string) => void }) {
  const e = run.engine;
  return (
    <>
      <section className="area" aria-labelledby="t-corrida">
        <div className="area__head">
          <h2 className="area__title" id="t-corrida">Corrida <span className="mono">{run.runId}</span></h2>
          <ResultadoCorrida result={run.result} findings={run.findings} />
          {run.isSampleData && <EtiquetaEjemplo />}
          <span className="area__count mono">{run.contractVersion}</span>
        </div>
        {run.toolError && (
          <div className="pq-alert" role="status">
            <p><b className="mono">{run.toolError.kind}</b> · {run.toolError.message}</p>
          </div>
        )}
        {run.notExecutedReason && (
          <div className="pq-alert" role="status"><p>No ejecutada: {run.notExecutedReason}</p></div>
        )}
        <dl className="pq-kv">
          <Kv k="Proyecto · revisión"><span className="mono">{run.projectId} · {run.revisionId}</span> <span className="dim">{run.revisionLabel}</span></Kv>
          <Kv k="Prueba"><span className="mono">{run.checkType}</span></Kv>
          <Kv k="Motor"><span className="mono">{e.name} {e.version}</span></Kv>
          <Kv k="Código de salida">{e.exitCode === null ? <NoMedido /> : <span className="mono">{e.exitCode}</span>}{e.timedOut && <span className="mono"> · timeout</span>}</Kv>
          <Kv k="Duración">{e.durationMs === null ? <NoMedido /> : <span className="mono">{e.durationMs} ms</span>}</Kv>
          <Kv k="boardHash"><span className="mono">{run.boardHash}</span></Kv>
          <Kv k="rulesHash">{run.rulesHash ? <span className="mono">{run.rulesHash}</span> : <span className="dim">sin reglas adjuntas</span>}</Kv>
          <Kv k="Entradas">
            <span className="mono">
              {[run.inputs.board, run.inputs.project, run.inputs.customRules, ...run.inputs.schematics].filter(Boolean).map((f) => `${f!.name} (${f!.bytes} B)`).join(' · ')}
            </span>
          </Kv>
          <Kv k="Reporte original"><span className="mono">{run.reports.map((r) => `${r.file.name} (${r.file.bytes} B)`).join(' · ') || '—'}</span></Kv>
          <Kv k="Argumentos"><span className="mono">{e.argv.join(' ')}</span></Kv>
        </dl>
      </section>

      <section className="area" aria-labelledby="t-nocomp">
        <div className="area__head">
          <h2 className="area__title" id="t-nocomp">Lo que esta corrida no comprueba</h2>
          <span className="area__note">coverage.notChecked · se muestra siempre</span>
        </div>
        <ul className="pq-list">
          {run.coverage.notChecked.map((x) => <li key={x}>{x}</li>)}
        </ul>
        {run.coverage.ignoredChecks.length > 0 && (
          <>
            <p className="pq-sub">Reglas que el motor no revisó (ignored_checks)</p>
            <div className="area__scroll">
              <table>
                <tbody>
                  {run.coverage.ignoredChecks.map((c) => (
                    <tr key={c.key}><td className="mono">{c.key}</td><td className="dim">{c.description}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <p className="pq-sub">
          Severidades incluidas: <span className="mono">{run.coverage.includedSeverities.join(', ') || 'ninguna declarada'}</span>
          {' · '}Códigos en el reporte: <span className="mono">{run.coverage.ruleCodesReported.join(', ') || 'ninguno'}</span>
        </p>
        <ul className="limits">
          <li>Que un código de regla no aparezca en el reporte no prueba que se haya comprobado.</li>
        </ul>
      </section>

      <section className="area" aria-labelledby="t-hallazgos">
        <div className="area__head">
          <h2 className="area__title" id="t-hallazgos">Hallazgos</h2>
          <span className="area__note">mensaje exacto del motor</span>
          <span className="area__count mono">{run.findings.length}</span>
        </div>
        {run.findings.length === 0 ? (
          <p className="pq-empty">{SIN_HALLAZGOS[run.result]}</p>
        ) : (
          <div className="area__scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Sev.</th>
                  <th scope="col">Código</th>
                  <th scope="col">Mensaje del motor</th>
                  <th scope="col">Puntero</th>
                  <th scope="col">Posición</th>
                  <th scope="col">Verificación</th>
                </tr>
              </thead>
              <tbody>
                {run.findings.map((f) => (
                  <tr
                    key={f.findingId}
                    className="pq-row"
                    tabIndex={0}
                    aria-selected={hallazgo === f.findingId}
                    onClick={() => onHallazgo(f.findingId)}
                    onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onHallazgo(f.findingId))}
                  >
                    <td><Severidad f={f} /></td>
                    <td className="mono">{f.ruleCode}</td>
                    <td className="pq-wrap pq-msg">{f.message}</td>
                    <td className="mono">{f.evidence.jsonPointer}</td>
                    <td className="mono">{pos(f.location) ?? <span className="dim">sin coordenadas</span>}</td>
                    <td><EstadoVerificacion status={f.verification.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export function DetalleHallazgo({ f }: { f: PcbQaFinding }) {
  return (
    <section className="area" aria-labelledby="t-hallazgo">
      <div className="area__head">
        <h2 className="area__title" id="t-hallazgo">Hallazgo <span className="mono">{f.findingId}</span></h2>
        <Severidad f={f} />
        <span className="mono dim">{f.ruleCode}</span>
        <span className="area__count mono">{f.section}</span>
      </div>
      <div className="pq-block">
        <blockquote className="pq-quote">{f.message}</blockquote>
        <p className="pq-hint">
          Severidad del motor: <span className="mono">{f.engineSeverity}</span>
          {f.references.length > 0 && <> · Referencias: <span className="mono">{f.references.join(', ')}</span></>}
          {f.verification.verifiedByRunId && <> · Verificado por <span className="mono">{f.verification.verifiedByRunId}</span></>}
        </p>
      </div>
      {f.items.length > 0 && (
        <div className="area__scroll">
          <table>
            <thead>
              <tr><th scope="col">Elemento</th><th scope="col">Posición</th><th scope="col">uuid</th></tr>
            </thead>
            <tbody>
              {f.items.map((it, i) => (
                <tr key={it.uuid ?? i}>
                  <td className="pq-wrap">{it.description}</td>
                  <td className="mono">{pos(it.position) ?? <span className="dim">sin coordenadas</span>}</td>
                  <td className="mono dim">{it.uuid ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="pq-block">
        <p className="pq-sub pq-sub--flush">Evidencia original · <span className="mono">{f.evidence.reportName}{f.evidence.jsonPointer}</span></p>
        <pre className="pq-pre">{JSON.stringify(f.evidence.raw, null, 2)}</pre>
      </div>
      {f.proposal && (
        <div className="pq-block">
          <p className="pq-sub pq-sub--flush">
            Propuesta guardada en la corrida · fuente <span className="mono">{f.proposal.source}</span> · estado <span className="mono">{f.proposal.status}</span> · requiere aprobación humana
          </p>
          <p className="pq-p">{f.proposal.text}</p>
        </div>
      )}
    </section>
  );
}
