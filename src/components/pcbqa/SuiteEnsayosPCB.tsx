'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PcbQaRun } from '@/contracts/pcbqa';
import type { AlcanceEnsayos, EtapaEnsayo, SuiteEnsayos } from '@/server/ensayos-pcb/tipos';
import type { SeleccionAgentes } from './agentes-seleccion';
import { EvaluacionMotorPCB, useEvaluacionesMotor } from './EvaluacionMotorPCB';
import { contarSeveridades } from './severidad-motor';
import type { EvaluacionPCB } from '@/server/evaluacion-pcb/tipos';

const ESTADOS = { queued: 'En espera', running: 'En ejecución', findings: 'Con hallazgos', no_findings: 'Sin hallazgos en este ensayo', not_executed: 'No ejecutado', tool_error: 'Error de herramienta' };
const ESPERADOS = ['DRC', 'ERC', 'Paridad esquema / PCB', 'Netlist', 'Inspección estática', 'Geometría CAD', 'Encaje', 'SPICE', 'Monte Carlo', 'Laboratorio'];
async function respuesta(r: Response) { const d = await r.json(); if (!r.ok) throw Error(d.error ?? `El servicio de ensayos respondió ${r.status}.`); return d as { ensayo: SuiteEnsayos | null; alcance?: AlcanceEnsayos }; }

