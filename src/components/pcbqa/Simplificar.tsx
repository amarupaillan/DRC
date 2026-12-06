'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { PcbQaRun } from '@/contracts/pcbqa';
import type { Anatomia, Pieza, Riesgo } from '@/huecos/edicion/anatomia';
import type { EventoSimplificar, ResultadoIntento, ResumenSimplificar } from '@/huecos/agente/simplificar';
import './simplificar.css';

/**
 * Simplificar con el algoritmo de cinco pasos. La persona fija qué debe sobrevivir; el servidor
 * prueba quitar el resto en copias, el DRC de KiCad decide y cada generación queda como revisión.
 */

const PASOS = ['Qué debe sobrevivir', 'Intentar quitar', 'Medir con KiCad', 'Descartar barato', 'Repetir por generaciones'];
const RIESGOS: { id: Riesgo; nombre: string; ayuda: string }[] = [
  { id: 'esencial', nombre: 'Esenciales', ayuda: 'La placa existe por ellas: interfaces, integrados, alimentación.' },
  { id: 'alto', nombre: 'Función eléctrica', ayuda: 'Pasivos, desacoplo, protección, reloj. Quitarlos cambia el circuito.' },
  { id: 'medio', nombre: 'Indicación y prueba', ayuda: 'LEDs, sus resistencias, puntos de prueba.' },
  { id: 'bajo', nombre: 'Mecánicas', ayuda: 'Agujeros, fiduciales, gráficos: sin función eléctrica.' },
];
const RESULTADO: Record<ResultadoIntento, { clase: string; texto: string }> = {
  aceptada: { clase: 'ok', texto: 'Quitada' }, rechazada: { clase: 'bad', texto: 'Se queda' }, corta_senal: { clase: 'warn', texto: 'Corta señal' },
  no_aplica: { clase: 'idle', texto: 'No aplica' }, repetida: { clase: 'idle', texto: 'Repetida' }, error_motor: { clase: 'warn', texto: 'Motor' },
};

type Carga = { runId: string; anatomia: Anatomia } | { runId: string; error: string } | null;

