'use client';

import { useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from 'react';
import type { PcbQaFinding, PcbQaRun } from '@/contracts/pcbqa';
import type { FichaGuardada } from '@/huecos/contexto/entrevista';
import type { Cambio } from '@/huecos/edicion/cambios';
import { pulsar } from './FondoVivo';
import { Severidad } from './etiquetas';
import { IconoAdjuntar, IconoCerrar, IconoEnviar, IconoFijar, IconoFlecha, IconoMas, IconoPlaca } from './iconos';
import { detenerPuente, enviarAlPuente, estadoPuente, historialPuente, leerPuente, limpiarEnlace, nuevaSesionPuente, olvidarPuente, type EstadoPuente, type Puente, type RespuestaPuente } from './puente';

/**
 * Chat de la revisión, con una sesión persistente del agente por proyecto (CLI de Claude). Cada mensaje
 * invoca la skill knowledge-drc y retoma la sesión; el avance llega en vivo. El hilo se recupera del
 * servidor al abrir el panel. El agente solo propone cambios del catálogo; cada uno se aplica en una
 * copia cuando la persona lo aprueba, y el DRC decide el resultado.
 *
 * Raspberry Pi 4: con la vista de la Pi 4 abierta (sin corrida), el chat habla con el mismo agente sobre las
 * piezas de la Pi 4 (`/api/chat/pi4`). Cada cambio aprobado crea una copia nueva por hash (`/pcbqa/demo-pi4`);
 * el original no cambia y el DRC no se ejecuta sobre el boardview.
 *
 * Modo «Mi PC»: si el navegador está conectado al puente local (`npm run puente`), el mismo chat habla con
 * Claude Code en el Mac de la persona, que puede editar el repo y correr comandos. Ver `puente.ts`.
 */

export const MIME_HALLAZGO = 'application/x-drc-hallazgo';

type Reaccion = 'visto' | 'revisar' | 'fijado';
interface Accion { cambio: Cambio; motivo: string; descripcion: string; estado: 'propuesta' | 'aplicando' | 'aplicada' | 'error'; detalle?: string }
type Mensaje =
  | { id: string; tipo: 'sistema'; texto: string; detalle?: string; reacciones: Reaccion[] }
  | { id: string; tipo: 'documento'; runId: string; revision: string; hallazgo: PcbQaFinding; reacciones: Reaccion[] }
  | { id: string; tipo: 'persona'; texto: string; reacciones: Reaccion[] }
  | { id: string; tipo: 'ficha'; ficha: FichaGuardada; reacciones: Reaccion[] }
  | { id: string; tipo: 'agente'; texto: string; fuentes: string[]; acciones: Accion[]; descartadas: string[]; modelo: string; ms: number; runId: string; pasos: string[]; reacciones: Reaccion[]; origen?: 'pc' };

type Modo = 'revision' | 'pc';
type ConexionPc = { estado: 'sin-enlace' } | { estado: 'probando' } | { estado: 'conectado'; info: EstadoPuente } | { estado: 'caido'; motivo: string };

const aMensajePc = (r: RespuestaPuente, id: string): Mensaje => ({
  id, tipo: 'agente', origen: 'pc', texto: r.texto, fuentes: [], acciones: [], descartadas: [], modelo: r.modelo, ms: r.ms, runId: '', pasos: r.pasos ?? [], reacciones: [],
});
const avisoPc = (texto: string, detalle?: string): Mensaje => ({ id: nuevoId(), tipo: 'sistema', reacciones: [], texto, detalle });
const enPanelLocal = () => typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

interface SesionVista { id: string; mensajes: number }
interface RespuestaServidor { texto: string; fuentes?: string[]; acciones?: Omit<Accion, 'estado'>[]; descartadas?: string[]; modelo: string; ms: number; pasos?: string[]; sesion?: { id: string; nueva: boolean; mensajes: number } }

const aMensajeAgente = (d: RespuestaServidor, runId: string, id: string): Mensaje => ({
  id, tipo: 'agente', texto: d.texto, fuentes: d.fuentes ?? [], descartadas: d.descartadas ?? [], modelo: d.modelo, ms: d.ms, runId, reacciones: [], pasos: d.pasos ?? [],
  acciones: (d.acciones ?? []).map((a) => ({ ...a, estado: 'propuesta' as const })),
});

export interface ResultadoAplicar { revision: string; descripcion: string; areaAntes: number | null; areaDespues: number | null; nuevos: number; resueltos: number; comparable: boolean }

const REACCIONES: { id: Reaccion; marca: string; nombre: string }[] = [
  { id: 'visto', marca: '✓', nombre: 'Visto' },
  { id: 'revisar', marca: '◆', nombre: 'Revisar' },
  { id: 'fijado', marca: '↑', nombre: 'Fijar' },
];

let secuencia = 0;
const nuevoId = () => `m${(secuencia++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Mensaje de sistema cuando cambia la revisión activa. Determinista: se arma durante el render. */
function avisoRevision(run: PcbQaRun): Mensaje {
  const errores = run.findings.filter((f) => f.severity === 'error').length;
  const avisos = run.findings.length - errores;
  return { id: `rev-${run.runId}`, tipo: 'sistema', reacciones: [], texto: `Revisión ${run.projectId}/${run.revisionId} activa`, detalle: `${run.engine.name} ${run.engine.version} · ${errores} ${errores === 1 ? 'error' : 'errores'} · ${avisos} ${avisos === 1 ? 'aviso' : 'avisos'}${run.isSampleData ? ' · datos de ejemplo' : ''}` };
}

/** La Pi 4 abierta en el panel: revisión a la vista (null = original) y cómo mostrar una copia nueva. */
export interface ChatPi4 { revision: string | null; onRevision: (revision: string) => void }
const ORIGINAL_PI4 = 'original';
const nombrePi4 = (revision: string | null) => (revision ? `copia ${revision.slice(0, 8)}` : 'original');
const avisoPi4 = (revision: string | null): Mensaje => ({
  id: `pi4-${revision ?? ORIGINAL_PI4}`, tipo: 'sistema', reacciones: [], texto: `Raspberry Pi 4 · ${nombrePi4(revision)} activa`,
  detalle: 'Pide mover o quitar piezas. Cada cambio que apruebes crea una copia nueva; el original no cambia. DRC no ejecutado: el boardview no trae Edge.Cuts.',
});

export function ChatContexto({ run, pi4 = null, seleccionado, adjuntos, ficha, onAdjuntar, onQuitar, onVerEnPlaca, onIrPropuesta, onIrContexto, onAplicar, onCerrar }: {
  run: PcbQaRun | null;
  /** Con la Pi 4 abierta y sin corrida, el chat edita la Pi 4 en copias. */
  pi4?: ChatPi4 | null;
  seleccionado: PcbQaFinding | null;
  adjuntos: string[];
  /** Ficha de producto vigente. Viaja con el paquete del agente; aquí se muestra como adjunto fijo. */
  ficha: FichaGuardada | null;
  onAdjuntar: (findingId: string) => void;
  onQuitar: (findingId: string) => void;
  onVerEnPlaca: (findingId: string) => void;
  onIrPropuesta: (findingId: string) => void;
  onIrContexto: () => void;
  onAplicar: (baseRunId: string, cambio: Cambio) => Promise<ResultadoAplicar>;
  onCerrar: () => void;
}) {
  const esPi4 = !run && !!pi4;
  const revPi4 = pi4?.revision ?? null;
  const [mensajes, setMensajes] = useState<Mensaje[]>(() => (run ? [avisoRevision(run)] : pi4 ? [avisoPi4(pi4.revision)] : []));
  const [texto, setTexto] = useState('');
  const [sobre, setSobre] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [pasosVivos, setPasosVivos] = useState<string[]>([]);
  const [sesion, setSesion] = useState<SesionVista | null>(null);
  const proyecto = run?.projectId ?? (esPi4 ? 'raspberry-pi4' : null);
  const apiChat = esPi4 ? '/api/chat/pi4' : `/api/chat?projectId=${encodeURIComponent(proyecto ?? '')}`;
  const [ultimo, setUltimo] = useState<string | null>(null);
  const [ultimaRev, setUltimaRev] = useState<string | null>(run?.runId ?? null);
  const hilo = useRef<HTMLOListElement>(null);

  // Modo «Mi PC»: conversación aparte con Claude Code en el Mac, a través del puente local.
  const [modo, setModo] = useState<Modo>('revision');
  const [puente, setPuente] = useState<Puente | null>(null);
  const [pc, setPc] = useState<ConexionPc>({ estado: 'sin-enlace' });
  const [mensajesPc, setMensajesPc] = useState<Mensaje[]>([]);
  const conectarPc = async (p: Puente | null, elegir: boolean) => {
    setPuente(p);
    if (!p) { setPc({ estado: 'sin-enlace' }); return; }
    setPc({ estado: 'probando' });
    try {
      const info = await estadoPuente(p);
      setPc({ estado: 'conectado', info });
      if (elegir) setModo('pc');
      const h = await historialPuente(p).catch(() => null);
      if (h?.intercambios.length) {
        const previos: Mensaje[] = [avisoPc(`Conversación recuperada · ${h.intercambios.length} ${h.intercambios.length === 1 ? 'intercambio' : 'intercambios'}`, `Claude Code en ${info.equipo} · ${info.carpeta}`)];
        for (const [i, x] of h.intercambios.entries()) {
          previos.push({ id: `pc-p-${i}`, tipo: 'persona', texto: x.mensaje, reacciones: [] });
          previos.push(aMensajePc(x.respuesta, `pc-a-${i}`));
        }
        setMensajesPc(previos);
      } else setMensajesPc([avisoPc(`Conectado a Claude Code en ${info.equipo}`, `${info.carpeta}${info.rama ? ` · rama ${info.rama}` : ''} · ${info.version ?? 'versión desconocida'}`)]);
    } catch (err) {
      setPc({ estado: 'caido', motivo: err instanceof Error && err.name !== 'TimeoutError' ? err.message : 'El puente no responde.' });
    }
  };
  useEffect(() => {
    // En Vercel el chat de revisión no tiene agente: si hay puente, se abre directo en «Mi PC».
    limpiarEnlace();
    void conectarPc(leerPuente(), !enPanelLocal());
  }, []);

  // Cambios de revisión y de hallazgo abierto: se anotan en el hilo durante el render (patrón de prop previa).
  const runId = run?.runId ?? null;
  if (runId !== ultimaRev) {
    setUltimaRev(runId);
    if (run && !mensajes.some((m) => m.id === `rev-${run.runId}`)) setMensajes((ms) => [...ms, avisoRevision(run)]);
  }
  const [ultimaPi4, setUltimaPi4] = useState<string | null>(revPi4);
  if (esPi4 && revPi4 !== ultimaPi4) {
    setUltimaPi4(revPi4);
    if (!mensajes.some((m) => m.id === `pi4-${revPi4 ?? ORIGINAL_PI4}`)) setMensajes((ms) => [...ms, avisoPi4(revPi4)]);
  }
  const actual = seleccionado?.findingId ?? null;
  if (actual !== ultimo) {
    setUltimo(actual);
    // El documento guarda su revisión y una copia del hallazgo: no se reasigna al cambiar de revisión.
    if (actual && run && seleccionado && !mensajes.some((m) => m.tipo === 'documento' && m.runId === run.runId && m.hallazgo.findingId === actual))
      setMensajes((ms) => [...ms, { id: `doc-${run.runId}-${actual}`, tipo: 'documento', runId: run.runId, revision: `${run.projectId}/${run.revisionId}`, hallazgo: seleccionado, reacciones: [] }]);
  }

  // Al abrir el chat de un proyecto, recupera del servidor la conversación vigente y su sesión.
  useEffect(() => {
    if (!proyecto) return;
    let vivo = true;
    fetch(apiChat, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { sesion: { sessionId: string; mensajes: number } | null; intercambios: { fecha: string; runId?: string; revision?: string | null; mensaje: string; respuesta: RespuestaServidor }[] } | null) => {
        if (!vivo || !d) return;
        if (d.sesion) setSesion({ id: d.sesion.sessionId, mensajes: d.sesion.mensajes });
        if (!d.intercambios.length) return;
        const previos: Mensaje[] = [{ id: 'hist-aviso', tipo: 'sistema', reacciones: [], texto: `Conversación recuperada · ${d.intercambios.length} ${d.intercambios.length === 1 ? 'intercambio' : 'intercambios'}`, detalle: 'Las acciones anteriores se pueden volver a aplicar sobre la revisión en que se propusieron.' }];
        for (const [i, x] of d.intercambios.entries()) {
          previos.push({ id: `hist-p-${i}`, tipo: 'persona', texto: x.mensaje, reacciones: [] });
          previos.push(aMensajeAgente(x.respuesta, x.runId ?? x.revision ?? ORIGINAL_PI4, `hist-a-${i}`));
        }
        setMensajes((ms) => [...previos, ...ms.filter((m) => !m.id.startsWith('hist-'))]);
      })
      .catch(() => {});
    return () => { vivo = false; };
    // apiChat depende solo de proyecto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyecto]);

  // Una ficha nueva (o la que llega al abrir el panel) queda en el hilo con su enlace a la vista Contexto.
  const fichaId = ficha?.id ?? null;
  const [fichaVista, setFichaVista] = useState<string | null>(null);
  if (fichaId !== fichaVista) {
    setFichaVista(fichaId);
    if (ficha && !mensajes.some((m) => m.id === `ficha-${ficha.id}`)) setMensajes((ms) => [...ms, { id: `ficha-${ficha.id}`, tipo: 'ficha', ficha, reacciones: [] }]);
  }

  useEffect(() => {
    const el = hilo.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [mensajes.length, pensando, pasosVivos.length]);

  const hallazgo = (id: string) => run?.findings.find((f) => f.findingId === id) ?? null;
  const esPc = modo === 'pc';
  const disponible = esPc ? pc.estado === 'conectado' : esPi4 || (!!run && !run.isSampleData);
  const lista = esPc ? mensajesPc : mensajes;
  const setLista = esPc ? setMensajesPc : setMensajes;

  /** Lo que la persona tiene abierto en el panel, como referencia para Claude Code. */
  const contextoPanel = () => [
    `Panel DRC en ${location.origin}${location.pathname}.`,
    run ? `Revisión activa: ${run.projectId}/${run.revisionId} (runId ${run.runId}${run.isSampleData ? ', datos de ejemplo' : ''}); ${run.findings.length} hallazgos.` : 'Sin revisión activa.',
    seleccionado ? `Hallazgo abierto: ${seleccionado.ruleCode} (${seleccionado.severity}) — ${seleccionado.message}` : null,
    adjuntos.length ? `Hallazgos adjuntos: ${adjuntos.map((id) => hallazgo(id)?.ruleCode ?? id).join(', ')}.` : null,
  ].filter(Boolean).join('\n');

  const enviarPc = async (t: string) => {
    if (!puente) return;
    setMensajesPc((ms) => [...ms, { id: nuevoId(), tipo: 'persona', texto: t, reacciones: [] }]);
    setTexto('');
    setPensando(true);
    setPasosVivos([]);
    pulsar(0.86, 0.85);
    try {
      const r = await enviarAlPuente(puente, t, contextoPanel(), (paso) => setPasosVivos((ps) => [...ps, paso]));
      setPc((c) => (c.estado === 'conectado' ? { ...c, info: { ...c.info, rama: r.rama, sesion: { id: r.sesion.id, mensajes: r.sesion.mensajes } } } : c));
      setMensajesPc((ms) => [...ms, aMensajePc(r, nuevoId())]);
    } catch (err) {
      setMensajesPc((ms) => [...ms, avisoPc('Claude Code no respondió', err instanceof Error ? err.message : String(err))]);
    } finally {
      setPensando(false);
    }
  };

  const enviar = async (e?: FormEvent) => {
    e?.preventDefault();
    const t = texto.trim();
    if (esPc) { if (t && !pensando && disponible) await enviarPc(t); return; }
    if (!t || (!run && !esPi4) || pensando) return;
    // En la Pi 4 el «runId» del mensaje es la revisión sobre la que se propuso (o «original»).
    const base = run ? run.runId : revPi4 ?? ORIGINAL_PI4;
    const historial = mensajes.filter((m): m is Extract<Mensaje, { tipo: 'persona' | 'agente' }> => m.tipo === 'persona' || m.tipo === 'agente')
      .slice(-8).map((m) => ({ rol: m.tipo, texto: m.texto }));
    setMensajes((ms) => [...ms, { id: nuevoId(), tipo: 'persona', texto: t, reacciones: [] }]);
    setTexto('');
    setPensando(true);
    setPasosVivos([]);
    pulsar(0.86, 0.85);
    try {
      const res = await fetch(esPi4 ? '/api/chat/pi4' : '/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(run
          ? { runId: run.runId, mensaje: t, historial, adjuntos, seleccionado: seleccionado?.findingId ?? null }
          : { revision: revPi4, mensaje: t, historial }),
      });
      if (!res.ok || !res.body) {
        const d = await res.json().catch(() => null);
        throw new Error(d?.error ?? `El agente respondió ${res.status}.`);
      }
      // Server-Sent Events: `paso` mientras trabaja, `fin` con la respuesta, `error` si falla.
      const lector = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '', final: RespuestaServidor | null = null, fallo: string | null = null;
      for (;;) {
        const { value, done } = await lector.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let corte;
        while ((corte = buf.indexOf('\n\n')) >= 0) {
          const bloque = buf.slice(0, corte); buf = buf.slice(corte + 2);
          const evento = /^event: (.+)$/m.exec(bloque)?.[1];
          const datos = /^data: (.+)$/m.exec(bloque)?.[1];
          if (!evento || !datos) continue;
          const d = JSON.parse(datos);
          if (evento === 'paso') setPasosVivos((ps) => [...ps, String(d.texto)]);
          else if (evento === 'fin') final = d as RespuestaServidor;
          else if (evento === 'error') fallo = String(d.error);
        }
      }
      if (fallo) throw new Error(fallo);
      if (!final) throw new Error('La conexión con el agente se cortó antes de la respuesta.');
      const r = final;
      if (r.sesion) setSesion({ id: r.sesion.id, mensajes: r.sesion.mensajes });
      setMensajes((ms) => [...ms, aMensajeAgente(r, base, nuevoId())]);
    } catch (err) {
      setMensajes((ms) => [...ms, { id: nuevoId(), tipo: 'sistema', reacciones: [], texto: 'El agente no respondió', detalle: err instanceof Error ? err.message : String(err) }]);
    } finally {
      setPensando(false);
    }
  };
  const teclas = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enviar(); }
  };

  const actualizarAccion = (mid: string, i: number, cambio: Partial<Accion>) => setMensajes((ms) => ms.map((m) => m.id !== mid || m.tipo !== 'agente' ? m
    : { ...m, acciones: m.acciones.map((a, k) => (k === i ? { ...a, ...cambio } : a)) }));
  const aplicar = async (m: Extract<Mensaje, { tipo: 'agente' }>, i: number) => {
    actualizarAccion(m.id, i, { estado: 'aplicando' });
    if (esPi4 && pi4) { await aplicarPi4(m, i, pi4); return; }
    try {
      const r = await onAplicar(m.runId, m.acciones[i].cambio);
      const area = r.areaAntes !== null && r.areaDespues !== null && r.areaAntes !== r.areaDespues ? ` · área ${r.areaAntes} → ${r.areaDespues} mm²` : '';
      actualizarAccion(m.id, i, { estado: 'aplicada', detalle: `Revisión ${r.revision}` });
      setMensajes((ms) => [...ms, { id: nuevoId(), tipo: 'sistema', reacciones: [], texto: `Cambio aplicado en una copia: revisión ${r.revision}`,
        detalle: `${r.descripcion} DRC: ${r.nuevos ? `${r.nuevos} hallazgos nuevos` : 'ningún hallazgo nuevo'}, ${r.resueltos} resueltos${area}${r.comparable ? '' : ' · no comparable con la base'}. El original no cambió.` }]);
      pulsar(0.6, 0.5);
    } catch (err) {
      actualizarAccion(m.id, i, { estado: 'error', detalle: err instanceof Error ? err.message : String(err) });
    }
  };

  /** Pi 4: la persona aprobó; el servidor aplica el cambio sobre la revisión en que se propuso y guarda una copia. */
  const aplicarPi4 = async (m: Extract<Mensaje, { tipo: 'agente' }>, i: number, p: ChatPi4) => {
    try {
      const res = await fetch('/pcbqa/demo-pi4', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base: m.runId === ORIGINAL_PI4 ? null : m.runId, cambio: m.acciones[i].cambio, confirmado: true }),
      });
      const d = await res.json().catch(() => null) as { revision?: string; descripcion?: string; error?: string } | null;
      if (!res.ok || !d?.revision) throw new Error(d?.error ?? `El servidor respondió ${res.status}.`);
      actualizarAccion(m.id, i, { estado: 'aplicada', detalle: `copia ${d.revision.slice(0, 8)}` });
      setMensajes((ms) => [...ms, { id: nuevoId(), tipo: 'sistema', reacciones: [], texto: `Cambio aplicado en una copia de la Pi 4: ${d.revision!.slice(0, 8)}`,
        detalle: `${d.descripcion ?? ''} DRC no ejecutado. El original no cambió; la placa a la vista es la copia nueva.`.trim() }]);
      p.onRevision(d.revision);
      pulsar(0.6, 0.5);
    } catch (err) {
      actualizarAccion(m.id, i, { estado: 'error', detalle: err instanceof Error ? err.message : String(err) });
    }
  };

  const nuevaConversacion = async () => {
    if (esPc) {
      if (!puente || pensando) return;
      try { await nuevaSesionPuente(puente); } catch (err) { setMensajesPc((ms) => [...ms, avisoPc('No se abrió otra conversación', err instanceof Error ? err.message : String(err))]); return; }
      setPc((c) => (c.estado === 'conectado' ? { ...c, info: { ...c.info, sesion: null } } : c));
      setMensajesPc([avisoPc('Conversación nueva', 'Claude Code abrirá otra sesión con el próximo mensaje.')]);
      return;
    }
    if (!proyecto || pensando) return;
    const res = await fetch(apiChat, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) return;
    setSesion(null);
    setMensajes(run || esPi4 ? [{ ...(run ? avisoRevision(run) : avisoPi4(revPi4)), id: nuevoId() }, { id: nuevoId(), tipo: 'sistema', reacciones: [], texto: 'Conversación nueva', detalle: 'El agente abrirá otra sesión con el próximo mensaje.' }] : []);
  };
  const reaccionar = (id: string, r: Reaccion) => setLista((ms) => ms.map((m) => m.id !== id ? m
    : { ...m, reacciones: m.reacciones.includes(r) ? m.reacciones.filter((x) => x !== r) : [...m.reacciones, r] }));

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setSobre(false);
    const id = e.dataTransfer.getData(MIME_HALLAZGO);
    if (id && hallazgo(id)) { onAdjuntar(id); pulsar(0.86, 0.3); }
  };
  const fijados = lista.filter((m) => m.reacciones.includes('fijado'));
  const sesionPc = pc.estado === 'conectado' ? pc.info.sesion : null;

  return (
    <section className={`chat${sobre ? ' is-drop' : ''}`} aria-labelledby="chat-titulo"
      onDragOver={(e) => { if (e.dataTransfer.types.includes(MIME_HALLAZGO)) { e.preventDefault(); setSobre(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(false); }}
      onDrop={soltar}>
      <header className="chat__head">
        <div>
          <span className="eyebrow">Contexto</span>
          <h2 id="chat-titulo">{esPi4 && !esPc ? 'Chat · Raspberry Pi 4' : 'Chat de la revisión'}</h2>
        </div>
        {esPc
          ? <span className={`chat__estado${disponible ? ' is-on' : ''}`} title={pc.estado === 'conectado' ? `Claude Code en ${pc.info.equipo} · ${pc.info.carpeta}${sesionPc ? ` · retoma en la terminal: claude --resume ${sesionPc.id}` : ''}` : 'Sin conexión con el puente'}><i />Mi PC{sesionPc ? ` · ${sesionPc.id.slice(0, 8)}` : ''}</span>
          : <span className={`chat__estado${disponible ? ' is-on' : ''}`} title={sesion ? `Sesión ${sesion.id} · ${sesion.mensajes} mensajes · cada mensaje invoca /knowledge-drc` : 'Cada mensaje invoca /knowledge-drc en una sesión persistente'}><i />knowledge-drc{sesion ? ` · ${sesion.id.slice(0, 8)}` : ''}</span>}
        <button type="button" className="dx-icon-btn chat__nueva" onClick={nuevaConversacion} disabled={pensando || (esPc ? !sesionPc : !proyecto || !sesion)} aria-label="Nueva conversación" title="Nueva conversación"><IconoMas /></button>
        <button type="button" className="dx-icon-btn chat__cerrar" onClick={onCerrar} aria-label="Cerrar chat"><IconoCerrar /></button>
      </header>

      <div className="chat__modos" role="group" aria-label="Con quién hablas">
        <button type="button" className={`chat__modo${!esPc ? ' is-on' : ''}`} aria-pressed={!esPc} onClick={() => setModo('revision')} disabled={pensando}>Revisión</button>
        <button type="button" className={`chat__modo${esPc ? ' is-on' : ''}`} aria-pressed={esPc} onClick={() => setModo('pc')} disabled={pensando}><i className={`chat__modo-pip is-${pc.estado}`} />Mi PC</button>
      </div>

      {esPc && pc.estado !== 'conectado' && <div className="chat__puente" role="status">
        {pc.estado === 'probando' && <p>Buscando el puente en tu Mac…</p>}
        {pc.estado === 'sin-enlace' && <><p><b>Conecta Claude Code de tu Mac.</b> En la terminal, dentro del repo DRC:</p><code className="mono">npm run puente</code><p>Se abre un enlace que deja este navegador conectado. Para usarlo desde otro equipo o el teléfono: <code className="mono">npm run puente -- --tunel</code>.</p></>}
        {pc.estado === 'caido' && <><p><b>El puente no responde.</b> {pc.motivo}</p><p>Revisa que <code className="mono">npm run puente</code> siga abierto en tu Mac. Si lo abriste con <code className="mono">--tunel</code>, la URL cambia en cada arranque: abre el enlace nuevo.</p>
          <div className="doc__acciones"><button type="button" className="dx-chip-btn" onClick={() => void conectarPc(puente, true)}>Reintentar</button><button type="button" className="dx-chip-btn" onClick={() => { olvidarPuente(); void conectarPc(null, true); }}>Olvidar este puente</button></div></>}
      </div>}

      <div className="chat__paquete" aria-label="Contexto adjunto">
        <div className="chat__paquete-top"><span className="eyebrow">Adjuntos</span><span className="mono">{adjuntos.length + (ficha ? 1 : 0)}</span></div>
        {adjuntos.length === 0 && !ficha
          ? <p className="chat__vacio">Arrastra un hallazgo aquí o usa <IconoAdjuntar /> para que el agente lo priorice.</p>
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
        {lista.length === 0 && <li className="chat__vacio chat__vacio--hilo">{esPc ? 'Pide un cambio y Claude Code lo hará en tu Mac.' : 'Elige una revisión o abre la Raspberry Pi 4 para empezar el hilo.'}</li>}
        {lista.map((m) => {
          const f = m.tipo === 'documento' ? m.hallazgo : null;
          const deEstaRevision = m.tipo === 'documento' && m.runId === run?.runId;
          return (
            <li key={m.id} className={`msg msg--${m.tipo}${m.reacciones.includes('fijado') ? ' is-pinned' : ''}`}>
              {m.tipo === 'sistema' && <><span className="msg__autor mono">SISTEMA</span><p className="msg__texto">{m.texto}</p>{m.detalle && <p className="msg__detalle">{m.detalle}</p>}</>}
              {m.tipo === 'ficha' && <>
                <span className="msg__autor mono">FICHA DE PRODUCTO</span>
                <article className="doc">
                  <div className="doc__top"><span className="status-mark status-mark--ok"><i />guardada</span><span className="mono doc__regla">{m.ficha.modo === 'placa' ? 'placa existente' : 'idea'}</span><span className="mono doc__pos">{m.ficha.id.slice(0, 15)}</span></div>
                  <p className="doc__texto">{m.ficha.campos.filter((c) => c.origen === 'usuario').length} datos de la persona · {m.ficha.abiertas.length} preguntas abiertas. Viaja con el paquete del agente.</p>
                  <div className="doc__acciones"><button type="button" className="dx-chip-btn" onClick={onIrContexto}>Ver ficha<IconoFlecha /></button></div>
                </article>
              </>}
              {m.tipo === 'persona' && <><span className="msg__autor mono">TÚ</span><p className="msg__texto">{m.texto}</p></>}
              {m.tipo === 'agente' && <>
                <span className="msg__autor mono">{m.origen === 'pc' ? `MI PC · ${m.modelo}` : `AGENTE · ${m.modelo} · knowledge-drc`} · {(m.ms / 1000).toFixed(1)} s</span>
                {m.pasos.length > 0 && <details className="msg__pasos"><summary>{m.pasos.length} pasos</summary><ol>{m.pasos.map((x, k) => <li key={k}>{x}</li>)}</ol></details>}
                <p className="msg__texto">{m.texto}</p>
                {m.fuentes.length > 0 && <ul className="msg__fuentes" aria-label="Fuentes">{m.fuentes.map((s) => <li key={s} className="mono">{s}</li>)}</ul>}
                {m.acciones.map((a, i) => <article key={i} className={`accion accion--${a.estado}`}>
                  <span className="eyebrow">Cambio propuesto</span>
                  <b>{a.descripcion}</b>
                  {a.motivo && <p>{a.motivo}</p>}
                  {a.estado === 'propuesta' && <button type="button" className="dx-chip-btn dx-chip-btn--fuerte" onClick={() => aplicar(m, i)}>Aplicar en una copia<IconoFlecha /></button>}
                  {a.estado === 'aplicando' && <span className="accion__estado" aria-busy="true">{esPi4 ? 'Editando una copia de la Pi 4…' : 'Editando la copia y corriendo el DRC…'}</span>}
                  {a.estado === 'aplicada' && <span className="accion__estado is-ok">Aplicado · {a.detalle}</span>}
                  {a.estado === 'error' && <>
                    <span className="accion__estado is-bad" role="alert">No se aplicó: {a.detalle} La propuesta sigue pendiente.</span>
                    <button type="button" className="dx-chip-btn" onClick={() => aplicar(m, i)}>Volver a intentar<IconoFlecha /></button>
                  </>}
                </article>)}
                {m.descartadas.length > 0 && <p className="msg__detalle">Descartadas por el servidor: {m.descartadas.join(' ')}</p>}
              </>}
              {m.tipo === 'documento' && f && <>
                <span className="msg__autor mono">HALLAZGO ABIERTO · {m.revision}</span>
                <article className="doc" data-spotlight>
                  <div className="doc__top"><Severidad f={f} /><span className="mono doc__regla">{f.ruleCode}</span><span className="mono doc__pos">{f.location ? `${f.location.x.toFixed(2)}, ${f.location.y.toFixed(2)}` : 'sin posición'}</span></div>
                  <p className="doc__texto">{f.message}</p>
                  <p className="doc__evidencia mono">{f.evidence.jsonPointer}</p>
                  {deEstaRevision ? <div className="doc__acciones">
                    {f.location && <button type="button" className="dx-chip-btn" onClick={() => onVerEnPlaca(f.findingId)}><IconoPlaca />Ver en placa</button>}
                    <button type="button" className="dx-chip-btn" onClick={() => adjuntos.includes(f.findingId) ? onQuitar(f.findingId) : onAdjuntar(f.findingId)} aria-pressed={adjuntos.includes(f.findingId)}><IconoAdjuntar />{adjuntos.includes(f.findingId) ? 'Adjunto' : 'Adjuntar'}</button>
                    <button type="button" className="dx-chip-btn dx-chip-btn--fuerte" onClick={() => onIrPropuesta(f.findingId)}>Preparar propuesta<IconoFlecha /></button>
                  </div> : <p className="doc__evidencia">De la revisión {m.revision}. Elígela para abrirlo en la placa.</p>}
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
        {pensando && <li className="msg msg--pensando" aria-busy="true"><span className="msg__autor mono">{esPc ? 'MI PC' : 'AGENTE'}</span><p className="msg__texto"><span className="chat__puntos"><i /><i /><i /></span>{pasosVivos[pasosVivos.length - 1] ?? (esPc ? 'Conectando con Claude Code…' : 'Conectando con el agente…')}</p>
          {esPc && puente && <div className="doc__acciones"><button type="button" className="dx-chip-btn" onClick={() => void detenerPuente(puente).catch(() => {})}>Detener</button></div>}
          {pasosVivos.length > 1 && <ol className="msg__pasos-vivos">{pasosVivos.slice(0, -1).map((x, k) => <li key={k}>{x}</li>)}</ol>}</li>}
      </ol>

      <form className="chat__composer" onSubmit={enviar}>
        <label className="sr-only" htmlFor="chat-texto">Mensaje para el agente</label>
        <textarea id="chat-texto" rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclas}
          placeholder={esPc ? (disponible ? 'Pide un cambio a Claude Code en tu Mac…' : 'Conecta el puente para hablar con tu Mac') : esPi4 ? 'Pide un cambio en la Pi 4: «mueve J14 3 mm a la izquierda»…' : !run ? 'Sin revisión activa' : run.isSampleData ? 'Elige una revisión real para hablar con el agente' : 'Pide un análisis o un cambio en la placa…'} disabled={!disponible || pensando} />
        <button type="submit" className="chat__enviar" disabled={!texto.trim() || !disponible || pensando} aria-label="Enviar al agente"><IconoEnviar /></button>
        <p className="chat__pie">{esPc
          ? <>Enter envía · Claude Code edita y corre comandos en {pc.estado === 'conectado' ? pc.info.carpeta : 'tu Mac'} · pide confirmación antes de push, deploy o borrar{sesionPc ? <> · en la terminal: <span className="mono">claude --resume {sesionPc.id.slice(0, 8)}…</span></> : null}</>
          : esPi4 ? 'Enter envía · cada mensaje invoca /knowledge-drc · los cambios solo se aplican si los apruebas, en una copia nueva de la Pi 4 · DRC no ejecutado'
          : 'Enter envía · cada mensaje invoca /knowledge-drc en la sesión del proyecto · los cambios solo se aplican si los apruebas, en una copia'}</p>
      </form>
    </section>
  );
}
