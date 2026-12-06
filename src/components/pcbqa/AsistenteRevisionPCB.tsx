'use client';

import { useEffect, useRef, useState } from 'react';
import type { PcbQaRun, PcbQaComparison } from '@/contracts/pcbqa';
import type { ContextoAsistentePCB, ModoAsistentePCB } from '@/huecos/contexto/asistente-pcb';
import type { RespuestaAsistentePCB } from '@/huecos/agente/asistente-pcb';
import { Etiqueta, EtiquetaEjemplo } from './etiquetas';
import './asistente-revision.css';

interface Props { run: PcbQaRun | null; modo: ModoAsistentePCB; intencion?: 'chat' | 'arreglar'; onRunCreated?: (run: PcbQaRun) => void | Promise<void>; onBorrador?: (hayBorrador: boolean) => void }
interface Consulta { paquete: ContextoAsistentePCB; respuesta: RespuestaAsistentePCB }
interface Preview { previewHash: string; propuestaHash: string; descripcion: string }
interface Resultado { run: PcbQaRun; comparacion: PcbQaComparison; notChecked: string[] }

async function post<T>(url: string, body: object, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  const data = await res.json();
  if (!res.ok) throw Error(data.error ?? `El servicio respondió ${res.status}.`);
  return data;
}

export function AsistenteRevisionPCB(props: Props) {
  return props.run ? <AsistenteActivo key={`${props.modo}:${props.run.runId}:${props.run.boardHash}`} {...props} run={props.run} />
    : <section className="dx-card ar-pcb"><h2>Asistente para {props.modo}</h2><p>Selecciona una revisión de PCB para trabajar con sus medidas y evidencias.</p></section>;
}

