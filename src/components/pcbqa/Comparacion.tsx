'use client';

import { useMemo, useRef, useState } from 'react';
import type { PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import { AlternativasMedidas } from './AlternativasMedidas';
import { pedirComparacion, type Origen } from './datos';
import { EstadoComparacion, EtiquetaEjemplo } from './etiquetas';

const MOTIVO: Record<string, string> = {
  rules_changed: 'Las reglas cambiaron entre A y B (rulesHash distinto, o una corrida trae reglas y la otra no).',
  rules_unknown: 'Ninguna corrida adjuntó reglas y la versión del motor cambió: las reglas por defecto no se pueden dar por iguales.',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type DatosEtiqueta = Pick<PcbQaRun, 'projectId' | 'revisionId' | 'revisionLabel' | 'startedAt' | 'isSampleData'>;

export function fechaCorrida(iso: string): string {
  return new Date(iso).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/**
 * Etiqueta legible para corridas cuyo proyecto o revisión es un UUID (corridas de producto).
 * Devuelve su nombre, los primeros 8 caracteres de cada id y la fecha. Para el resto devuelve null
 * y cada selector conserva su formato. Los ids completos van en `title`.
 */
export function etiquetaCorridaUuid(r: DatosEtiqueta): string | null {
  if (!UUID.test(r.projectId) && !UUID.test(r.revisionId)) return null;
  const corto = (id: string) => (UUID.test(id) ? id.slice(0, 8) : id);
  const nombre = r.revisionLabel.trim() || 'Corrida sin nombre';
  return `${nombre} · ${corto(r.projectId)}/${corto(r.revisionId)} · ${r.isSampleData ? 'EJEMPLO' : fechaCorrida(r.startedAt)}`;
}

function OpcionCorrida({ r }: { r: PcbQaRun }) {
  const legible = etiquetaCorridaUuid(r);
  return <option value={r.runId} title={`${r.projectId} / ${r.revisionId}`}>
    {legible ?? `${r.projectId}/${r.revisionId} · ${r.revisionLabel}${r.isSampleData ? ' · ejemplo' : ''}`}
  </option>;
}

export function Comparacion({ runs, comparisons, origen, onAbrirRevision }: {
  runs: PcbQaRun[];
  comparisons: PcbQaComparison[];
  origen: Origen;
  onAbrirRevision?: (run: PcbQaRun) => void;
}) {
  const [base, setBase] = useState('');
  const [head, setHead] = useState('');
  const [segunda, setSegunda] = useState('');
  const [evidencia, setEvidencia] = useState<'B' | 'C'>('B');
  const [calculadas, setCalculadas] = useState<PcbQaComparison[]>([]);
  const [cargando, setCargando] = useState(false);
  // El error pertenece al par que se pidió: si cambias A o B, deja de mostrarse.
  const [error, setError] = useState<{ par: string; texto: string } | null>(null);
  const par = `${base}→${head}→${segunda}`;
  const pedido = useRef(0);
  const encabezadoEvidencia = useRef<HTMLHeadingElement>(null);

  const porId = useMemo(() => new Map(runs.map((r) => [r.runId, r])), [runs]);
  const runBase = porId.get(base);
  const candidatos = runs.filter((r) => runBase && r.runId !== base && r.projectId === runBase.projectId);
  const runB = candidatos.find((r) => r.runId === head);
  const runC = candidatos.find((r) => r.runId === segunda);
  const comparacionDe = (id: string) => [...calculadas, ...comparisons].find((c) => c.baseRunId === base && c.headRunId === id) ?? null;
  const comparacionB = comparacionDe(head);
  const comparacionC = comparacionDe(segunda);
  const nombreEvidencia = evidencia === 'C' && runC ? 'C' : 'B';
  const elegida = nombreEvidencia === 'C' ? comparacionC : comparacionB;

  const comparar = async () => {
    setError(null);
    if (origen === 'ejemplo') {
      if (!comparacionB || (segunda && !comparacionC)) setError({ par, texto: 'Falta una comparación guardada de ejemplo. Sube las revisiones para calcularla con el motor.' });
      return;
    }
    const esta = ++pedido.current;
    const parPedido = par;
    setCargando(true);
    const variantes = segunda ? [head, segunda] : [head];
    const resultados = await Promise.all(variantes.map((id) => pedirComparacion(base, id)));
    if (esta !== pedido.current) return; // llegó una respuesta de un pedido anterior: se ignora
    setCargando(false);
    const nuevas = resultados.flatMap((r) => r.ok ? [r.comparison] : []);
    if (nuevas.length) setCalculadas((c) => [...nuevas, ...c]);
    const motivos = resultados.flatMap((r, i) => r.ok ? [] : [`${i === 0 ? 'B' : 'C'}: ${r.motivo}`]);
    if (motivos.length) setError({ par: parPedido, texto: motivos.join(' ') });
  };

  const cuenta = (s: string) => elegida?.items.filter((i) => i.status === s).length ?? 0;
  const mensaje = (runId: string, findingId: string | null) => (findingId ? porId.get(runId)?.findings.find((f) => f.findingId === findingId)?.message : undefined);
  const verEvidencia = (variante: 'B' | 'C') => {
    setEvidencia(variante);
    requestAnimationFrame(() => encabezadoEvidencia.current?.focus());
  };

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
            <select className="pq-input mono" value={base} disabled={cargando} onChange={(e) => {
              setBase(e.target.value); setHead(''); setSegunda(''); setEvidencia('B'); setError(null);
            }}>
              <option value="">Elegir corrida</option>
              {runs.map((r) => <OpcionCorrida key={r.runId} r={r} />)}
            </select>
          </label>
          <label className="pq-field">
            <span>Revisión B</span>
            <select className="pq-input mono" value={head} onChange={(e) => {
              setHead(e.target.value); setEvidencia('B'); setError(null);
              if (!e.target.value || e.target.value === segunda) setSegunda('');
            }} disabled={!base || cargando}>
              <option value="">{base && !candidatos.length ? 'No hay otra corrida de este proyecto' : 'Elegir corrida'}</option>
              {candidatos.filter((r) => r.runId !== segunda).map((r) => <OpcionCorrida key={r.runId} r={r} />)}
            </select>
          </label>
        </div>
        {runB && candidatos.length > 1 && <label className="pq-field">
          <span>Revisión C (opcional)</span>
          <select className="pq-input mono" value={segunda} disabled={cargando} onChange={(e) => {
            setSegunda(e.target.value); setEvidencia('B'); setError(null);
          }}>
            <option value="">Sin segunda variante</option>
            {candidatos.filter((r) => r.runId !== head).map((r) => <OpcionCorrida key={r.runId} r={r} />)}
          </select>
        </label>}
        <div className="pq-actions">
          <button type="button" className="pq-btn pq-btn--primary" onClick={comparar} disabled={!runBase || !runB || cargando} aria-busy={cargando}>
            {cargando ? 'Comparando…' : origen === 'ejemplo' ? 'Ver comparación de ejemplo' : 'Comparar'}
          </button>
        </div>
        {error && error.par === par && <div className="pq-alert pq-alert--bad" role="alert"><p>{error.texto}</p></div>}
      </div>

      {runBase && runB && (comparacionB || comparacionC) && <AlternativasMedidas
        key={par} base={runBase} b={{ nombre: 'B', corrida: runB, comparacion: comparacionB }}
        c={runC ? { nombre: 'C', corrida: runC, comparacion: comparacionC } : null}
        onAbrirRevision={onAbrirRevision} onVerEvidencia={verEvidencia} />}

      {elegida && (
        <>
          <div className="area__head"><h3 ref={encabezadoEvidencia} tabIndex={-1} className="area__title">Evidencia A → {nombreEvidencia}</h3></div>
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
                    <th scope="col">En {nombreEvidencia}</th>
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
