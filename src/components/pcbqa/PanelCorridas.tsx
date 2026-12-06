'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PcbQaRun } from '@/contracts/pcbqa';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import { Comparacion } from './Comparacion';
import { FormSubida } from './Corridas';
import { cargarFuente, type Fuente } from './datos';
import { Decisiones } from './Decisiones';
import { FlujoAgente } from './FlujoAgente';
import { Severidad } from './etiquetas';
import { VisorPlaca } from './VisorPlaca';
import { VistaArchivo3D } from './VistaArchivo3D';
import { VistaRaspberry } from './VistaRaspberry';
import { Visor3D } from './placa3d/Visor3D';
import './panel.css';

type Estado = { tipo: 'cargando' } | { tipo: 'error'; motivo: string } | { tipo: 'listo'; fuente: Fuente };
type Fase = 'revision' | 'drc' | 'erc' | 'propuesta' | 'comparar';

const RESULTADO: Record<PcbQaRun['result'], { estado: string; clase: string }> = {
  no_findings: { estado: 'Sin entradas', clase: 'ok' },
  findings: { estado: 'Con hallazgos', clase: 'bad' },
  tool_error: { estado: 'Error del motor', clase: 'bad' },
  not_executed: { estado: 'No ejecutada', clase: 'idle' },
};