function AsistenteActivo({ run, modo, intencion, onRunCreated, onBorrador }: Props & { run: PcbQaRun }) {
  const [objetivo, setObjetivo] = useState('');
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [aprobado, setAprobado] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const pendiente = useRef(false), control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);
  const borrador = !!busy || (objetivo.trim().length > 0 && !resultado);
  useEffect(() => { onBorrador?.(!!borrador); }, [borrador, onBorrador]);
  useEffect(() => () => onBorrador?.(false), [onBorrador]);
  const base = { runId: run.runId, boardHash: run.boardHash };
  const propuesta = consulta?.respuesta.propuesta;

  async function ejecutar(nombre: string, accion: (signal: AbortSignal) => Promise<void>) {
    if (pendiente.current) return;
    pendiente.current = true; setBusy(nombre); setError(null);
    const c = new AbortController(); control.current = c;
    try { await accion(c.signal); } catch (e) { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'La acción falló.'); }
    finally { pendiente.current = false; if (!c.signal.aborted) setBusy(null); }
  }

  return <section className="dx-card ar-pcb" aria-labelledby={`asistente-${modo}-${intencion ?? 'modificar'}`} aria-busy={!!busy}>
    <div className="ar-pcb__heading"><div><span className="ar-pcb__eyebrow">ASISTENTE DE REVISIÓN</span><h2 id={`asistente-${modo}-${intencion ?? 'modificar'}`}>{intencion === 'arreglar' ? 'Corregir un hallazgo medido' : modo === 'testear' ? 'Chat sobre esta revisión' : 'Modificar según tu objetivo'}</h2></div>{run.isSampleData && <EtiquetaEjemplo />}</div>
    <p>{modo === 'testear' ? 'Consulta qué dicen las evidencias y qué falta comprobar. Para ejecutar motores usa Testear.' : intencion === 'arreglar' ? 'Pide una corrección de los hallazgos del motor. Cada operación se previsualiza y necesita aprobación antes de crear una copia.' : 'Describe el cambio que buscas. El agente comprueba si existe un operador compatible; una operación fuera del catálogo se informa como no disponible.'}</p>
    <p className="ar-pcb__source">Revisión <code>{run.revisionLabel}</code> · base <code>{run.boardHash.slice(0, 12)}</code></p>
    <form onSubmit={(e) => { e.preventDefault(); void ejecutar('Consultando el agente…', async (signal) => {
      setConsulta(null); setPreview(null); setAprobado(false); setResultado(null);
      setConsulta(await post<Consulta>('/api/agente/asistente-pcb', { ...base, accion: 'consultar', modo, objetivo }, signal));
    }); }}>
      <label htmlFor={`objetivo-${modo}-${intencion ?? 'modificar'}`}>{modo === 'testear' ? 'Tu consulta' : intencion === 'arreglar' ? 'Qué hallazgo quieres corregir' : 'Qué quieres modificar'}</label>
      <textarea id={`objetivo-${modo}-${intencion ?? 'modificar'}`} required minLength={3} maxLength={2000} value={objetivo} disabled={!!busy} onChange={(e) => { setObjetivo(e.target.value); setConsulta(null); setPreview(null); setAprobado(false); setResultado(null); }} placeholder={modo === 'testear' ? 'Explícame los resultados de esta revisión y sus pruebas pendientes.' : intencion === 'arreglar' ? 'Corrige un hallazgo de separación sin cambiar las reglas.' : 'Quiero cambiar la posición de un componente. ¿Hay una operación compatible?'} />
      <div className="ar-pcb__actions"><button className="dx-btn dx-btn--primary" disabled={!!busy || objetivo.trim().length < 3} type="submit">{modo === 'testear' ? 'Enviar al agente' : intencion === 'arreglar' ? 'Consultar corrección' : 'Consultar modificación'}</button></div>
    </form>
    <p className="ar-pcb__note">La consulta llama al modelo real configurado en el servidor. Si no está disponible, muestra el error. Las operaciones del catálogo se calculan de forma determinista; el motor comprueba el resultado.</p>
    {busy && <p role="status">{busy}</p>}
    {error && <p role="alert" className="ar-pcb__error">{error} Tu texto se conserva; puedes reintentar la consulta.</p>}
    {consulta && <div className="ar-pcb__answer" aria-live="polite">
      <Etiqueta tono="neutral" forma="hueco" texto="PROPUESTA DEL AGENTE" /><span className="ar-pcb__model">{consulta.respuesta.modelo}</span>
      <p>{consulta.respuesta.texto}</p>
      {!propuesta && modo === 'modificar' && <div className="ar-pcb__pending"><b>No hay una operación aplicable para este objetivo</b><p>El modelo respondió. La disponibilidad de un operador y la conexión del agente son estados distintos.</p>{consulta.paquete.motivosSinOperacion?.map((m, i) => <p key={i}>{m.regla && <code>{m.regla} · </code>}{m.motivo}</p>)}</div>}
      {consulta.respuesta.citas.map((h) => <blockquote key={h.id}><code>{h.regla}</code>{h.excluido && <Etiqueta tono="neutral" forma="raya" texto="EXCLUIDO · NO CORREGIDO" />}<p>{h.mensaje}</p><cite><code>{h.reporte}{h.puntero}</code></cite></blockquote>)}
      {consulta.paquete.hallazgosOmitidos > 0 && <p>El paquete no contiene todos los hallazgos. Consulta la lista completa del motor.</p>}
      {propuesta && modo === 'modificar' && <article className="doc ar-pcb__proposal"><h3>{propuesta.titulo}</h3><p>{propuesta.detalle}</p><p>Riesgo: {propuesta.riesgo}</p><pre>{JSON.stringify(propuesta.cambio, null, 2)}</pre>
        {!preview && <button type="button" className="dx-btn dx-btn--glass" disabled={!!busy} onClick={() => void ejecutar('Preparando cambio revisable…', async (signal) => {
          setPreview(await post<Preview>('/api/agente/editar-existente', { modo: 'previsualizar', baseRunId: run.runId, boardHash: run.boardHash, cambio: propuesta.cambio }, signal)); setAprobado(false);
        })}>Previsualizar propuesta</button>}
        {preview && <><p>{preview.descripcion}</p><p className="ar-pcb__source">Propuesta <code>{preview.propuestaHash}</code><br />PCB candidata <code>{preview.previewHash}</code></p>
          <label className="ar-pcb__approval"><input type="checkbox" checked={aprobado} disabled={!!busy} onChange={(e) => setAprobado(e.target.checked)} />Apruebo esta operación sobre una copia de la revisión y su nueva verificación DRC.</label>
          <button type="button" className="dx-btn dx-btn--primary" disabled={!!busy || !aprobado || !!resultado} onClick={() => void ejecutar('Creando y midiendo revisión hija…', async (signal) => {
            const r = await post<Resultado>('/api/agente/editar-existente', { modo: 'aplicar', baseRunId: run.runId, boardHash: run.boardHash, cambio: propuesta.cambio, propuestaHash: preview.propuestaHash, aprobado: true }, signal); setResultado(r); setAprobado(false); await onRunCreated?.(r.run);
          })}>Aprobar cambio y verificar copia</button></>}
      </article>}
      <details><summary>Paquete que recibió el agente</summary><pre>{JSON.stringify(consulta.paquete, null, 2)}</pre></details>
    </div>}
    {resultado && <div className="ar-pcb__answer" role="status"><h3>{modo === 'testear' ? 'Nuevo ensayo registrado' : 'Revisión hija registrada'}</h3><p>Resultado del motor: <code>{resultado.run.result}</code>. {resultado.run.toolError?.message ?? resultado.run.notExecutedReason}</p><p>Comparación: <code>{resultado.comparacion.comparable ? 'comparable' : 'no comparable'}</code>. Revisa los hallazgos resueltos y nuevos en la comparación.</p><div className="ar-pcb__actions"><a className="dx-btn dx-btn--glass" href={`/pcbqa?revision=${encodeURIComponent(resultado.run.runId)}`}>Abrir revisión registrada</a><a className="dx-btn dx-btn--glass" href={`/pcbqa?revision=${encodeURIComponent(resultado.run.runId)}#comparacion`}>Ver comparación</a></div>{resultado.comparacion.notComparableReasons.map((s) => <p key={s}>{s}</p>)}{resultado.notChecked.map((s) => <p key={s}>{s}</p>)}</div>}
    <details className="ar-pcb__pending" open><summary>Lo no comprobado en esta revisión</summary>{run.coverage.notChecked.map((s) => <p key={s}>{s}</p>)}{run.coverage.notChecked.length === 0 && <p>El registro no detalla cobertura pendiente; no implica validación funcional.</p>}</details>
  </section>;
}
