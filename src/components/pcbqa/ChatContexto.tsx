'use client';

import { useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from 'react';
import type { PcbQaFinding, PcbQaRun } from '@/contracts/pcbqa';
import type { FichaGuardada } from '@/huecos/contexto/entrevista';
import { pulsar } from './FondoVivo';
import { Severidad } from './etiquetas';
import { IconoAdjuntar, IconoCerrar, IconoEnviar, IconoFijar, IconoFlecha, IconoPlaca } from './iconos';

/**
 * Chat de contexto. Hilo local de la sesión: registra lo que pasa en el panel (corrida cargada,
 * hallazgo abierto) y las notas de la persona. No llama a ningún modelo: el agente solo recibe
 * el paquete revisado del hueco 5 (vista Propuesta). Cada mensaje lo dice.
 */

export const MIME_HALLAZGO = 'application/x-drc-hallazgo';

type Reaccion = 'visto' | 'revisar' | 'fijado';
type Mensaje =
  | { id: string; tipo: 'sistema'; texto: string; detalle?: string; hora: number; reacciones: Reaccion[] }
  | { id: string; tipo: 'documento'; findingId: string; reacciones: Reaccion[] }
  | { id: string; tipo: 'persona'; texto: string; hora: number; reacciones: Reaccion[] }
  | { id: string; tipo: 'ficha'; ficha: FichaGuardada; hora: number; reacciones: Reaccion[] };

const REACCIONES: { id: Reaccion; marca: string; nombre: string }[] = [
  { id: 'visto', marca: '✓', nombre: 'Visto' },
  { id: 'revisar', marca: '◆', nombre: 'Revisar' },
  { id: 'fijado', marca: '↑', nombre: 'Fijar' },
];

let secuencia = 0;
const nuevoId = () => `m${Date.now().toString(36)}${(secuencia++).toString(36)}`;
/** Primer mensaje del hilo: lo que el motor dejó registrado. El hilo se reinicia por corrida (key). */
function inicio(run: PcbQaRun): Mensaje {
  const errores = run.findings.filter((f) => f.severity === 'error').length;
  const avisos = run.findings.length - errores;
  return { id: nuevoId(), tipo: 'sistema', hora: Date.now(), reacciones: [], texto: `Corrida ${run.runId} cargada`, detalle: `${run.engine.name} ${run.engine.version} · ${errores} ${errores === 1 ? 'error' : 'errores'} · ${avisos} ${avisos === 1 ? 'aviso' : 'avisos'}${run.isSampleData ? ' · datos de ejemplo' : ''}` };
}
const hora = (t: number) => new Date(t).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

export function ChatContexto({ run, seleccionado, adjuntos, ficha, onAdjuntar, onQuitar, onVerEnPlaca, onIrPropuesta, onIrContexto, onCerrar }: {
  run: PcbQaRun | null;
  seleccionado: PcbQaFinding | null;
  adjuntos: string[];
  /** Ficha de producto vigente. Viaja con el paquete del agente; aquí se muestra como adjunto fijo. */
  ficha: FichaGuardada | null;
  onAdjuntar: (findingId: string) => void;
  onQuitar: (findingId: string) => void;
  onVerEnPlaca: (findingId: string) => void;
  onIrPropuesta: (findingId: string) => void;
  onIrContexto: () => void;
  onCerrar: () => void;
}) {
  const [mensajes, setMensajes] = useState<Mensaje[]>(() => run ? [inicio(run)] : []);
  const [texto, setTexto] = useState('');
  const [sobre, setSobre] = useState(false);
  const [ultimo, setUltimo] = useState<string | null>(null);
  const hilo = useRef<HTMLOListElement>(null);

  // Abrir un hallazgo lo deja en el hilo como documento, con sus acciones.
  // Se ajusta durante el render (patrón de prop previa), no en un efecto.
  const actual = seleccionado?.findingId ?? null;
  if (actual !== ultimo) {
    setUltimo(actual);
    if (actual && !mensajes.some((m) => m.tipo === 'documento' && m.findingId === actual))
      setMensajes([...mensajes, { id: `doc-${actual}`, tipo: 'documento', findingId: actual, reacciones: [] }]);
  }

  // Una ficha nueva (o la que llega al abrir el panel) queda en el hilo con su enlace a la vista Contexto.
  const fichaId = ficha?.id ?? null;
  const [fichaVista, setFichaVista] = useState<string | null>(null);
  if (fichaId !== fichaVista) {
    setFichaVista(fichaId);
    if (ficha) setMensajes((ms) => [...ms, { id: `ficha-${ficha.id}`, tipo: 'ficha', ficha, hora: Date.now(), reacciones: [] }]);
  }

  useEffect(() => {
    const el = hilo.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [mensajes.length]);

  const hallazgo = (id: string) => run?.findings.find((f) => f.findingId === id) ?? null;

  const enviar = (e?: FormEvent) => {
    e?.preventDefault();
    const t = texto.trim();
    if (!t) return;
    setMensajes((ms) => [...ms,
      { id: nuevoId(), tipo: 'persona', texto: t, hora: Date.now(), reacciones: [] },
      { id: nuevoId(), tipo: 'sistema', hora: Date.now(), reacciones: [], texto: 'Nota guardada en esta sesión', detalle: 'No se envió a ningún modelo. El agente solo recibe el paquete que revisas en Propuesta.' },
    ]);
    setTexto('');
    pulsar(0.86, 0.85);
  };
  const teclas = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar(); }
  };
  const reaccionar = (id: string, r: Reaccion) => setMensajes((ms) => ms.map((m) => m.id !== id ? m
    : { ...m, reacciones: m.reacciones.includes(r) ? m.reacciones.filter((x) => x !== r) : [...m.reacciones, r] }));

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setSobre(false);
    const id = e.dataTransfer.getData(MIME_HALLAZGO);
    if (id && hallazgo(id)) { onAdjuntar(id); pulsar(0.86, 0.3); }
  };
  const fijados = mensajes.filter((m) => m.reacciones.includes('fijado'));

  return (
    <section className={`chat${sobre ? ' is-drop' : ''}`} aria-labelledby="chat-titulo"
      onDragOver={(e) => { if (e.dataTransfer.types.includes(MIME_HALLAZGO)) { e.preventDefault(); setSobre(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(false); }}
      onDrop={soltar}>
      <header className="chat__head">
        <div>
          <span className="eyebrow">Contexto</span>
          <h2 id="chat-titulo">Chat de la revisión</h2>
        </div>
        <span className="chat__estado" title="El agente real se configura con PCBQA_AGENTE_URL"><i />Local</span>
        <button type="button" className="dx-icon-btn chat__cerrar" onClick={onCerrar} aria-label="Cerrar chat"><IconoCerrar /></button>
      </header>

      <div className="chat__paquete" aria-label="Contexto adjunto">
        <div className="chat__paquete-top"><span className="eyebrow">Adjuntos</span><span className="mono">{adjuntos.length + (ficha ? 1 : 0)}</span></div>
        {adjuntos.length === 0 && !ficha
          ? <p className="chat__vacio">Arrastra un hallazgo aquí o usa <IconoAdjuntar /> para sumarlo al contexto.</p>
          : <ul className="chat__chips">{ficha && <li className="chip">
            <span className="chip__pip chip__pip--ficha" />
            <span className="mono">FICHA · {ficha.modo === 'placa' ? 'PLACA' : 'IDEA'}</span>
            <button type="button" className="chip__ir" onClick={onIrContexto} aria-label="Ver la ficha de producto"><IconoFlecha /></button>
          </li>}{adjuntos.map((id) => { const f = hallazgo(id); return f && <li key={id} className="chip">
            <span className={`chip__pip chip__pip--${f.severity === 'error' ? 'bad' : 'warn'}`} />
            <span className="mono">{f.ruleCode}</span>
            <button type="button" onClick={() => onQuitar(id)} aria-label={`Quitar ${f.ruleCode} del contexto`}><IconoCerrar /></button>
          </li>; })}</ul>}
      </div>

      {fijados.length > 0 && <div className="chat__fijados"><IconoFijar /><span>{fijados.length} {fijados.length === 1 ? 'mensaje fijado' : 'mensajes fijados'}</span></div>}

      <ol className="chat__hilo" ref={hilo} aria-live="polite">
        {mensajes.length === 0 && <li className="chat__vacio chat__vacio--hilo">Elige una revisión para empezar el hilo.</li>}
        {mensajes.map((m, i) => {
          const f = m.tipo === 'documento' ? hallazgo(m.findingId) : null;
          return (
            <li key={m.id} className={`msg msg--${m.tipo}${m.reacciones.includes('fijado') ? ' is-pinned' : ''}`} style={{ ['--i' as string]: i }}>
              {m.tipo === 'sistema' && <><span className="msg__autor mono">SISTEMA · {hora(m.hora)}</span><p className="msg__texto">{m.texto}</p>{m.detalle && <p className="msg__detalle">{m.detalle}</p>}</>}
              {m.tipo === 'ficha' && <>
                <span className="msg__autor mono">FICHA DE PRODUCTO · {hora(m.hora)}</span>
                <article className="doc">
                  <div className="doc__top"><span className="status-mark status-mark--ok"><i />guardada</span><span className="mono doc__regla">{m.ficha.modo === 'placa' ? 'placa existente' : 'idea'}</span><span className="mono doc__pos">{m.ficha.id.slice(0, 15)}</span></div>
                  <p className="doc__texto">{m.ficha.campos.filter((c) => c.origen === 'usuario').length} datos de la persona · {m.ficha.abiertas.length} preguntas abiertas. Viaja con el paquete del agente.</p>
                  <div className="doc__acciones"><button type="button" className="dx-chip-btn" onClick={onIrContexto}>Ver ficha<IconoFlecha /></button></div>
                </article>
              </>}
              {m.tipo === 'persona' && <><span className="msg__autor mono">TÚ · {hora(m.hora)}</span><p className="msg__texto">{m.texto}</p></>}
              {m.tipo === 'documento' && f && <>
                <span className="msg__autor mono">HALLAZGO ABIERTO</span>
                <article className="doc" data-spotlight>
                  <div className="doc__top"><Severidad f={f} /><span className="mono doc__regla">{f.ruleCode}</span><span className="mono doc__pos">{f.location ? `${f.location.x.toFixed(2)}, ${f.location.y.toFixed(2)}` : 'sin posición'}</span></div>
                  <p className="doc__texto">{f.message}</p>
                  <p className="doc__evidencia mono">{f.evidence.jsonPointer}</p>
                  <div className="doc__acciones">
                    {f.location && <button type="button" className="dx-chip-btn" onClick={() => onVerEnPlaca(f.findingId)}><IconoPlaca />Ver en placa</button>}
                    <button type="button" className="dx-chip-btn" onClick={() => adjuntos.includes(f.findingId) ? onQuitar(f.findingId) : onAdjuntar(f.findingId)} aria-pressed={adjuntos.includes(f.findingId)}><IconoAdjuntar />{adjuntos.includes(f.findingId) ? 'Adjunto' : 'Adjuntar'}</button>
                    <button type="button" className="dx-chip-btn dx-chip-btn--fuerte" onClick={() => onIrPropuesta(f.findingId)}>Preparar propuesta<IconoFlecha /></button>
                  </div>
                </article>
              </>}
              <div className="msg__reacciones" role="group" aria-label="Reacciones">
                {REACCIONES.map((r) => <button key={r.id} type="button" className={`reaccion${m.reacciones.includes(r.id) ? ' is-on' : ''}`} aria-pressed={m.reacciones.includes(r.id)} onClick={() => reaccionar(m.id, r.id)} title={r.nombre}>
                  <span aria-hidden="true">{r.marca}</span><span className="sr-only">{r.nombre}</span>
                </button>)}
              </div>
            </li>
          );
        })}
      </ol>

      <form className="chat__composer" onSubmit={enviar}>
        <label className="sr-only" htmlFor="chat-texto">Nota para el hilo</label>
        <textarea id="chat-texto" rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclas} placeholder={run ? 'Anota una pregunta o una decisión…' : 'Sin revisión activa'} disabled={!run} />
        <button type="submit" className="chat__enviar" disabled={!texto.trim()} aria-label="Guardar nota"><IconoEnviar /></button>
        <p className="chat__pie">Enter guarda · Shift+Enter salto de línea · no se envía a un modelo</p>
      </form>
    </section>
  );
}