export function SuiteEnsayosPCB({ seleccion, boardHash, baseRun, onRunCreated, onOcupado }: { baseRun?: PcbQaRun | null; seleccion: SeleccionAgentes; boardHash: string | null; onRunCreated?: (run: PcbQaRun) => void; onOcupado?: (v: boolean) => void }) {
  const [ensayo, setEnsayo] = useState<SuiteEnsayos | null>(null), [error, setError] = useState(''), [solicitando, setSolicitando] = useState(false);
  const [alcance, setAlcance] = useState<AlcanceEnsayos | null>(null);
  const pendiente = useRef(false), enviada = useRef<string | null>(null);
  const parametros = new URLSearchParams();
  if (seleccion.runId) parametros.set('runId', seleccion.runId);
  else if (seleccion.productoId) parametros.set('productoId', seleccion.productoId);
  const query = parametros.toString();
  const corriendo = ensayo?.estado === 'queued' || ensayo?.estado === 'running';
  useEffect(() => { onOcupado?.(solicitando || corriendo); }, [solicitando, corriendo, onOcupado]);
  useEffect(() => () => onOcupado?.(false), [onOcupado]);
  useEffect(() => {
    if (!boardHash) return;
    const c = new AbortController();
    fetch(`/api/pcbqa/ensayos?${query}&boardHash=${encodeURIComponent(boardHash)}`, { cache: 'no-store', signal: c.signal }).then(respuesta).then(d => { setEnsayo(d.ensayo); setAlcance(d.alcance ?? null); if (d.ensayo?.run && (d.ensayo.estado === 'completed' || d.ensayo.estado === 'tool_error')) onRunCreated?.(d.ensayo.run); }).catch(e => { if (!c.signal.aborted) setError(e.message); });
    return () => c.abort();
  }, [query, boardHash, onRunCreated]);
  const registrar = useCallback((nuevo: SuiteEnsayos) => { setEnsayo(nuevo); if ((nuevo.estado === 'completed' || nuevo.estado === 'tool_error') && nuevo.run && enviada.current !== nuevo.run.runId) { enviada.current = nuevo.run.runId; onRunCreated?.(nuevo.run); } }, [onRunCreated]);
  const id = ensayo?.id;
  const runIds = [baseRun?.runId, ensayo?.run?.runId, ...(ensayo?.etapas.map(e => e.runId) ?? [])].filter((id): id is string => !!id);
  const evaluaciones = useEvaluacionesMotor(runIds, boardHash);
  const resultadoIds = [...new Set([ensayo?.run?.runId ?? baseRun?.runId, ...(ensayo?.etapas.filter(e => e.id === 'erc').map(e => e.runId) ?? [])].filter((id): id is string => !!id))];
  useEffect(() => {
    if (!id || !corriendo) return;
    let activo = true, reloj: ReturnType<typeof setTimeout> | undefined;
    const control = new AbortController();
    const consultar = async () => {
      try { const d = await fetch(`/api/pcbqa/ensayos?id=${encodeURIComponent(id)}`, { cache: 'no-store', signal: control.signal }).then(respuesta); if (activo && d.ensayo) { registrar(d.ensayo); setError(''); } }
      catch (e) { if (activo) setError((e as Error).message); }
      finally { if (activo) reloj = setTimeout(consultar, 1500); }
    };
    reloj = setTimeout(consultar, 1000);
    return () => { activo = false; control.abort(); clearTimeout(reloj); };
  }, [id, corriendo, registrar]);
  async function iniciar() {
    if (!boardHash || pendiente.current || corriendo) return;
    pendiente.current = true; setSolicitando(true); setError('');
    try {
      const d = await fetch('/api/pcbqa/ensayos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...seleccion, boardHash }), signal: AbortSignal.timeout(30000) }).then(respuesta);
      if (!d.ensayo) throw Error('El servidor no devolvió la identidad del ensayo.'); registrar(d.ensayo);
    } catch (e) { setError((e as Error).message); }
    finally { pendiente.current = false; setSolicitando(false); }
  }
  return <section className="dx-card agent-suite" aria-labelledby="suite-titulo" aria-busy={corriendo || solicitando}>
    <header><span className="eyebrow">Motores y cobertura</span><h2 id="suite-titulo">Testear esta PCB</h2><p>Ejecuta las comprobaciones disponibles en una copia del proyecto. Cada motor conserva su resultado y explica lo que no pudo medir.</p></header>
    <div className="ar-pcb__actions"><button type="button" className="dx-btn dx-btn--primary" disabled={!boardHash || corriendo || solicitando} onClick={() => void iniciar()}>{solicitando ? 'Registrando ensayo…' : corriendo ? 'Suite en ejecución…' : ensayo ? 'Ejecutar de nuevo la suite disponible' : 'Ejecutar suite de ensayos'}</button><Link href={`/pcbqa/encaje?${query}`}>Declarar medidas y tolerancias de encaje</Link></div>
    {!boardHash && <p>No hay PCB generada para medir esta revisión.</p>}
    {error && <p className="ar-pcb__error" role="alert">{error} {corriendo && 'El ensayo puede continuar en el servidor; sus resultados se recuperan por su identidad.'}</p>}
    {ensayo ? <><p className="mono agent-suite__identity">Ensayo {ensayo.id} · base {ensayo.boardHash.slice(0, 12)}</p><div className="agent-table"><table><thead><tr><th>Comprobación</th><th>Estado del motor</th><th>Evidencia y alcance</th></tr></thead><tbody>{ensayo.etapas.map(e => <tr key={e.id}><th>{e.titulo}</th><td><EstadoEtapa etapa={e} evaluacion={e.runId ? evaluaciones.datos[e.runId] : undefined} />{e.findings !== null && <p className="mono">{e.findings} entradas</p>}</td><td><p>{e.detalle}</p>{e.runId && <Link href={`/pcbqa?revision=${encodeURIComponent(e.runId)}#detalles`}>Abrir registro del motor</Link>}{e.evidencia && <p className="mono agent-evidence">{e.evidencia}</p>}{e.notChecked.length > 0 && <details><summary>Qué no comprobó</summary><ul>{e.notChecked.map((s, i) => <li key={i}>{s}</li>)}</ul></details>}</td></tr>)}</tbody></table></div>{ensayo.error && <p role="alert">{ensayo.error}</p>}{ensayo.comparacion && <p>DRC frente a la base: {ensayo.comparacion.comparable ? 'corridas comparables' : 'corridas no comparables'}. {ensayo.comparacion.notComparableReasons.join(' ')}</p>}<details><summary>Evidencia completa de la suite y pendientes</summary><a href={`/api/pcbqa/ensayos?id=${encodeURIComponent(ensayo.id)}`} target="_blank" rel="noreferrer">Abrir registro JSON</a><ul>{ensayo.notChecked.map((s, i) => <li key={i}>{s}</li>)}</ul></details></>
      : <div className="agent-table"><table><thead><tr><th>Comprobación prevista</th><th>Disponibilidad y alcance</th></tr></thead><tbody>{alcance ? alcance.etapas.map(e => <tr key={e.id}><th>{e.titulo}</th><td>{e.estado === 'not_executed' ? 'No ejecutable con la evidencia disponible' : 'Disponible · no ejecutado todavía'}<p>{e.detalle}</p>{e.notChecked.map((s, i) => <p key={i}>{s}</p>)}</td></tr>) : ESPERADOS.map(s => <tr key={s}><th>{s}</th><td>Disponibilidad y resultado pendientes del ensayo</td></tr>)}</tbody></table></div>}
    {resultadoIds.map(runId => <div key={runId}>{evaluaciones.datos[runId] ? <EvaluacionMotorPCB evaluacion={evaluaciones.datos[runId]} /> : evaluaciones.errores[runId] ? <p role="alert">Evaluación derivada no disponible: {evaluaciones.errores[runId]} El reporte original conserva su resultado.</p> : <p role="status">Leyendo mediciones y criterios del reporte…</p>}</div>)}
    <p className="pq-hint">Una comprobación sin hallazgos no aprueba el funcionamiento de la placa. Sin modelo, requisitos o evidencia física, las pruebas correspondientes quedan sin ejecutar.</p>
  </section>;
}

function EstadoEtapa({ etapa: e, evaluacion }: { etapa: EtapaEnsayo; evaluacion?: EvaluacionPCB }) {
  const findings = ['drc', 'erc', 'paridad'].includes(e.id) ? evaluacion?.hallazgos.filter(f => e.id === 'paridad' ? f.section === 'schematic_parity' : e.id === 'drc' ? f.section !== 'schematic_parity' : true) : undefined;
  const counts = findings ? contarSeveridades(findings) : null;
  const texto = e.estado === 'no_findings' && e.id === 'netlist' ? 'Exportada' : e.estado === 'no_findings' && e.id === 'geometria' ? 'Medida' : ESTADOS[e.estado];
  const tono = e.estado === 'findings' ? counts?.errores ? 'bad' : 'warn' : e.estado === 'tool_error' || e.estado === 'not_executed' ? 'warn' : e.estado === 'no_findings' ? ['netlist', 'geometria'].includes(e.id) ? 'action' : 'ok' : 'action';
  return <><span className={`status-mark status-mark--${tono}`}><i />{texto}</span>{counts && <p className="mono">{counts.errores} errores · {counts.avisos} avisos · {counts.exclusiones} excluidos{counts.desconocidos ? ` · ${counts.desconocidos} sin clasificar` : ''}</p>}{e.estado === 'findings' && !counts && <p>Severidades no disponibles en esta etapa; revisar evidencia.</p>}</>;
}
