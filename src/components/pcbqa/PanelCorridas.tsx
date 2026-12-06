'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { PcbQaRun } from '@/contracts/pcbqa';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import type { FichaGuardada, Respuestas } from '@/huecos/contexto/entrevista';
import { ChatContexto, MIME_HALLAZGO } from './ChatContexto';
import { Comparacion } from './Comparacion';
import { FormSubida } from './Corridas';
import { cargarFuente, type Fuente } from './datos';
import { Decisiones } from './Decisiones';
import { Entrevista } from './Entrevista';
import { FlujoAgente } from './FlujoAgente';
import { FondoVivo, pulsar } from './FondoVivo';
import { Severidad } from './etiquetas';
import { IconoAdjuntar, IconoChat, IconoComparar, IconoContexto, IconoDecisiones, IconoFlecha, IconoMarco, IconoPropuesta, IconoRevision, IconoSubir } from './iconos';
import { VisorPlaca } from './VisorPlaca';
import { VistaRaspberry } from './VistaRaspberry';
import './panel.css';
import './estudio.css';

type Estado = { tipo: 'cargando' } | { tipo: 'error'; motivo: string } | { tipo: 'listo'; fuente: Fuente };
type Fase = 'revision' | 'drc' | 'erc' | 'propuesta' | 'comparar';
type Vista = 'contexto' | 'revision' | 'propuesta' | 'comparar' | 'decisiones' | 'subir';

const RESULTADO: Record<PcbQaRun['result'], { estado: string; clase: string }> = {
  no_findings: { estado: 'Sin entradas', clase: 'ok' },
  findings: { estado: 'Con hallazgos', clase: 'bad' },
  tool_error: { estado: 'Error del motor', clase: 'bad' },
  not_executed: { estado: 'No ejecutada', clase: 'idle' },
};

const VISTAS: { id: Vista; nombre: string; hash: string; icono: ReactNode }[] = [
  { id: 'contexto', nombre: 'Contexto', hash: '#contexto', icono: <IconoContexto /> },
  { id: 'revision', nombre: 'Revisión', hash: '#revision', icono: <IconoRevision /> },
  { id: 'propuesta', nombre: 'Propuesta', hash: '#propuesta', icono: <IconoPropuesta /> },
  { id: 'comparar', nombre: 'Comparar', hash: '#comparacion', icono: <IconoComparar /> },
  { id: 'decisiones', nombre: 'Decisiones', hash: '#decisiones', icono: <IconoDecisiones /> },
  { id: 'subir', nombre: 'Subir', hash: '#subir-revision', icono: <IconoSubir /> },
];
const vistaDeHash = (h: string): Vista | null => VISTAS.find((v) => v.hash === h)?.id ?? null;
const RASPBERRY = '__raspberry_cm4io__';
const ANGOSTO = '(max-width: 1180px)';
const suscribirAngosto = (cb: () => void) => { const mq = matchMedia(ANGOSTO); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb); };

