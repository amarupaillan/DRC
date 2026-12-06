'use client';

import { useEffect, useState } from 'react';
import type { PcbQaRun } from '@/contracts/pcbqa';
import type { ResultadoControles } from '@/huecos/datos-test/controles';
import type { Metricas } from '@/huecos/metricas/medir';
import type { Origen, ReglasCongeladas } from '@/server/runs/ejecutar';

/** Métricas, reglas congeladas y origen de una corrida real, leídos del servidor. */
export interface Info { metricas: Metricas | null; reglas: ReglasCongeladas | null; origen: Origen | null }

export function useInfoCorrida(run: PcbQaRun | null): Info | null {
  const [info, setInfo] = useState<{ runId: string; info: Info } | null>(null);
  const runId = run && !run.isSampleData ? run.runId : null;
  useEffect(() => {
    if (!runId) return;
    let vivo = true;
    fetch(`/api/pcbqa/metricas?runId=${encodeURIComponent(runId)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Info | null) => { if (vivo && d) setInfo({ runId, info: d }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [runId]);
  return info && info.runId === runId ? info.info : null;
}

const fmt = (n: number | null, u = '') => (n === null ? 'no medido' : `${n}${u}`);

export function FichaMetricas({ info }: { info: Info | null }) {
  if (!info?.metricas) return <p className="dx-nota">Sin métricas: la corrida es de ejemplo o la placa no se pudo medir.</p>;
  const m = info.metricas;
  return (
    <dl className="dx-ficha dx-ficha--grilla">
      <div><dt>Área del contorno</dt><dd className="mono">{fmt(m.areaMm2, ' mm²')}{m.metodoArea === 'caja' ? ' (caja: el contorno no cierra)' : ''}</dd></div>
      <div><dt>Tamaño</dt><dd className="mono">{m.anchoMm === null ? 'no medido' : `${m.anchoMm} × ${m.altoMm} mm`}</dd></div>
      <div><dt>Capas de cobre</dt><dd className="mono">{m.capasCobre ?? 'no medido (el archivo no declara sus capas)'}</dd></div>
      <div><dt>Pistas</dt><dd className="mono">{m.pistas} · {m.largoPistasMm} mm</dd></div>
      <div><dt>Vías</dt><dd className="mono">{m.vias}</dd></div>
      <div><dt>Pads · huellas</dt><dd className="mono">{m.pads} · {m.huellas}</dd></div>
    </dl>
  );
}

export function FichaReglas({ info, rulesHash }: { info: Info | null; rulesHash: string | null }) {
  if (!info?.reglas) return <p className="dx-nota">Reglas congeladas: <span className="mono">{rulesHash ?? 'no registradas'}</span>.</p>;
  const g = info.reglas;
  return (
    <dl className="dx-ficha">
      <div><dt>rulesHash</dt><dd className="mono">{g.rulesHash}</dd></div>
      <div><dt>Fuentes</dt><dd>{g.fuentes.map((f) => <span key={f.tipo} className="mono dx-ficha__fuente">{f.tipo} · {f.sha256.slice(0, 12)}…</span>)}</dd></div>
      {g.reglasPorDefectoDelMotor && <div><dt>Nota</dt><dd>Sin .kicad_pro ni .kicad_dru: el motor usa las reglas de la placa y sus valores por defecto. Las reglas del fabricante no se cargaron.</dd></div>}
    </dl>
  );
}

/** Último resultado de las placas de control (hueco 8) y botón para volver a correrlas. */
export function Controles() {
  const [r, setR] = useState<ResultadoControles | null>(null);
  const [corriendo, setCorriendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch('/api/pcbqa/controles', { cache: 'no-store' }).then((x) => (x.ok ? x.json() : null)).then((d) => { if (vivo) setR(d); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const correr = async () => {
    setCorriendo(true); setError(null);
    try {
      const x = await fetch('/api/pcbqa/controles', { method: 'POST' });
      if (!x.ok) throw new Error(`El servidor respondió ${x.status}.`);
      setR(await x.json());
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setCorriendo(false); }
  };
  return (
    <div className="dx-controles">
      {r ? <>
        <p className="dx-controles__total"><b className={r.aciertos === r.total ? 'is-ok' : 'is-bad'}>{r.aciertos} de {r.total}</b> placas con infracciones conocidas dieron el resultado esperado · <span className="mono">{r.motor}</span></p>
        <ul className="dx-reglas dx-reglas--sin-numero">{r.casos.map((c) => <li key={c.id}><span className={`status-mark status-mark--${c.acierto ? 'ok' : 'bad'}`}><i />{c.acierto ? 'Acierto' : 'Falla'}</span><span><b className="mono">{c.id}</b> · {c.descripcion}{c.motivo ? ` — ${c.motivo}` : ''}</span></li>)}</ul>
      </> : <p className="dx-nota">Las placas de control todavía no se corrieron.</p>}
      {error && <p className="dx-nota" role="alert">{error}</p>}
      <button type="button" className="dx-btn dx-btn--glass dx-btn--sm" onClick={correr} disabled={corriendo} aria-busy={corriendo}><span className="dx-btn__label">{corriendo ? 'Corriendo con KiCad…' : 'Volver a correr los controles'}</span></button>
    </div>
  );
}

interface FichaVista { id: string; titulo: string; disciplina: string; resumen: string; fuente: { nombre: string; url: string | null } }

/** Hueco 10 · fichas de `knowledge/` que aplican a un hallazgo, cada una con su fuente. */
export function FichasHallazgo({ ruleCode, message }: { ruleCode: string; message: string }) {
  const clave = `${ruleCode}|${message}`;
  const [r, setR] = useState<{ clave: string; fichas: FichaVista[]; total: number; detalle: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/conocimiento?ruleCode=${encodeURIComponent(ruleCode)}&message=${encodeURIComponent(message.slice(0, 500))}`, { cache: 'no-store' })
      .then((x) => (x.ok ? x.json() : null))
      .then((d: { fichas?: FichaVista[]; total?: number; detalle?: string } | null) => { if (vivo) setR({ clave: `${ruleCode}|${message}`, fichas: d?.fichas ?? [], total: d?.total ?? d?.fichas?.length ?? 0, detalle: d?.detalle ?? 'La biblioteca no respondió.' }); })
      .catch(() => { if (vivo) setR({ clave: `${ruleCode}|${message}`, fichas: [], total: 0, detalle: 'La biblioteca no respondió.' }); });
    return () => { vivo = false; };
  }, [ruleCode, message]);
  if (!r || r.clave !== clave) return <p className="dx-nota">Buscando fichas que aplican…</p>;
  if (!r.fichas.length) return <p className="dx-nota">{r.detalle}</p>;
  return (<>
    {r.total > r.fichas.length && <p className="dx-nota dx-fichas__total">{r.detalle}</p>}
    <ul className="dx-fichas">
      {r.fichas.map((f) => <li key={f.id}>
        <span className="mono dx-fichas__id">{f.id}</span>
        <span className="dx-fichas__titulo">{f.titulo}</span>
        <span className="dx-fichas__fuente">{f.fuente.url ? <a href={f.fuente.url} target="_blank" rel="noreferrer">{f.fuente.nombre}</a> : f.fuente.nombre}</span>
      </li>)}
    </ul>
  </>);
}