export function Simplificar({ activo, run, onCreada, onAbrir, onSeleccionar }: {
  /** La anatomía se pide solo con la hoja abierta: leer una placa grande no es gratis. */
  activo: boolean;
  run: PcbQaRun | null;
  onCreada: (r: PcbQaRun) => void;
  onAbrir: (r: PcbQaRun) => void;
  onSeleccionar?: (componenteId: string) => void;
}) {
  const [carga, setCarga] = useState<Carga>(null);
  const [protegidas, setProtegidas] = useState<Set<string>>(new Set());
  const [intentos, setIntentos] = useState(40);
  const [generaciones, setGeneraciones] = useState(3);
  const [contorno, setContorno] = useState(false);
  const [margen, setMargen] = useState(1);
  const [corriendo, setCorriendo] = useState(false);
  const [eventos, setEventos] = useState<EventoSimplificar[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<Riesgo | null>('medio');
  const corte = useRef<AbortController | null>(null);
  const finRef = useRef<HTMLDivElement>(null);
  const runs = useRef(new Map<string, PcbQaRun>());

  const runId = run && !run.isSampleData ? run.runId : null;
  const cargada = carga?.runId === runId;
  useEffect(() => {
    if (!activo || !runId || cargada || corte.current) return;
    let vigente = true;
    fetch(`/api/agente/simplificar?runId=${encodeURIComponent(runId)}`, { cache: 'no-store' })
      .then(async (r) => { const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.error ?? `El servidor respondió ${r.status}.`); return d as { anatomia: Anatomia }; })
      .then((d) => { if (!vigente) return; setCarga({ runId, anatomia: d.anatomia }); setProtegidas(new Set(d.anatomia.protegidasPorDefecto)); })
      .catch((e: unknown) => { if (vigente) setCarga({ runId, error: e instanceof Error ? e.message : String(e) }); });
    return () => { vigente = false; };
  }, [activo, runId, cargada]);

  useEffect(() => {
    if (!eventos.length) return;
    finRef.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [eventos.length]);

  const anatomia = carga && 'anatomia' in carga && carga.runId === runId ? carga.anatomia : null;
  const grupos = useMemo(() => {
    const g = new Map<Riesgo, Pieza[]>();
    for (const p of anatomia?.piezas ?? []) g.set(p.riesgo, [...(g.get(p.riesgo) ?? []), p]);
    for (const l of g.values()) l.sort((a, b) => a.referencia.localeCompare(b.referencia, 'es', { numeric: true }));
    return g;
  }, [anatomia]);

  if (!run) return <p className="dx-hoja__vacio">Elige una revisión para simplificarla.</p>;
  if (run.isSampleData) return <p className="dx-hoja__vacio">Esta revisión es de ejemplo: sube la placa como revisión para simplificarla.</p>;

  const alternar = (ref: string) => setProtegidas((s) => { const n = new Set(s); if (n.has(ref)) n.delete(ref); else n.add(ref); return n; });
  const fijarGrupo = (riesgo: Riesgo, proteger: boolean) => setProtegidas((s) => {
    const n = new Set(s);
    for (const p of grupos.get(riesgo) ?? []) if (proteger) n.add(p.referencia); else n.delete(p.referencia);
    return n;
  });

  const iniciar = async () => {
    if (corte.current || !anatomia) return;
    const ctrl = new AbortController();
    corte.current = ctrl;
    setEventos([]); setError(null); setCorriendo(true);
    try {
      const res = await fetch('/api/agente/simplificar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify({ runId: run.runId, protegidas: [...protegidas], intentosMax: intentos, generacionesMax: generaciones, margenContornoMm: contorno ? margen : null }),
      });
      if (!res.ok || !res.body) { const d = await res.json().catch(() => null); throw new Error(d?.error ?? `El servidor respondió ${res.status}.`); }
      const lector = res.body.getReader();
      const dec = new TextDecoder();
      let resto = '';
      for (;;) {
        const { value, done } = await lector.read();
        if (done) break;
        resto += dec.decode(value, { stream: true });
        const lineas = resto.split('\n');
        resto = lineas.pop() ?? '';
        for (const l of lineas) {
          if (!l.trim()) continue;
          const e = JSON.parse(l) as EventoSimplificar;
          if (e.tipo === 'version') { const r = PcbQaRun.parse(e.run); runs.current.set(r.runId, r); onCreada(r); }
          if (e.tipo === 'error') setError(e.mensaje);
          setEventos((xs) => [...xs, e]);
        }
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      corte.current = null;
      setCorriendo(false);
    }
  };

  const inicio = eventos.find((e): e is Extract<EventoSimplificar, { tipo: 'inicio' }> => e.tipo === 'inicio');
  const fin = eventos.find((e): e is Extract<EventoSimplificar, { tipo: 'fin' }> => e.tipo === 'fin')?.resumen ?? null;
  const nIntentos = eventos.filter((e) => e.tipo === 'intento').length;
  const nQuitadas = eventos.filter((e) => e.tipo === 'intento' && e.resultado === 'aceptada').length;
  const pasoActivo = !eventos.length ? 0 : fin ? 4 : eventos.some((e) => e.tipo === 'generacion' && e.generacion > 1) ? 4 : 2;
  const candidatas = anatomia ? anatomia.piezas.filter((p) => !protegidas.has(p.referencia)).length : 0;

  return (
    <div className="sp">
      <ol className="sp-pasos" aria-label="Algoritmo de cinco pasos">
        {PASOS.map((p, i) => <li key={p} className={i < pasoActivo ? 'is-hecho' : i === pasoActivo ? 'is-on' : ''}><span className="mono">{i + 1}</span>{p}</li>)}
      </ol>

      {!anatomia && !(carga && 'error' in carga) && <p className="dx-hoja__vacio"><span className="dx-carga" /> Leyendo la anatomía de la placa…</p>}
      {carga && 'error' in carga && <div className="pq-alert pq-alert--bad" role="alert"><p>{carga.error}</p></div>}

      {anatomia && <>
        <section className="sp-req" aria-labelledby="sp-req-t">
          <div className="sp-req__head">
            <span className="eyebrow" id="sp-req-t">1 · Qué debe sobrevivir</span>
            <span className="mono">{protegidas.size} protegidas · {candidatas} candidatas de {anatomia.totales.piezas}</span>
          </div>
          <p className="sp-nota">Marca lo que la placa no puede perder. El resto se intentará quitar, de menor a mayor riesgo. Rol y riesgo son hipótesis por huella, valor y redes: corrígelos aquí si sabes más.</p>
          {RIESGOS.map((g) => {
            const lista = grupos.get(g.id) ?? [];
            if (!lista.length) return null;
            const n = lista.filter((p) => protegidas.has(p.referencia)).length;
            return <div key={g.id} className={`sp-grupo sp-grupo--${g.id}`}>
              <button type="button" className="sp-grupo__head" aria-expanded={abierto === g.id} onClick={() => setAbierto(abierto === g.id ? null : g.id)}>
                <b>{g.nombre}</b><span className="mono">{n}/{lista.length} protegidas</span><small>{g.ayuda}</small>
              </button>
              {abierto === g.id && <>
                <div className="sp-grupo__acciones">
                  <button type="button" className="dx-chip-btn" disabled={corriendo} onClick={() => fijarGrupo(g.id, true)}>Proteger todas</button>
                  <button type="button" className="dx-chip-btn" disabled={corriendo} onClick={() => fijarGrupo(g.id, false)}>Permitir quitar todas</button>
                </div>
                <ul className="sp-piezas">
                  {lista.map((p) => <li key={p.id}>
                    <label title={`Si falta: ${p.siFalta}`}>
                      <input type="checkbox" checked={protegidas.has(p.referencia)} disabled={corriendo} onChange={() => alternar(p.referencia)} />
                      <span className="mono">{p.referencia}</span>
                      <span className="sp-piezas__rol">{p.nombreRol}{p.valor ? ` · ${p.valor}` : ''}</span>
                    </label>
                    {onSeleccionar && <button type="button" className="sp-ver" onClick={() => onSeleccionar(p.id)} aria-label={`Ver ${p.referencia} en la placa`}>ver</button>}
                  </li>)}
                </ul>
              </>}
            </div>;
          })}
        </section>

        <form className="sp-opciones" onSubmit={(e) => { e.preventDefault(); void iniciar(); }}>
          <label className="pq-field"><span>Ensayos con DRC</span><input className="pq-input mono" type="number" min={1} max={150} value={intentos} disabled={corriendo} onChange={(e) => setIntentos(Math.min(150, Math.max(1, Number(e.target.value) || 1)))} /></label>
          <label className="pq-field"><span>Generaciones</span><input className="pq-input mono" type="number" min={1} max={6} value={generaciones} disabled={corriendo} onChange={(e) => setGeneraciones(Math.min(6, Math.max(1, Number(e.target.value) || 1)))} /></label>
          <label className="sp-check"><input type="checkbox" checked={contorno} disabled={corriendo} onChange={(e) => setContorno(e.target.checked)} />Al final, ajustar el contorno al cobre con <input className="pq-input mono sp-margen" type="number" min={0.25} max={20} step={0.25} value={margen} disabled={corriendo || !contorno} onChange={(e) => setMargen(Math.min(20, Math.max(0.25, Number(e.target.value) || 1)))} aria-label="Margen en mm" /> mm</label>
          {contorno && <p className="sp-nota">Cambia la forma de la placa por un rectángulo: deja de servir si debe encajar en una carcasa o un formato estándar.</p>}
          {corriendo
            ? <button type="button" className="dx-btn dx-btn--glass dx-btn--sm" onClick={() => corte.current?.abort()}><span className="dx-btn__label">Detener</span></button>
            : <button type="submit" className="dx-btn dx-btn--primary dx-btn--sm" disabled={!candidatas || run.result === 'tool_error' || run.result === 'not_executed'}><span className="dx-btn__label">{eventos.length ? 'Simplificar de nuevo' : `Simplificar · ${candidatas} candidatas`}</span></button>}
        </form>
      </>}

      {error && <div className="pq-alert pq-alert--bad" role="alert"><p>{error}</p></div>}

      {(eventos.length > 0 || corriendo) && <section className="ar-bitacora" aria-live="polite" aria-busy={corriendo}>
        <div className="ar-bitacora__head">
          <span className="eyebrow">Bitácora · {run.revisionId}</span>
          <span className="mono ar-bitacora__cuenta">{nIntentos} intentos · {nQuitadas} quitadas</span>
        </div>
        {corriendo && <div className="ar-trabajando"><span className="dx-carga" /><span>{inicio ? `Probando ${inicio.candidatas} candidatas; ${inicio.protegidas} protegidas…` : 'Leyendo la placa…'}</span></div>}
        {inicio && <ul className="sp-requisitos">{inicio.requisitos.map((r) => <li key={r}>{r}</li>)}</ul>}
        <ol className="ar-eventos">
          {eventos.map((e, i) => {
            if (e.tipo === 'generacion') return <li key={i} className="ar-ev ar-ev--paso"><span className="mono">Generación {e.generacion}</span><span>{e.piezas} piezas · {e.candidatas} candidatas</span></li>;
            if (e.tipo === 'intento') { const r = RESULTADO[e.resultado]; return <li key={i} className="ar-ev">
              <span className={`status-mark status-mark--${r.clase}`}><i />{r.texto}</span>
              <span className="ar-ev__txt"><b><span className="mono">{e.referencia}</span> · {e.rol}</b><small>{e.motivo}</small></span></li>; }
            if (e.tipo === 'version') { const r = runs.current.get(e.version.runId); return <li key={i} className="ar-ev ar-ev--ok">
              <span className="status-mark status-mark--ok"><i />Versión</span>
              <span className="ar-ev__txt"><b className="mono">{e.version.revisionId}</b><small>{e.version.contorno ? 'Contorno ajustado.' : `Quitadas: ${e.version.quitadas.join(', ')}.`} {e.version.piezas} piezas{e.version.areaMm2 != null ? ` · ${e.version.areaMm2} mm²` : ''}.</small></span>
              {r && <button type="button" className="dx-chip-btn" onClick={() => onAbrir(r)}>Abrir</button>}</li>; }
            if (e.tipo === 'alto') return <li key={i} className="ar-ev ar-ev--alto"><span className="mono">Alto</span><span>{e.motivo}</span></li>;
            return null;
          })}
        </ol>
        <div ref={finRef} />
      </section>}

      {fin && <ResumenFinal fin={fin} runs={runs.current} onAbrir={onAbrir} />}
    </div>
  );
}

function ResumenFinal({ fin, runs, onAbrir }: { fin: ResumenSimplificar; runs: Map<string, PcbQaRun>; onAbrir: (r: PcbQaRun) => void }) {
  const final = fin.final ? runs.get(fin.final.runId) : null;
  const area = (a: number | null) => (a == null ? 'no medida' : `${a} mm²`);
  return (
    <section className="sp-fin" aria-labelledby="sp-fin-t">
      <span className="eyebrow" id="sp-fin-t">Resultado</span>
      <dl className="dx-cifras">
        <div><dt>Piezas antes</dt><dd className="mono">{fin.base.piezas}</dd></div>
        <div className={fin.final && fin.final.piezas < fin.base.piezas ? 'is-ok' : ''}><dt>Piezas después</dt><dd className="mono">{fin.final?.piezas ?? fin.base.piezas}</dd></div>
        <div><dt>Ensayos DRC</dt><dd className="mono">{fin.intentos}</dd></div>
      </dl>
      <p className="sp-nota">Área: {area(fin.base.areaMm2)} → {area(fin.final?.areaMm2 ?? fin.base.areaMm2)}. Parada: {fin.parada}</p>
      {!fin.final && <p>Ninguna variante mejoró la base sin empeorar el DRC: se conserva la base.</p>}
      {final && <button type="button" className="dx-btn dx-btn--primary dx-btn--sm" onClick={() => onAbrir(final)}><span className="dx-btn__label">Abrir la versión más simple · {final.revisionId}</span></button>}
      {fin.quitadas.length > 0 && <>
        <h4 className="sp-fin__t">Antes de fabricarla, ensaya lo que se quitó</h4>
        <ul className="sp-fin__lista">{fin.quitadas.map((q) => <li key={q.referencia}><span className="mono">{q.referencia}</span> <span className="sp-piezas__rol">{q.rol} · g{q.generacion}</span><small>{q.siFalta}</small></li>)}</ul>
      </>}
      {fin.rechazadas.length > 0 && <>
        <h4 className="sp-fin__t">Se quedan ({fin.rechazadas.length})</h4>
        <ul className="sp-fin__lista">{fin.rechazadas.map((r) => <li key={r.referencia}><span className="mono">{r.referencia}</span> <span className="sp-piezas__rol">{RESULTADO[r.resultado].texto}</span><small>{r.motivo}</small></li>)}</ul>
      </>}
      <p className="sp-nota">El DRC comprueba fabricación y conectividad, no la función eléctrica. Cada versión es una revisión nueva: compárala en «Comparar» y decide.</p>
    </section>
  );
}