/** Cifra que cuenta hasta su valor al cambiar. Con reduced-motion aparece directa. */
function Cifra({ valor }: { valor: number }) {
  const [vista, setVista] = useState(valor);
  const previo = useRef(valor);
  useEffect(() => {
    const desde = previo.current;
    previo.current = valor;
    if (desde === valor || matchMedia('(prefers-reduced-motion: reduce)').matches) { setVista(valor); return; }
    const t0 = performance.now();
    let raf = 0;
    const paso = (t: number) => {
      const k = Math.min((t - t0) / 600, 1);
      const e = 1 - Math.pow(1 - k, 4);
      setVista(Math.round(desde + (valor - desde) * e));
      if (k < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [valor]);
  return <>{vista}</>;
}

/** Luz que sigue al puntero en toda superficie con [data-spotlight]. Un solo oyente para el panel. */
function moverLuz(e: ReactPointerEvent<HTMLDivElement>) {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-spotlight]');
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${e.clientX - r.left}px`);
  el.style.setProperty('--my', `${e.clientY - r.top}px`);
}

export function PanelCorridas({ boards, contrato }: { boards: Record<string, Board>; contrato: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const [runId, setRunId] = useState<string | null>(null);
  const [findingId, setFindingId] = useState<string | null>(null);
  const [fase, setFase] = useState<Fase>('drc');
  const [vista, setVista] = useState<Vista>('revision');
  const [vistaRaspberry, setVistaRaspberry] = useState(false);
  const [versionDecisiones, setVersionDecisiones] = useState(0);
  // 'auto': abierto en pantallas anchas, cerrado en angostas (donde es una hoja encima).
  const [chat, setChat] = useState<'auto' | 'abierto' | 'cerrado'>('auto');
  const [adjuntos, setAdjuntos] = useState<string[]>([]);
  // Ficha de producto: la última guardada en el servidor y las respuestas en curso de la entrevista.
  // Viven aquí para que cambiar de vista no pierda el avance.
  const [ficha, setFicha] = useState<FichaGuardada | null>(null);
  const [respuestas, setRespuestas] = useState<Respuestas>({});
  useEffect(() => {
    let vivo = true;
    fetch('/api/contexto/ficha', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ficha: FichaGuardada | null } | null) => { if (vivo && d?.ficha) setFicha(d.ficha); })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  const leer = useCallback(() => {
    cargarFuente()
      .then((fuente) => {
        setEstado({ tipo: 'listo', fuente });
        setRunId((actual) => actual && fuente.runs.some((r) => r.runId === actual) ? actual : fuente.runs[0]?.runId ?? null);
      })
      .catch((e: unknown) => setEstado({ tipo: 'error', motivo: e instanceof Error ? e.message : String(e) }));
  }, []);
  useEffect(leer, [leer]);

  // La vista vive en el hash: los enlaces #comparacion, #decisiones y #subir-revision siguen funcionando.
  useEffect(() => {
    const leerHash = () => { const v = vistaDeHash(location.hash); if (v) setVista(v); };
    leerHash();
    addEventListener('hashchange', leerHash);
    return () => removeEventListener('hashchange', leerHash);
  }, []);
  const angosto = useSyncExternalStore(suscribirAngosto, () => matchMedia(ANGOSTO).matches, () => false);
  const chatAbierto = chat === 'auto' ? !angosto : chat === 'abierto';
  const setChatAbierto = (v: boolean | ((a: boolean) => boolean)) => setChat(typeof v === 'function' ? (v(chatAbierto) ? 'abierto' : 'cerrado') : v ? 'abierto' : 'cerrado');

  const irA = (v: Vista) => {
    setVista(v);
    const hash = VISTAS.find((x) => x.id === v)?.hash ?? '';
    if (location.hash !== hash) history.replaceState(null, '', hash);
    document.getElementById('contenido')?.scrollTo({ top: 0 });
    pulsar(0.08, 0.3);
  };
  const reintentar = () => { setEstado({ tipo: 'cargando' }); leer(); };
  const elegirCorrida = (id: string) => { setRunId(id); setFindingId(null); setFase('drc'); setAdjuntos([]); };
  const agregar = (run: PcbQaRun) => {
    setEstado((e) => e.tipo === 'listo' ? { tipo: 'listo', fuente: { ...e.fuente, runs: [run, ...e.fuente.runs.filter((r) => r.runId !== run.runId)] } } : e);
    elegirCorrida(run.runId);
    irA('revision');
  };
  const seleccionar = (id: string) => { setFindingId(id); setFase('drc'); pulsar(0.42, 0.55); };
  const adjuntar = (id: string) => setAdjuntos((a) => a.includes(id) ? a : [...a, id]);
  const quitar = (id: string) => setAdjuntos((a) => a.filter((x) => x !== id));

  const fuente = estado.tipo === 'listo' ? estado.fuente : null;
  const run = vistaRaspberry || !fuente ? null : fuente.runs.find((r) => r.runId === runId) ?? null;
  const selected = run?.findings.find((f) => f.findingId === findingId) ?? null;
  const errors = run?.findings.filter((f) => f.severity === 'error') ?? [];
  const warnings = run?.findings.filter((f) => f.severity === 'warning') ?? [];
  const board = run?.isSampleData ? boards[run.revisionId] ?? null : null;
  const drc = run ? RESULTADO[run.result] : { estado: 'Sin corrida', clase: 'idle' };

  const fases: { id: Fase; numero: string; nombre: string; estado: string; clase: string; resumen: string }[] = [
    { id: 'revision', numero: '01', nombre: 'Revisión', estado: run ? 'Lista' : 'Sin datos', clase: run ? 'ok' : 'idle', resumen: run ? `${run.revisionId} · ${run.inputs.board.bytes.toLocaleString('es-CL')} B` : 'Sube una placa' },
    { id: 'drc', numero: '02', nombre: 'DRC', estado: drc.estado, clase: drc.clase, resumen: run ? `${errors.length} ${errors.length === 1 ? 'error' : 'errores'} · ${warnings.length} ${warnings.length === 1 ? 'aviso' : 'avisos'}` : 'Sin corrida' },
    { id: 'erc', numero: '03', nombre: 'ERC', estado: 'No ejecutada', clase: 'idle', resumen: 'Esta corrida es DRC' },
    { id: 'propuesta', numero: '04', nombre: 'Propuesta', estado: selected ? 'Disponible' : 'Pendiente', clase: selected ? 'action' : 'idle', resumen: selected ? 'Revisar hallazgo' : 'Selecciona un hallazgo' },
    { id: 'comparar', numero: '05', nombre: 'Comparar', estado: 'A demanda', clase: 'action', resumen: 'Revisiones del proyecto' },
  ];
  const seleccionarFase = (id: Fase) => {
    if (id === 'propuesta') return irA('propuesta');
    if (id === 'comparar') return irA('comparar');
    if (id === 'revision' && !run) return irA('subir');
    setFase(id);
  };

  const titulo = vistaRaspberry ? 'Raspberry Pi CM4 IO' : run?.revisionLabel || run?.projectId || 'Revisión de PCB';
  const numeroVista = String(VISTAS.findIndex((v) => v.id === vista) + 1).padStart(2, '0');

  return (
    <div className={`dx${chatAbierto ? ' dx--chat' : ''}`} onPointerMove={moverLuz}>
      <FondoVivo />
      <a className="dx-skip" href="#contenido">Saltar al contenido</a>

      <aside className="dx-rail" aria-label="Navegación del panel">
        <Link href="/" className="dx-rail__marca" aria-label="DRC · ir al marco"><span>DRC</span></Link>
        <nav className="dx-rail__nav" aria-label="Vistas">
          {VISTAS.map((v) => <a key={v.id} href={v.hash} className={`dx-rail__item${vista === v.id ? ' is-active' : ''}`} aria-current={vista === v.id ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); irA(v.id); }}>
            {v.icono}<span>{v.nombre}</span>
          </a>)}
        </nav>
        <div className="dx-rail__pie">
          <Link href="/" className="dx-rail__item">{<IconoMarco />}<span>Marco</span></Link>
        </div>
      </aside>

      <header className="dx-top">
        <div className="dx-top__miga">
          <span className="mono dx-top__n">{numeroVista}</span>
          <span className="dx-top__vista">{VISTAS.find((v) => v.id === vista)?.nombre}</span>
          {run && <><span className="dx-top__sep">/</span><span className="mono dx-top__run">{run.projectId} · {run.revisionId}</span></>}
        </div>
        {fuente?.origen === 'ejemplo' && !vistaRaspberry && vista !== 'contexto' && <span className="dx-muestra" role="status" title="La corrida proviene de datos de muestra; el motor no la produjo en esta sesión."><i />Datos de ejemplo</span>}
        <label className="dx-picker">
          <span className="sr-only">Placa o revisión activa</span>
          <select className="mono" value={vistaRaspberry ? RASPBERRY : runId ?? ''} disabled={!fuente}
            onChange={(e) => { if (e.target.value === RASPBERRY) setVistaRaspberry(true); else { setVistaRaspberry(false); elegirCorrida(e.target.value); } irA('revision'); }}>
            <option value="">Sin revisión</option>
            <option value={RASPBERRY}>Raspberry Pi CM4 IO · solo vista</option>
            {fuente?.runs.map((r) => <option key={r.runId} value={r.runId}>{r.projectId} / {r.revisionId} · {r.runId.slice(0, 10)}{r.isSampleData ? ' · EJEMPLO' : ''}</option>)}
          </select>
        </label>
        <span className="mono dx-top__contrato">{contrato}</span>
        <button type="button" className={`dx-icon-btn dx-top__chat${chatAbierto ? ' is-on' : ''}`} onClick={() => setChatAbierto((a) => !a)} aria-pressed={chatAbierto} aria-label={chatAbierto ? 'Ocultar chat de contexto' : 'Mostrar chat de contexto'}>
          <IconoChat />{adjuntos.length > 0 && <b className="dx-badge mono">{adjuntos.length}</b>}
        </button>
      </header>

      <main className="dx-main" id="contenido" tabIndex={-1}>
        {vista !== 'contexto' && estado.tipo === 'cargando' && <div className="dx-carga" aria-busy="true"><span className="dx-carga__barra" /><p>Cargando revisiones…</p></div>}
        {vista !== 'contexto' && estado.tipo === 'error' && <div className="dx-vacio" role="alert"><span className="status-mark status-mark--bad"><i />Sin datos</span><h2>No se pudieron cargar las corridas</h2><p>{estado.motivo}</p><button className="dx-btn dx-btn--glass" type="button" onClick={reintentar}><span className="dx-btn__label">Reintentar</span></button></div>}

        {(fuente || vista === 'contexto') && <div key={vista + (vistaRaspberry ? '-rpi' : '')} className="dx-view">
          {vista === 'contexto' && <Entrevista respuestas={respuestas} onRespuestas={setRespuestas} anterior={ficha} onGuardada={setFicha} />}

          {fuente && <>
          {vista === 'revision' && <>
            <div className="dx-head">
              <div className="dx-head__label"><span className="eyebrow">Espacio de revisión</span><span className="mono dx-head__id">{run ? run.runId : vistaRaspberry ? 'solo vista' : '—'}</span></div>
              <div className="dx-head__titulo">
                <h1>{titulo}</h1>
                <p>{vistaRaspberry ? 'Diseño descargado · vista 2D · sin test ejecutado' : run
                  ? <><span className="mono">{run.projectId}</span><span className="dx-sep">/</span>revisión <span className="mono">{run.revisionId}</span><span className="dx-sep">·</span>motor <span className="mono">{run.engine.name} {run.engine.version}</span></>
                  : 'Selecciona o sube una revisión para comenzar.'}</p>
              </div>
            </div>

            {vistaRaspberry ? <div className="dx-card dx-raspberry"><VistaRaspberry /><button type="button" className="dx-btn dx-btn--ghost" onClick={() => setVistaRaspberry(false)}><span className="dx-btn__label">Volver a la corrida</span></button></div>
            : !run ? <section className="dx-vacio"><span className="eyebrow">Sin revisión</span><h2>Comienza con una placa</h2><p>Sube un archivo KiCad para crear una corrida DRC y recorrer sus resultados.</p><button type="button" className="dx-btn dx-btn--primary" onClick={() => irA('subir')}><span className="dx-btn__label">Subir placa</span><span className="dx-btn__icon"><IconoFlecha /></span></button></section>
            : <>
              <nav className="dx-fases" aria-label="Fases de revisión">
                {fases.map((p, i) => <button key={p.id} type="button" className={`dx-fase${fase === p.id ? ' is-active' : ''}`} onClick={() => seleccionarFase(p.id)} aria-current={fase === p.id ? 'step' : undefined} style={{ ['--i' as string]: i }}>
                  <span className="dx-fase__n mono">{p.numero}</span>
                  <strong>{p.nombre}</strong>
                  <span className={`status-mark status-mark--${p.clase}`}><i />{p.estado}</span>
                  <span className="dx-fase__resumen">{p.resumen}</span>
                </button>)}
              </nav>

              <div className="dx-kpis">
                <div className={`dx-kpi dx-kpi--estado status-mark--${drc.clase}`}><span className="eyebrow">Resultado del motor</span><b className={`status-mark status-mark--${drc.clase}`}><i />{drc.estado}</b><small>«Sin entradas» no significa que la placa funcione.</small></div>
                <div className={`dx-kpi${errors.length ? ' dx-kpi--bad' : ''}`}><span className="eyebrow">Errores</span><b className="mono"><Cifra valor={errors.length} /></b></div>
                <div className={`dx-kpi${warnings.length ? ' dx-kpi--warn' : ''}`}><span className="eyebrow">Avisos</span><b className="mono"><Cifra valor={warnings.length} /></b></div>
                <div className="dx-kpi"><span className="eyebrow">En placa</span><b className="mono"><Cifra valor={run.findings.filter((f) => f.location).length} /><small>/{run.findings.length}</small></b></div>
              </div>

              {fase === 'erc' ? <section className="dx-card dx-fase-panel" aria-live="polite"><span className="status-mark status-mark--idle"><i />No ejecutada</span><h2>El ERC no se ejecutó en esta corrida</h2><p>La revisión contiene una comprobación DRC de placa. No hay reporte ERC asociado: no se muestran errores ni se estima un resultado.</p><span className="mono">{run.coverage.notChecked.find((x) => /ERC|schematic/i.test(x)) ?? 'ERC no está incluido en el alcance de esta corrida.'}</span></section>
              : <div className="dx-grid">
                <section className="dx-card dx-placa" aria-labelledby="placa-titulo" data-spotlight>
                  <div className="dx-card__head"><div><span className="eyebrow">Vista de placa</span><h2 id="placa-titulo">{board ? 'Geometría KiCad · 2D' : 'Vista 2D'}</h2></div>
                    <div className="dx-segment" aria-label="Modo de vista"><button type="button" className="is-active" aria-pressed="true">2D</button><button type="button" disabled title="El render 3D aún no está conectado">3D</button></div></div>
                  <div className="dx-placa__stage">
                    <VisorPlaca board={board} findings={run.findings} selectedId={findingId} onSelect={seleccionar} />
                    {board && <div className="board-legend"><span><i className="legend-diamond" /> Error</span><span><i className="legend-triangle" /> Aviso</span><span className="mono">mm</span></div>}
                  </div>
                  <div className="dx-card__pie"><span>{board ? `Fixture ${run.revisionId} · ${board.copperLayers.length} capas de cobre` : 'La corrida no expone geometría.'}</span><span className="mono">{run.inputs.board.sha256.slice(0, 12)}…</span></div>
                </section>

                <aside className="dx-card dx-hallazgos" aria-labelledby="hallazgos-titulo">
                  <div className="dx-card__head"><div><span className="eyebrow">Test 02 · DRC</span><h2 id="hallazgos-titulo">Hallazgos</h2></div><span className="dx-contador mono">{run.findings.length}</span></div>
                  {run.findings.length === 0 ? <div className="dx-hallazgos__vacio"><span className="status-mark status-mark--ok"><i />Sin entradas</span><p>KiCad terminó y el reporte no trae entradas. No confirma el comportamiento funcional de la placa.</p></div>
                  : <div className="dx-lista" role="listbox" aria-label="Hallazgos del DRC">
                    {run.findings.map((f, i) => <div key={f.findingId} role="option" aria-selected={findingId === f.findingId} tabIndex={0} draggable
                      className={`dx-hallazgo${findingId === f.findingId ? ' is-selected' : ''}`} style={{ ['--i' as string]: i }}
                      onClick={() => seleccionar(f.findingId)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seleccionar(f.findingId); } }}
                      onDragStart={(e) => { e.dataTransfer.setData(MIME_HALLAZGO, f.findingId); e.dataTransfer.effectAllowed = 'copy'; setChatAbierto(true); }}>
                      <span className="dx-hallazgo__top"><Severidad f={f} /><span className="mono dx-hallazgo__regla">{f.ruleCode}</span><span className="mono dx-hallazgo__pos">{f.location ? `${f.location.x.toFixed(2)}, ${f.location.y.toFixed(2)}` : 'sin posición'}</span></span>
                      <span className="dx-hallazgo__msg">{f.message}</span>
                      <button type="button" className="dx-hallazgo__adj" onClick={(e) => { e.stopPropagation(); adjuntar(f.findingId); setChatAbierto(true); pulsar(0.86, 0.3); }} aria-label={`Adjuntar ${f.ruleCode} al chat`} title="Adjuntar al chat"><IconoAdjuntar /></button>
                    </div>)}
                  </div>}
                  {selected && <div className="dx-detalle" key={selected.findingId}>
                    <span className="eyebrow">Detalle · <span className="mono">{selected.findingId}</span></span>
                    <blockquote>{selected.message}</blockquote>
                    <dl>
                      <div><dt>Regla</dt><dd className="mono">{selected.ruleCode}</dd></div>
                      <div><dt>Sección</dt><dd className="mono">{selected.section}</dd></div>
                      <div><dt>Coordenadas</dt><dd className="mono">{selected.location ? `${selected.location.x}, ${selected.location.y} mm` : 'sin coordenadas'}</dd></div>
                      <div><dt>Evidencia</dt><dd className="mono">{selected.evidence.jsonPointer}</dd></div>
                    </dl>
                    <details><summary>Evidencia original</summary><pre>{JSON.stringify(selected.evidence.raw, null, 2)}</pre></details>
                    <button type="button" className="dx-btn dx-btn--primary dx-btn--sm" onClick={() => irA('propuesta')}><span className="dx-btn__label">Preparar propuesta</span><span className="dx-btn__icon"><IconoFlecha /></span></button>
                  </div>}
                </aside>

                <section className="dx-lineas" aria-labelledby="actividad-titulo">
                  <div className="dx-lineas__head"><span className="eyebrow">Proceso</span><h2 id="actividad-titulo">Actividad</h2></div>
                  <ol className="dx-timeline">
                    <li className="is-done"><span className="dx-timeline__n mono">01</span><div><b>Corrida registrada</b><p><span className="mono">{run.runId}</span> · revisión {run.revisionId}</p><time className="mono">{new Date(run.startedAt).toLocaleString('es-CL')}</time></div><span className="mono dx-timeline__origen">SISTEMA</span></li>
                    <li className="is-done"><span className="dx-timeline__n mono">02</span><div><b>DRC ejecutado por {run.engine.name}</b><p>{run.engine.durationMs === null ? 'Duración no medida' : `${run.engine.durationMs} ms`} · salida {run.engine.exitCode ?? 'no disponible'}</p></div><span className="mono dx-timeline__origen">MOTOR</span></li>
                    <li><span className="dx-timeline__n mono">03</span><div><b>Propuesta del agente</b><p>{selected ? 'Prepara el contexto y revisa el paquete antes de enviarlo.' : 'Selecciona un hallazgo para preparar contexto.'}</p></div><span className="mono dx-timeline__origen">PENDIENTE</span></li>
                  </ol>
                  <p className="dx-lineas__pie">Las propuestas requieren revisión humana. Ningún cambio se aplica automáticamente.</p>
                </section>

                <section className="dx-lineas" aria-labelledby="alcance-titulo">
                  <div className="dx-lineas__head"><span className="eyebrow">Alcance del test</span><h2 id="alcance-titulo">Qué no se comprobó</h2></div>
                  <ul className="dx-reglas">{run.coverage.notChecked.map((item) => <li key={item}>{item}</li>)}</ul>
                  <details className="dx-mas"><summary>Más detalles de cobertura</summary><p>Severidades incluidas: <span className="mono">{run.coverage.includedSeverities.join(', ') || 'ninguna declarada'}</span></p><p>Códigos reportados: <span className="mono">{run.coverage.ruleCodesReported.join(', ') || 'ninguno'}</span></p>{run.coverage.ignoredChecks.length > 0 && <ul>{run.coverage.ignoredChecks.map((x) => <li key={x.key}><span className="mono">{x.key}</span> · {x.description}</li>)}</ul>}</details>
                </section>
              </div>}
            </>}
          </>}

          {vista === 'propuesta' && <>
            <Cabecera etiqueta="04 · Propuesta" titulo="Del hallazgo a una propuesta" bajada="El agente solo recibe el paquete que armas y revisas aquí. Nada se aplica sin tu decisión." />
            {run && selected ? <section className="dx-card dx-flujo"><FlujoAgente key={`${run.runId}/${selected.findingId}`} run={run} finding={selected} onGuardada={() => setVersionDecisiones((v) => v + 1)} /></section>
            : <section className="dx-vacio"><span className="status-mark status-mark--idle"><i />Pendiente</span><h2>Elige un hallazgo primero</h2><p>Abre la revisión, selecciona un hallazgo en la lista o en la placa y vuelve aquí.</p><button type="button" className="dx-btn dx-btn--glass" onClick={() => irA('revision')}><span className="dx-btn__label">Ir a la revisión</span><span className="dx-btn__icon"><IconoFlecha /></span></button></section>}
          </>}

          {vista === 'comparar' && <>
            <Cabecera etiqueta="05 · Comparar" titulo="Qué cambió entre revisiones" bajada="Solo se comparan corridas del mismo proyecto. Una diferencia sin corrida de ambos lados no se estima." />
            <section className="dx-card dx-envoltura"><Comparacion runs={fuente.runs} comparisons={fuente.comparisons} origen={fuente.origen} /></section>
          </>}

          {vista === 'decisiones' && <>
            <Cabecera etiqueta="Registro" titulo="Decisiones de la persona" bajada="Cada aprobación o rechazo queda guardado con su motivo, el paquete y la respuesta." />
            <section className="dx-card dx-envoltura"><Decisiones version={versionDecisiones} /></section>
          </>}

          {vista === 'subir' && <>
            <Cabecera etiqueta="Nueva revisión" titulo="Sube una placa KiCad" bajada="El original no se modifica. Cada archivo crea una revisión con su hash." />
            <section className="dx-card dx-envoltura"><FormSubida onCreada={agregar} servidorConectado={fuente.origen === 'servidor'} /></section>
          </>}
          </>}
        </div>}
      </main>

      <div className="dx-chat-dock" aria-hidden={!chatAbierto} inert={!chatAbierto}>
        <ChatContexto key={run?.runId ?? 'sin-corrida'} run={run} seleccionado={selected} adjuntos={adjuntos} onAdjuntar={adjuntar} onQuitar={quitar}
          onVerEnPlaca={(id) => { irA('revision'); seleccionar(id); }} onIrPropuesta={(id) => { setFindingId(id); irA('propuesta'); }}
          ficha={ficha} onIrContexto={() => irA('contexto')}
          onCerrar={() => setChatAbierto(false)} />
      </div>
      {chatAbierto && <button type="button" className="dx-velo" aria-label="Cerrar chat" onClick={() => setChatAbierto(false)} />}
    </div>
  );
}

function Cabecera({ etiqueta, titulo, bajada }: { etiqueta: string; titulo: string; bajada: string }) {
  return (
    <div className="dx-head">
      <div className="dx-head__label"><span className="eyebrow">{etiqueta}</span></div>
      <div className="dx-head__titulo"><h1>{titulo}</h1><p>{bajada}</p></div>
    </div>
  );
}
