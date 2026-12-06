'use client';

import { useState, type FormEvent } from 'react';
import { PCBQA_ID_PATTERN, PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import type { Metricas } from '@/huecos/metricas/medir';
import { EstadoComparacion } from './etiquetas';

/**
 * Hueco 4 · Manos en el panel. Aplica un cambio a una COPIA de la revisión activa, ejecuta el DRC
 * sobre la copia y la compara con la original. Muestra el área antes y después, si las reglas
 * son las mismas y qué hallazgos aparecieron o se resolvieron. La persona decide si sirve.
 */

interface Resultado { run: PcbQaRun; comparacion: PcbQaComparison; metricas: { antes: Metricas | null; despues: Metricas | null }; descripcion: string }

export function EditarPlaca({ run, onCreada }: { run: PcbQaRun | null; onCreada: (run: PcbQaRun) => void }) {
  const [margen, setMargen] = useState('1');
  const [revisionId, setRevisionId] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  if (!run) return <p className="dx-hoja__vacio">Elige una revisión para editarla.</p>;
  if (run.isSampleData) return <p className="dx-hoja__vacio">Esta revisión es de ejemplo: no tiene una placa guardada en el servidor. Sube una placa o elige una revisión real.</p>;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const m = Number(margen.replace(',', '.'));
    if (!(m >= 0.25 && m <= 20)) return setError('El margen debe estar entre 0,25 y 20 mm.');
    if (revisionId && !PCBQA_ID_PATTERN.test(revisionId)) return setError('Revisión: letras, números, punto, guion o guion bajo; hasta 64.');
    setEnviando(true);
    try {
      const res = await fetch('/api/pcbqa/edicion', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseRunId: run.runId, revisionId: revisionId || undefined, cambio: { tipo: 'recortar_contorno', margenMm: m } }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? `El servidor respondió ${res.status}.`);
      const r = { run: PcbQaRun.parse(data.run), comparacion: PcbQaComparison.parse(data.comparacion), metricas: data.metricas, descripcion: String(data.descripcion) };
      setResultado(r);
      onCreada(r.run);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  };

  const a = resultado?.metricas.antes?.areaMm2 ?? null, d = resultado?.metricas.despues?.areaMm2 ?? null;
  const nuevos = resultado?.comparacion.items.filter((i) => i.status === 'new').length ?? 0;
  const resueltos = resultado?.comparacion.items.filter((i) => i.status === 'resolved').length ?? 0;

  return (
    <div className="dx-editar">
      <form className="dx-editar__form" onSubmit={enviar} noValidate>
        <div className="dx-editar__cambio">
          <span className="eyebrow">Cambio</span>
          <b>Ajustar el contorno al cobre</b>
          <p>Reemplaza el borde de la placa (Edge.Cuts) por un rectángulo que rodea pistas, pads, vías y zonas, más un margen. Lo demás no cambia.</p>
        </div>
        <div className="pq-row2">
          <label className="pq-field"><span>Margen (mm)</span><input className="pq-input mono" inputMode="decimal" value={margen} onChange={(e) => setMargen(e.target.value)} /></label>
          <label className="pq-field"><span>Revisión nueva</span><input className="pq-input mono" value={revisionId} onChange={(e) => setRevisionId(e.target.value.trim())} placeholder={`${run.revisionId}-recorte`} spellCheck={false} /></label>
        </div>
        <p className="pq-hint">Base: <span className="mono">{run.projectId}/{run.revisionId}</span>. Se edita una copia; la revisión original queda igual.</p>
        {error && <div className="pq-alert pq-alert--bad" role="alert"><p>{error}</p></div>}
        <button type="submit" className="dx-btn dx-btn--primary dx-btn--sm" disabled={enviando} aria-busy={enviando}><span className="dx-btn__label">{enviando ? 'Editando y midiendo…' : 'Crear revisión y medir'}</span></button>
      </form>

      {resultado && <section className="dx-editar__resultado" aria-live="polite">
        <span className="eyebrow">Resultado · {resultado.run.revisionId}</span>
        <p className="dx-editar__desc">{resultado.descripcion}</p>
        <dl className="dx-cifras">
          <div><dt>Área antes</dt><dd className="mono">{a ?? '—'}<small> mm²</small></dd></div>
          <div className={d !== null && a !== null && d < a ? 'is-ok' : ''}><dt>Área después</dt><dd className="mono">{d ?? '—'}<small> mm²</small></dd></div>
          <div><dt>Cambio</dt><dd className="mono">{a && d !== null ? `${Math.round(((d - a) / a) * 1000) / 10}` : '—'}<small> %</small></dd></div>
        </dl>
        <ul className="dx-editar__checks">
          <li className={resultado.comparacion.comparable ? 'is-ok' : 'is-bad'}>{resultado.comparacion.comparable ? 'Mismas reglas (rulesHash igual) y comparable' : `No comparable: ${resultado.comparacion.notComparableReasons.join(' ')}`}</li>
          <li className={nuevos ? 'is-bad' : 'is-ok'}>{nuevos ? `${nuevos} hallazgos nuevos` : 'Ningún hallazgo nuevo'}</li>
          <li className="is-neutral">{resueltos} resueltos · {resultado.comparacion.items.filter((i) => i.status === 'still_present' || i.status === 'moved').length} siguen</li>
        </ul>
        {resultado.comparacion.items.length > 0 && <ul className="dx-editar__items">{resultado.comparacion.items.map((i) => <li key={i.fingerprint}><EstadoComparacion status={i.status} /><span className="mono">{i.ruleCode}</span></li>)}</ul>}
        <p className="pq-hint">El DRC no comprueba que la placa funcione ni que quepa en su carcasa. Tú decides si la revisión sirve.</p>
      </section>}
    </div>
  );
}
