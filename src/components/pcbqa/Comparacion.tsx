'use client';

import { useMemo, useRef, useState } from 'react';
import type { PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import { pedirComparacion, type Origen } from './datos';
import { EstadoComparacion, EtiquetaEjemplo } from './etiquetas';

const MOTIVO: Record<string, string> = {
  rules_changed: 'Las reglas cambiaron entre A y B (rulesHash distinto, o una corrida trae reglas y la otra no).',
  rules_unknown: 'Ninguna corrida adjuntó reglas y la versión del motor cambió: las reglas por defecto no se pueden dar por iguales.',
};

export function Comparacion({ runs, comparisons, origen }: { runs: PcbQaRun[]; comparisons: PcbQaComparison[]; origen: Origen }) {
  const [base, setBase] = useState('');
  const [head, setHead] = useState('');
  const [calculadas, setCalculadas] = useState<PcbQaComparison[]>([]);
  const [cargando, setCargando] = useState(false);
  // El error pertenece al par que se pidió: si cambias A o B, deja de mostrarse.
  const [error, setError] = useState<{ par: string; texto: string } | null>(null);
  const par = `${base}→${head}`;
  const pedido = useRef(0);

  const porId = useMemo(() => new Map(runs.map((r) => [r.runId, r])), [runs]);
  const runBase = porId.get(base);
  const candidatos = runs.filter((r) => runBase && r.runId !== base && r.projectId === runBase.projectId);
  const elegida = [...calculadas, ...comparisons].find((c) => c.baseRunId === base && c.headRunId === head) ?? null;

  const comparar = async () => {
    setError(null);
    if (origen === 'ejemplo') {
      if (!elegida) setError({ par, texto: 'No hay una comparación de ejemplo para este par. Con datos de ejemplo no se calcula ninguna.' });
      return;
    }
    const esta = ++pedido.current;
    const parPedido = par;
    setCargando(true);
    const r = await pedirComparacion(base, head);
    if (esta !== pedido.current) return; // llegó una respuesta de un pedido anterior: se ignora
    setCargando(false);
    if (r.ok) setCalculadas((c) => [r.comparison, ...c]);
    else setError({ par: parPedido, texto: r.motivo });
  };

  const cuenta = (s: string) => elegida?.items.filter((i) => i.status === s).length ?? 0;
  const mensaje = (runId: string, findingId: string | null) => (findingId ? porId.get(runId)?.findings.find((f) => f.findingId === findingId)?.message : undefined);

  return (
    <section className="area" aria-labelledby="t-comparacion">
      <div className="area__head">
        <h2 className="area__title" id="t-comparacion">Comparación A → B</h2>
        <span className="area__note">Solo corridas del mismo proyecto. Solo «resuelto» cuenta como corregido, y siempre junto a los nuevos.</span>
      </div>
      <div className="pq-form">
        <div className="pq-row2">
          <label className="pq-field">
            <span>Revisión A (base)</span>
            <select className="pq-input mono" value={base} disabled={cargando} onChange={(e) => { setBase(e.target.value); setHead(''); setError(null); }}>
              <option value="">Elegir corrida</option>
              {runs.map((r) => <option key={r.runId} value={r.runId}>{r.projectId}/{r.revisionId} · {r.revisionLabel}{r.isSampleData ? ' · ejemplo' : ''}</option>)}
            </select>
          </label>
          <label className="pq-field">
            <span>Revisión B</span>
            <select className="pq-input mono" value={head} onChange={(e) => { setHead(e.target.value); setError(null); }} disabled={!base || cargando}>
              <option value="">{base && !candidatos.length ? 'No hay otra corrida de este proyecto' : 'Elegir corrida'}</option>
              {candidatos.map((r) => <option key={r.runId} value={r.runId}>{r.projectId}/{r.revisionId} · {r.revisionLabel}{r.isSampleData ? ' · ejemplo' : ''}</option>)}
            </select>
          </label>
        </div>
        <div className="pq-actions">
          <button type="button" className="pq-btn pq-btn--primary" onClick={comparar} disabled={!base || !head || cargando} aria-busy={cargando}>
            {cargando ? 'Comparando…' : origen === 'ejemplo' ? 'Ver comparación de ejemplo' : 'Comparar'}
          </button>
        </div>
        {error && error.par === par && <div className="pq-alert pq-alert--bad" role="alert"><p>{error.texto}</p></div>}
      </div>

      {elegida && (
        <>
          <div className="pq-count" aria-label="Resumen de la comparación">
            {elegida.comparable ? <>
              <div><b>{cuenta('resolved')}</b><span>resueltos</span></div>
              <div><b>{cuenta('new')}</b><span>nuevos</span></div>
              <div><b>{cuenta('still_present')}</b><span>siguen</span></div>
              <div><b>{cuenta('moved')}</b><span>movidos</span></div>
              <div><b>{cuenta('excluded')}</b><span>excluidos</span></div>
            </> : <div><b className="pq-nomedido">no medido</b><span>las corridas no son comparables</span></div>}
            <div className="pq-actions">
              {elegida.isSampleData && <EtiquetaEjemplo />}
              {!elegida.comparable && <EstadoComparacion status="not_comparable" />}
              {elegida.engineVersionChanged && <span className="tag tag--warn">VERSIÓN DE MOTOR DISTINTA</span>}
              <span className="mono dim">{elegida.comparisonId}</span>
            </div>
          </div>
          {!elegida.comparable && (
            <ul className="pq-list">
              {elegida.notComparableReasons.map((m) => <li key={m}><span className="mono">{m}</span> · {MOTIVO[m] ?? ''}</li>)}
            </ul>
          )}
          {!elegida.comparable ? null : elegida.items.length === 0 ? (
            <p className="pq-empty">Ninguna de las dos corridas trae hallazgos.</p>
          ) : (
            <div className="area__scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Estado</th>
                    <th scope="col">Código</th>
                    <th scope="col">Mensaje del motor</th>
                    <th scope="col">En A</th>
                    <th scope="col">En B</th>
                  </tr>
                </thead>
                <tbody>
                  {elegida.items.map((it) => (
                    <tr key={`${it.fingerprint}-${it.baseFindingId}-${it.headFindingId}`}>
                      <td><EstadoComparacion status={it.status} /></td>
                      <td className="mono">{it.ruleCode}</td>
                      <td className="pq-wrap pq-msg">{mensaje(elegida.baseRunId, it.baseFindingId) ?? mensaje(elegida.headRunId, it.headFindingId) ?? <span className="dim">no está en las corridas cargadas</span>}</td>
                      <td className="mono">{it.baseFindingId ?? '—'}</td>
                      <td className="mono">{it.headFindingId ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ul className="limits">
            <li>«Movido» y «excluido» no son corrección. Un cambio de reglas deja la comparación como no comparable; nunca cuenta como mejora.</li>
          </ul>
        </>
      )}
    </section>
  );
}
