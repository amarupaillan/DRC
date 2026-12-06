'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import type { AccionRapida, Alcance, PlanHallazgo, ProblemaGeneral } from '@/huecos/agente/acciones';
import type { Evento, Resumen } from '@/huecos/agente/autonomo';
import './acciones.css';

/**
 * Acciones rápidas y agente autónomo.
 * - Por hallazgo: cambios concretos del catálogo, con sus cifras. «Probar» crea una revisión en
 *   una copia, corre el DRC y dice qué resolvió y qué empeoró.
 * - Problemas generales: los hallazgos agrupados por regla, cada grupo con un botón que lanza al agente.
 * - Agente autónomo: prueba cambios en copias hasta que no mejora, con el DRC como juez.
 * Nada se aplica al original. Una persona abre la revisión resultante y decide.
 */

const Svg = ({ children }: { children: ReactNode }) => (
  <svg width={20} height={20} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const IconoAgente = () => <Svg><rect x="4" y="6" width="12" height="9.5" rx="2.5" /><path d="M10 6V3.5M7.5 10.5v.5M12.5 10.5v.5M2 10v2.5M18 10v2.5" /></Svg>;
export const IconoRayo = () => <Svg><path d="M11 2.5 4.5 11h5L9 17.5l6.5-8.5h-5z" /></Svg>;

export interface Planes { porHallazgo: Map<string, PlanHallazgo>; generales: ProblemaGeneral[] }

/** Planes de la corrida real activa. Las corridas de ejemplo no tienen placa en el servidor. */
export function usePlanes(run: PcbQaRun | null): { planes: Planes | null; error: string | null } {
  const [estado, setEstado] = useState<{ runId: string; planes: Planes | null; error: string | null } | null>(null);
  const runId = run && !run.isSampleData && run.result !== 'tool_error' && run.result !== 'not_executed' ? run.runId : null;
  useEffect(() => {
    if (!runId) return;
    let vivo = true;
    fetch(`/api/agente/acciones?runId=${encodeURIComponent(runId)}`, { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.error ?? `El servidor respondió ${r.status}.`);
        return d as { planes: PlanHallazgo[]; generales: ProblemaGeneral[] };
      })
      .then((d) => { if (vivo) setEstado({ runId, planes: { porHallazgo: new Map(d.planes.map((p) => [p.findingId, p])), generales: d.generales }, error: null }); })
      .catch((e: unknown) => { if (vivo) setEstado({ runId, planes: null, error: e instanceof Error ? e.message : String(e) }); });
    return () => { vivo = false; };
  }, [runId]);
  return estado && estado.runId === runId ? { planes: estado.planes, error: estado.error } : { planes: null, error: null };
}

const CONFIANZA: Record<AccionRapida['confianza'], string> = { alta: 'Más probable', media: 'Probable', baja: 'Intento' };

interface Probada { run: PcbQaRun; resueltos: number; nuevos: number; comparable: boolean; descripcion: string; reutilizada: boolean }

/**
 * Hijas ya creadas en esta pestaña por (revisión base, cambio). Sobrevive a cerrar y reabrir el hallazgo:
 * «Probar» no vuelve a crear otra hija de la misma aceptación (#33). Entre pestañas o sesiones lo
 * resuelve el servidor, que devuelve la hija existente con `reutilizada: true`.
 */
const creadas = new Map<string, Probada>();
const claveProbada = (runId: string, a: AccionRapida) => `${runId}|${JSON.stringify(a.cambio)}`;