export function PanelCorridas({ boards }: { boards: Record<string, Board> }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const [runId, setRunId] = useState<string | null>(null);
  const [findingId, setFindingId] = useState<string | null>(null);
  const [fase, setFase] = useState<Fase>('drc');
  const [vistaLibre, setVistaLibre] = useState<null | 'raspberry' | 'archivo'>(null);
  const [modoPlaca, setModoPlaca] = useState<'2d' | '3d'>('2d');
  const [versionDecisiones, setVersionDecisiones] = useState(0);

  const leer = useCallback(() => {
    cargarFuente()
      .then((fuente) => {
        setEstado({ tipo: 'listo', fuente });
        setRunId((actual) => actual && fuente.runs.some((r) => r.runId === actual) ? actual : fuente.runs[0]?.runId ?? null);
      })
      .catch((e: unknown) => setEstado({ tipo: 'error', motivo: e instanceof Error ? e.message : String(e) }));
  }, []);

  useEffect(leer, [leer]);
  const reintentar = () => { setEstado({ tipo: 'cargando' }); leer(); };
  const elegirCorrida = (id: string) => { setRunId(id); setFindingId(null); setFase('drc'); };
  const agregar = (run: PcbQaRun) => {
    setEstado((e) => e.tipo === 'listo' ? { tipo: 'listo', fuente: { ...e.fuente, runs: [run, ...e.fuente.runs.filter((r) => r.runId !== run.runId)] } } : e);
    elegirCorrida(run.runId);
  };

  if (estado.tipo === 'cargando') return <main className="pq-page"><p className="pq-empty" aria-busy="true">Cargando revisiones…</p></main>;
  if (estado.tipo === 'error') return <main className="pq-page"><div className="pq-alert pq-alert--bad" role="alert"><p>No se pudieron cargar las corridas. {estado.motivo}</p><button className="pq-btn" type="button" onClick={reintentar}>Reintentar</button></div></main>;

  const { fuente } = estado;
  const run = vistaLibre ? null : fuente.runs.find((r) => r.runId === runId) ?? null;
  const selected = run?.findings.find((f) => f.findingId === findingId) ?? null;
  const errors = run?.findings.filter((f) => f.severity === 'error') ?? [];
  const warnings = run?.findings.filter((f) => f.severity === 'warning') ?? [];
  const board = run?.isSampleData ? boards[run.revisionId] ?? null : null;
  const modo3d = modoPlaca === '3d' && !!board;
  const drc = run ? RESULTADO[run.result] : { estado: 'Sin corrida', clase: 'idle' };
  const fases: { id: Fase; numero: string; nombre: string; estado: string; clase: string; resumen: string }[] = [
    { id: 'revision', numero: '01', nombre: 'Revisión', estado: run ? 'Lista' : 'Sin datos', clase: run ? 'ok' : 'idle', resumen: run ? `${run.revisionId} · ${run.inputs.board.bytes.toLocaleString('es-CL')} B` : 'Sube una placa' },
    { id: 'drc', numero: '02', nombre: 'DRC', estado: drc.estado, clase: drc.clase, resumen: run ? `${errors.length} ${errors.length === 1 ? 'error' : 'errores'} · ${warnings.length} ${warnings.length === 1 ? 'aviso' : 'avisos'}` : 'Sin corrida' },
    { id: 'erc', numero: '03', nombre: 'ERC', estado: 'No ejecutada', clase: 'idle', resumen: 'Esta corrida es DRC' },
    { id: 'propuesta', numero: '04', nombre: 'Propuesta', estado: selected ? 'Disponible' : 'Pendiente', clase: selected ? 'action' : 'idle', resumen: selected ? 'Revisar hallazgo' : 'Selecciona un hallazgo' },
    { id: 'comparar', numero: '05', nombre: 'Comparar', estado: 'A demanda', clase: 'action', resumen: 'Revisiones del proyecto' },
  ];
  const seleccionarFase = (id: Fase) => {
    setFase(id);
    if (id === 'propuesta' && selected) document.getElementById('propuesta')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (id === 'comparar') document.getElementById('comparacion')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (id === 'revision') document.getElementById('subir-revision')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="pq-page workbench">
      {fuente.origen === 'ejemplo' && !vistaLibre && <div className="sample-banner" role="status"><span className="sample-banner__pip" /> <span><b>Modo de ejemplo</b> · la corrida proviene de datos de muestra; el motor no la produjo en esta sesión.</span><button type="button" className="pq-btn" onClick={reintentar}>Actualizar</button></div>}

      <div className="workbench__context">
        <div>
          <span className="eyebrow">Espacio de revisión</span>
          <h1>{vistaLibre === 'raspberry' ? 'Raspberry Pi CM4 IO' : vistaLibre === 'archivo' ? 'Placa abierta en 3D' : run?.revisionLabel || run?.projectId || 'Revisión de PCB'}</h1>
          <p>{vistaLibre === 'raspberry' ? 'Diseño descargado · vista 2D y 3D · sin test ejecutado' : vistaLibre === 'archivo' ? 'Archivo local convertido en el navegador · sin test ejecutado' : run ? <><span className="mono">{run.projectId}</span><span className="context-divider">/</span>revisión <span className="mono">{run.revisionId}</span><span className="context-divider">·</span> corrida <span className="mono">{run.runId}</span></> : 'Selecciona o sube una revisión para comenzar.'}</p>
        </div>
        <label className="run-picker"><span>Placa / revisión activa</span><select className="pq-input mono" value={vistaLibre === 'raspberry' ? '__raspberry_cm4io__' : vistaLibre === 'archivo' ? '__archivo__' : runId ?? ''} onChange={(e) => { const v = e.target.value; if (v === '__raspberry_cm4io__') setVistaLibre('raspberry'); else if (v === '__archivo__') setVistaLibre('archivo'); else { setVistaLibre(null); elegirCorrida(v); } }}><option value="">Sin revisión</option><option value="__raspberry_cm4io__">Raspberry Pi CM4 IO · solo vista</option><option value="__archivo__">Abrir archivo .kicad_pcb · 3D</option>{fuente.runs.map((r) => <option key={r.runId} value={r.runId}>{r.projectId} / {r.revisionId} · {r.runId.slice(0, 10)}{r.isSampleData ? ' · EJEMPLO' : ''}</option>)}</select></label>
      </div>

      <nav className="phase-strip" aria-label="Fases de revisión">
        {fases.map((p) => <button key={p.id} type="button" className={`phase${fase === p.id ? ' is-active' : ''}`} onClick={() => seleccionarFase(p.id)} aria-current={fase === p.id ? 'step' : undefined}>
          <span className="phase__top"><span className="phase__number">{p.numero}</span><span className={`status-mark status-mark--${p.clase}`}><i />{p.estado}</span></span>
          <strong>{p.nombre}</strong><span className="phase__summary">{p.resumen}</span>
        </button>)}
      </nav>

      {!run ? vistaLibre ? <div className="raspberry-preview-wrap">{vistaLibre === 'raspberry' ? <VistaRaspberry /> : <VistaArchivo3D />}<button type="button" className="pq-btn" onClick={() => setVistaLibre(null)}>Volver a la corrida seleccionada</button></div> : <section className="empty-workspace"><h2>Comienza con una revisión</h2><p>Sube una placa KiCad para crear una corrida DRC y recorrer sus resultados.</p><a className="pq-btn pq-btn--primary" href="#subir-revision">Subir placa</a></section> : <>
        <div className="run-summary">
          <div className={`run-summary__result status-mark status-mark--${drc.clase}`}><i />{drc.estado}<small>resultado del motor DRC</small></div>
          <div className="run-summary__metric run-summary__metric--bad"><b>{errors.length}</b><span>Críticos / errores</span></div>
          <div className="run-summary__metric run-summary__metric--warn"><b>{warnings.length}</b><span>Avisos</span></div>
          <div className="run-summary__metric"><b>{run.findings.filter((f) => f.location).length}<small>/{run.findings.length}</small></b><span>Ubicados en placa</span></div>
          <div className="run-summary__engine"><span className="eyebrow">Motor</span><b>{run.engine.name}</b><span className="mono">{run.engine.version}</span></div>
        </div>

        {fase === 'erc' ? <section className="phase-status-panel" aria-live="polite"><span className="status-mark status-mark--idle"><i />No ejecutada</span><h2>El test ERC no se ejecutó en esta corrida</h2><p>La revisión seleccionada contiene una comprobación DRC de placa. No hay un reporte ERC asociado, así que no se muestran errores ni se estima un resultado.</p><span className="mono">{run.coverage.notChecked.find((x) => /ERC|schematic/i.test(x)) ?? 'ERC no está incluido en el alcance de esta corrida.'}</span></section> : <>
        {fase === 'propuesta' && !selected && <section className="phase-status-panel phase-status-panel--compact" aria-live="polite"><span className="status-mark status-mark--idle"><i />Pendiente</span><h2>Elige un hallazgo para preparar una propuesta</h2><p>La lista DRC sigue disponible a la derecha. El agente solo recibirá el paquete de contexto que armes y revises.</p></section>}
        <div className="workbench-grid">
          <section className="visual-panel" aria-labelledby="visual-title">
            <div className="visual-panel__head"><div><span className="eyebrow">Vista de placa</span><h2 id="visual-title">{board ? `Vista ${modo3d ? '3D' : '2D'} · geometría KiCad` : 'Vista 2D'}</h2></div><div className="view-switch" aria-label="Modo de vista">{(['2d', '3d'] as const).map((m) => <button key={m} type="button" className={(m === '3d') === modo3d ? 'is-active' : undefined} aria-pressed={(m === '3d') === modo3d} disabled={m === '3d' && !board} title={m === '3d' && !board ? 'Esta corrida no expone la geometría de su placa' : undefined} onClick={() => setModoPlaca(m)}>{m.toUpperCase()}{m === '3d' && !board && <span> sin geometría</span>}</button>)}</div></div>
            <div className="board-stage">{modo3d ? <Visor3D fuente={{ ref: `fixture-${run.revisionId}` }} /> : board ? <VisorPlaca board={board} findings={run.findings} selectedId={findingId} onSelect={setFindingId} /> : <VisorPlaca board={null} findings={run.findings} selectedId={findingId} onSelect={setFindingId} />}
              {board && !modo3d && <div className="board-legend"><span><i className="legend-diamond" /> Error</span><span><i className="legend-triangle" /> Aviso</span><span className="mono">mm</span></div>}
            </div>
            <div className="visual-caption"><span>{board ? modo3d ? `Fixture ${run.revisionId} en 3D · los hallazgos se marcan en la vista 2D` : `Geometría cargada desde fixture ${run.revisionId} · ${board.copperLayers.length} capas de cobre` : 'No hay geometría disponible para esta corrida.'}</span><span className="mono">{run.inputs.board.sha256.slice(0, 12)}…</span></div>
          </section>

          <aside className="finding-panel" aria-labelledby="finding-title">
            <div className="finding-panel__head"><div><span className="eyebrow">Test 02 · DRC</span><h2 id="finding-title">Hallazgos</h2></div><span className="finding-count mono">{run.findings.length}</span></div>
            {run.findings.length === 0 ? <div className="finding-empty"><span className="status-mark status-mark--ok"><i />Sin entradas</span><p>KiCad terminó y el reporte no trae entradas. Esto no confirma el comportamiento funcional de la placa.</p></div> : <div className="finding-list" role="listbox" aria-label="Hallazgos del DRC">
              {run.findings.map((f) => <button type="button" role="option" aria-selected={findingId === f.findingId} key={f.findingId} className={`finding-row${findingId === f.findingId ? ' is-selected' : ''}`} onClick={() => { setFindingId(f.findingId); setFase('drc'); }}>
                <span className="finding-row__top"><Severidad f={f} /><span className="mono finding-row__code">{f.ruleCode}</span><span className="finding-row__position mono">{f.location ? `${f.location.x.toFixed(2)}, ${f.location.y.toFixed(2)}` : 'sin posición'}</span></span>
                <span className="finding-row__message">{f.message}</span>
              </button>)}
            </div>}
            {selected && <div className="finding-detail"><div className="finding-detail__head"><span className="eyebrow">Detalle seleccionado</span><span className="mono">{selected.findingId}</span></div><blockquote>{selected.message}</blockquote><dl>
              <div><dt>Regla</dt><dd className="mono">{selected.ruleCode}</dd></div><div><dt>Sección</dt><dd className="mono">{selected.section}</dd></div><div><dt>Coordenadas</dt><dd className="mono">{selected.location ? `${selected.location.x}, ${selected.location.y} mm` : 'sin coordenadas'}</dd></div><div><dt>Evidencia</dt><dd className="mono">{selected.evidence.jsonPointer}</dd></div>
            </dl><details><summary>Ver evidencia original</summary><pre>{JSON.stringify(selected.evidence.raw, null, 2)}</pre></details></div>}
          </aside>

          <section className="activity-panel" aria-labelledby="activity-title"><div className="activity-panel__head"><div><span className="eyebrow">Proceso</span><h2 id="activity-title">Actividad y siguientes pasos</h2></div><span className="activity-label">REGISTRO</span></div><ol className="activity-list">
            <li className="activity-item is-done"><span className="activity-node" /><div><b>Corrida registrada</b><p><span className="mono">{run.runId}</span> · revisión {run.revisionId}</p><time>{new Date(run.startedAt).toLocaleString('es-CL')}</time></div><span className="activity-origin">SISTEMA</span></li>
            <li className="activity-item is-done"><span className="activity-node" /><div><b>DRC ejecutado por {run.engine.name}</b><p>{run.engine.durationMs === null ? 'Duración no medida' : `${run.engine.durationMs} ms`} · salida {run.engine.exitCode ?? 'no disponible'}</p></div><span className="activity-origin">MOTOR</span></li>
            <li className="activity-item"><span className="activity-node" /><div><b>Propuesta del agente</b><p>{selected ? 'Pendiente: prepara el contexto y revisa el paquete antes de enviarlo.' : 'Pendiente: selecciona un hallazgo para preparar contexto.'}</p></div><span className="activity-origin">NO INICIADO</span></li>
          </ol><p className="activity-foot">Las propuestas requieren revisión humana. Ningún cambio se aplica automáticamente.</p></section>

          <section className="coverage-panel" aria-labelledby="coverage-title"><div className="coverage-panel__head"><span className="eyebrow">Alcance del test</span><h2 id="coverage-title">Qué no se comprobó</h2></div><ul>{run.coverage.notChecked.map((item) => <li key={item}>{item}</li>)}</ul><details><summary>Más detalles de cobertura</summary><p>Severidades incluidas: <span className="mono">{run.coverage.includedSeverities.join(', ') || 'ninguna declarada'}</span></p><p>Códigos reportados: <span className="mono">{run.coverage.ruleCodesReported.join(', ') || 'ninguno'}</span></p>{run.coverage.ignoredChecks.length > 0 && <ul>{run.coverage.ignoredChecks.map((x) => <li key={x.key}><span className="mono">{x.key}</span> · {x.description}</li>)}</ul>}</details></section>

          {selected && <section className="agent-panel" id="propuesta"><FlujoAgente key={`${run.runId}/${selected.findingId}`} run={run} finding={selected} onGuardada={() => setVersionDecisiones((v) => v + 1)} /></section>}
        </div></>}

        <section id="subir-revision" className="lower-tools"><FormSubida onCreada={agregar} servidorConectado={fuente.origen === 'servidor'} /></section>
        <section id="comparacion" className="lower-tools"><Comparacion runs={fuente.runs} comparisons={fuente.comparisons} origen={fuente.origen} /></section>
        <section id="decisiones" className="lower-tools"><Decisiones version={versionDecisiones} /></section>
      </>}
    </main>
  );
}