/** Lista de acciones rápidas de un hallazgo, dentro de su detalle. */
export function AccionesHallazgo({ run, plan, onCreada, onAbrir, onAgente }: {
  run: PcbQaRun; plan: PlanHallazgo | undefined; onCreada: (r: PcbQaRun) => void; onAbrir: (r: PcbQaRun) => void; onAgente: (a: Alcance) => void;
}) {
  const [probando, setProbando] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [, setVersion] = useState(0);

  if (run.isSampleData) return <p className="ar-nota">Acciones rápidas: esta revisión es de ejemplo y no tiene placa en el servidor. Sube una placa real para probarlas.</p>;
  if (!plan) return <p className="ar-nota" aria-busy="true">Buscando acciones rápidas…</p>;

  const probar = async (a: AccionRapida) => {
    setProbando(a.id);
    try {
      const res = await fetch('/api/pcbqa/edicion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRunId: run.runId, cambio: a.cambio }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? `El servidor respondió ${res.status}.`);
      const nuevo = PcbQaRun.parse(d.run), c = PcbQaComparison.parse(d.comparacion);
      creadas.set(claveProbada(run.runId, a), { run: nuevo, comparable: c.comparable, descripcion: String(d.descripcion ?? ''), reutilizada: d.reutilizada === true,
        resueltos: c.items.filter((i) => i.status === 'resolved').length, nuevos: c.items.filter((i) => i.status === 'new').length });
      setErrores((x) => { const resto = { ...x }; delete resto[a.id]; return resto; });
      setVersion((v) => v + 1);
      onCreada(nuevo);
    } catch (e) {
      setErrores((x) => ({ ...x, [a.id]: e instanceof Error ? e.message : String(e) }));
    } finally {
      setProbando(null);
    }
  };

  return (
    <div className="ar-hallazgo">
      <div className="ar-hallazgo__head"><span className="eyebrow">Acciones rápidas</span>
        {plan.acciones.length > 0 && <button type="button" className="ar-link" onClick={() => onAgente({ tipo: 'hallazgo', findingId: plan.findingId })}><IconoAgente />Que lo resuelva el agente</button>}
      </div>
      {plan.acciones.length === 0 ? <p className="ar-nota">{plan.sinArreglo}</p> : <ul className="ar-acciones">
        {plan.acciones.map((a) => {
          const h = creadas.get(claveProbada(run.runId, a)) ?? null;
          const error = errores[a.id];
          return <li key={a.id} className="ar-accion">
            <div className="ar-accion__txt">
              <b>{a.titulo}</b>
              <span className={`ar-conf ar-conf--${a.confianza}`}>{CONFIANZA[a.confianza]}</span>
              <p>{a.detalle}</p>
              <p className="ar-accion__riesgo">{a.riesgo}</p>
            </div>
            {!h && <button type="button" className="dx-btn dx-btn--glass dx-btn--sm ar-accion__btn" disabled={probando !== null} aria-busy={probando === a.id} onClick={() => probar(a)}>
              <span className="dx-btn__label">{probando === a.id ? 'Midiendo…' : error ? 'Volver a intentar' : 'Probar'}</span>
            </button>}
            {error && !h && <p className="ar-resultado is-bad" role="alert">{error}</p>}
            {h && <div className="ar-resultado" role="status">
                  <span className={`status-mark status-mark--${!h.comparable ? 'warn' : h.nuevos ? 'bad' : h.resueltos ? 'ok' : 'idle'}`}><i />
                    {!h.comparable ? 'No comparable' : h.nuevos ? `Crea ${h.nuevos} nuevo${h.nuevos === 1 ? '' : 's'}` : h.resueltos ? `Resuelve ${h.resueltos}` : 'Sin cambio en el DRC'}
                    {h.comparable && h.nuevos > 0 && h.resueltos > 0 ? ` · resuelve ${h.resueltos}` : ''}</span>
                  <span className="mono ar-resultado__rev">{h.reutilizada ? 'Ya existía: ' : ''}{h.run.revisionId}</span>
                  <button type="button" className="ar-link" onClick={() => onAbrir(h.run)}>Abrir revisión</button>
                </div>}
          </li>;
        })}
      </ul>}
    </div>
  );
}

/** Problemas generales: hallazgos agrupados por regla, con un botón que lanza al agente sobre el grupo. */
export function ProblemasGenerales({ planes, run, onAgente, compacto = false }: { planes: Planes | null; run: PcbQaRun; onAgente: (a: Alcance) => void; compacto?: boolean }) {
  if (run.isSampleData || !planes || planes.generales.length === 0) return null;
  const arreglables = planes.generales.reduce((s, g) => s + g.arreglables, 0);
  // Con un hallazgo abierto, los grupos se reducen a botones para dejarle espacio a la lista.
  if (compacto) {
    const conArreglo = planes.generales.filter((g) => g.arreglables > 0);
    if (!conArreglo.length) return null;
    return <div className="ar-generales ar-generales--compacto" aria-label="Problemas generales">
      <span className="eyebrow">Resolver</span>
      {conArreglo.map((g) => <button key={g.ruleCode} type="button" className="ar-rapido ar-rapido--chip" onClick={() => onAgente(g.alcance)} title={`El agente prueba cambios para ${g.hallazgos} hallazgos de ${g.titulo}, en copias`}>
        <IconoRayo /><span>{g.titulo}</span><span className="mono">{g.hallazgos}</span></button>)}
    </div>;
  }
  return (
    <div className="ar-generales" aria-label="Problemas generales">
      <div className="ar-generales__head">
        <span className="eyebrow">Problemas generales</span>
        <span className="ar-generales__total mono">{arreglables} con arreglo</span>
      </div>
      <ul>
        {planes.generales.map((g) => <li key={g.ruleCode}>
          <span className="ar-generales__n mono">{g.hallazgos}</span>
          <span className="ar-generales__txt"><b>{g.titulo}</b><small>{g.nota}</small></span>
          {g.arreglables > 0
            ? <button type="button" className="ar-rapido" onClick={() => onAgente(g.alcance)} title={`El agente prueba cambios para los ${g.hallazgos} hallazgos de ${g.titulo}, en copias`}><IconoRayo /><span>Resolver</span></button>
            : <span className="ar-generales__kicad mono" title={g.nota}>KiCad</span>}
        </li>)}
      </ul>
    </div>
  );
}

const ALCANCES: { id: string; nombre: string; alcance: (run: PcbQaRun) => Alcance }[] = [
  { id: 'todos', nombre: 'Todos los hallazgos', alcance: () => ({ tipo: 'todos' }) },
  { id: 'errores', nombre: 'Solo errores', alcance: () => ({ tipo: 'errores' }) },
];
const nombreAlcance = (a: Alcance) => a.tipo === 'todos' ? 'todos los hallazgos' : a.tipo === 'errores' ? 'solo errores' : a.tipo === 'regla' ? `regla ${a.ruleCode}` : `hallazgo ${a.findingId}`;
const RESULTADO: Record<Extract<Evento, { tipo: 'intento' }>['resultado'], { clase: string; texto: string }> = {
  mejora: { clase: 'ok', texto: 'Mejora' }, empeora: { clase: 'bad', texto: 'Empeora' }, igual: { clase: 'idle', texto: 'Igual' },
  no_aplica: { clase: 'idle', texto: 'No aplica' }, error_motor: { clase: 'warn', texto: 'Motor' },
};

export interface Pedido { alcance: Alcance; n: number }

/**
 * Panel del agente autónomo. `pedido` cambia cuando la persona pulsa un botón rápido: el agente
 * arranca solo con ese alcance. Trabaja sobre la revisión que estaba activa al empezar.
 */
export function AgenteAutonomo({ run, pedido, onCreada, onAbrir }: { run: PcbQaRun | null; pedido: Pedido | null; onCreada: (r: PcbQaRun) => void; onAbrir: (r: PcbQaRun) => void }) {
  const [alcance, setAlcance] = useState<Alcance>({ tipo: 'todos' });
  const [pasos, setPasos] = useState(5);
  const [corriendo, setCorriendo] = useState(false);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [base, setBase] = useState<PcbQaRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const corte = useRef<AbortController | null>(null);
  const atendido = useRef(0);
  const finRef = useRef<HTMLDivElement>(null);
  const finalRef = useRef<HTMLDivElement>(null);
  const terminado = eventos.some((e) => e.tipo === 'fin');

  const iniciar = useCallback(async (desde: PcbQaRun, a: Alcance) => {
    if (corte.current) return;
    const ctrl = new AbortController();
    corte.current = ctrl;
    setAlcance(a); setBase(desde); setEventos([]); setError(null); setCorriendo(true);
    try {
      const res = await fetch('/api/agente/autonomo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ runId: desde.runId, alcance: a, pasosMax: pasos }), signal: ctrl.signal });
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
          const e = JSON.parse(l) as Evento;
          setEventos((xs) => [...xs, e]);
          if (e.tipo === 'fin' && e.run) onCreada(PcbQaRun.parse(e.run));
          if (e.tipo === 'error') setError(e.mensaje);
        }
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      corte.current = null;
      setCorriendo(false);
    }
  }, [pasos, onCreada]);

  // Un botón rápido del panel arranca al agente con su alcance.
  useEffect(() => {
    if (!pedido || pedido.n === atendido.current || !run || run.isSampleData) return;
    atendido.current = pedido.n;
    const t = setTimeout(() => { void iniciar(run, pedido.alcance); }, 0);
    return () => clearTimeout(t);
  }, [pedido, run, iniciar]);

  useEffect(() => {
    const suave = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    (terminado ? finalRef : finRef).current?.scrollIntoView({ block: terminado ? 'start' : 'nearest', behavior: suave });
  }, [eventos.length, terminado]);

  if (!run && !base) return <p className="dx-hoja__vacio">Elige una revisión para que el agente trabaje sobre ella.</p>;
  const fin = eventos.find((e): e is Extract<Evento, { tipo: 'fin' }> => e.tipo === 'fin');
  const inicio = eventos.find((e): e is Extract<Evento, { tipo: 'inicio' }> => e.tipo === 'inicio');
  const intentos = eventos.filter((e) => e.tipo === 'intento').length;
  const aceptados = eventos.filter((e) => e.tipo === 'aceptado').length;
  const ejemplo = !!run?.isSampleData;
  const sinMotor = run?.result === 'tool_error' || run?.result === 'not_executed';
  const alcanceSelect = alcance.tipo === 'todos' || alcance.tipo === 'errores' ? alcance.tipo : 'pedido';

  return (
    <div className="ar-agente">
      <div className="ar-agente__intro">
        <span className="eyebrow">Cómo trabaja</span>
        <p>Prueba cambios del catálogo (mover o afinar pistas, mover huellas, ajustar el borde) en <b>copias</b> de la placa. Corre el DRC de KiCad en cada intento y se queda con el que resuelve más sin crear hallazgos nuevos. Repite hasta que nada mejora.</p>
        <p className="ar-nota">No llama a un modelo de lenguaje: el motor decide. La placa original no cambia; al final tú abres la revisión y decides.</p>
      </div>

      <form className="ar-agente__form" onSubmit={(e) => { e.preventDefault(); if (run) void iniciar(run, alcance); }}>
        <label className="pq-field"><span>Alcance</span>
          <select className="pq-input" value={alcanceSelect} disabled={corriendo} onChange={(e) => { const x = ALCANCES.find((y) => y.id === e.target.value); if (x && run) setAlcance(x.alcance(run)); }}>
            {ALCANCES.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            {alcanceSelect === 'pedido' && <option value="pedido">{nombreAlcance(alcance)}</option>}
          </select>
        </label>
        <label className="pq-field"><span>Pasos máximos</span>
          <input className="pq-input mono" type="number" min={1} max={8} value={pasos} disabled={corriendo} onChange={(e) => setPasos(Math.min(8, Math.max(1, Number(e.target.value) || 1)))} />
        </label>
        {corriendo
          ? <button type="button" className="dx-btn dx-btn--glass dx-btn--sm" onClick={() => corte.current?.abort()}><span className="dx-btn__label">Detener</span></button>
          : <button type="submit" className="dx-btn dx-btn--primary dx-btn--sm" disabled={!run || ejemplo || sinMotor || run.findings.length === 0}
              title={ejemplo ? 'Revisión de ejemplo: no hay placa en el servidor' : sinMotor ? 'La corrida no tiene resultado del motor' : undefined}>
              <span className="dx-btn__label">{eventos.length ? 'Volver a resolver' : 'Resolver con el agente'}</span><span className="dx-btn__icon"><IconoAgente /></span>
            </button>}
        {ejemplo && <p className="ar-nota">Revisión de ejemplo: sube una placa real para usar el agente.</p>}
      </form>

      {error && <div className="pq-alert pq-alert--bad" role="alert"><p>{error}</p></div>}

      {(eventos.length > 0 || corriendo) && <section className="ar-bitacora" aria-live="polite" aria-busy={corriendo}>
        <div className="ar-bitacora__head">
          <span className="eyebrow">Bitácora{base ? ` · ${base.revisionId}` : ''}</span>
          <span className="mono ar-bitacora__cuenta">{intentos} intentos · {aceptados} aceptados</span>
        </div>
        {corriendo && <div className="ar-trabajando"><span className="dx-carga" /><span>{inicio ? `Trabajando en ${inicio.objetivo} hallazgo${inicio.objetivo === 1 ? '' : 's'} (${nombreAlcance(inicio.alcance)})…` : 'Preparando…'}</span></div>}
        <ol className="ar-eventos">
          {eventos.map((e, i) => {
            if (e.tipo === 'paso') return <li key={i} className="ar-ev ar-ev--paso"><span className="mono">Paso {e.paso}</span><span>{e.abiertos} abiertos · {e.candidatos} cambios a probar</span></li>;
            if (e.tipo === 'intento') { const r = RESULTADO[e.resultado]; return <li key={i} className="ar-ev">
              <span className={`status-mark status-mark--${r.clase}`}><i />{r.texto}</span><span className="ar-ev__txt"><b>{e.titulo}</b><small>{e.nota}</small></span></li>; }
            if (e.tipo === 'aceptado') return <li key={i} className="ar-ev ar-ev--ok"><span className="status-mark status-mark--ok"><i />Aceptado</span><span className="ar-ev__txt"><b>{e.titulo}</b><small>{e.descripcion} Quedan {e.restantes}.</small></span></li>;
            if (e.tipo === 'alto') return <li key={i} className="ar-ev ar-ev--alto"><span className="mono">Alto</span><span>{e.motivo}</span></li>;
            return null;
          })}
        </ol>
        <div ref={finRef} />
      </section>}

      {fin && <div ref={finalRef}><ResultadoAgente fin={fin} onAbrir={onAbrir} /></div>}
    </div>
  );
}

function ResultadoAgente({ fin, onAbrir }: { fin: Extract<Evento, { tipo: 'fin' }>; onAbrir: (r: PcbQaRun) => void }) {
  const r: Resumen = fin.resumen;
  const nuevos = fin.comparacion?.items.filter((i) => i.status === 'new').length ?? 0;
  return (
    <section className="ar-final" aria-labelledby="ar-final-t">
      <span className="eyebrow">Resultado</span>
      <h3 id="ar-final-t">{fin.run ? `Revisión ${fin.run.revisionId} lista para revisar` : 'Sin revisión nueva'}</h3>
      <dl className="dx-cifras">
        <div className={r.resueltos ? 'is-ok' : ''}><dt>Resueltos</dt><dd className="mono">{r.resueltos}<small>/{r.objetivo}</small></dd></div>
        <div className={r.restantes ? 'is-warn' : ''}><dt>Quedan</dt><dd className="mono">{r.restantes}</dd></div>
        <div className={nuevos ? 'is-bad' : ''}><dt>Nuevos</dt><dd className="mono">{nuevos}</dd></div>
      </dl>
      {r.pasos.length > 0 && <ol className="ar-final__pasos">{r.pasos.map((p, i) => <li key={i}><span className="mono">{String(i + 1).padStart(2, '0')}</span><span>{p.descripcion}</span></li>)}</ol>}
      <p className="ar-nota">{r.motivoAlto} {r.intentos} intentos medidos con KiCad.</p>
      {fin.run && <div className="ar-final__acciones">
        <button type="button" className="dx-btn dx-btn--primary dx-btn--sm" onClick={() => onAbrir(fin.run!)}><span className="dx-btn__label">Abrir revisión</span></button>
        <a className="dx-btn dx-btn--glass dx-btn--sm" href={`/api/pcbqa/board?runId=${encodeURIComponent(fin.run.runId)}&formato=kicad`} download={`${fin.run.revisionId}.kicad_pcb`}><span className="dx-btn__label">Descargar .kicad_pcb</span></a>
      </div>}
      <p className="ar-nota">El DRC no comprueba que la placa funcione. Revisa los cambios en la placa antes de llevarlos a tu diseño.</p>
    </section>
  );
}
