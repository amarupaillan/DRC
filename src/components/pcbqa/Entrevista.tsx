'use client';

import { useEffect, useRef, useState, type KeyboardEvent as TeclaReact } from 'react';
import {
  fichaYaml, opcionDe, podar, recorrer, revisarRespuesta, secuencia,
  type Disponibilidad, type FichaGuardada, type Opcion, type Pregunta, type Respuesta, type Respuestas,
} from '@/huecos/contexto/entrevista';
import { pulsar } from './FondoVivo';
import { IconoEnviar, IconoFlecha } from './iconos';
import './contexto.css';

/**
 * Vista 01 · Contexto. Entrevista de la ficha de producto (A9) con el lenguaje del chat del dock:
 * el sistema pregunta, la persona responde. Es un árbol fijo de preguntas, no un modelo: cada
 * respuesta escribe un campo y «No sé» lo deja en null. Las respuestas viven en el panel, así
 * que cambiar de vista no las pierde.
 */

const MARCA: Record<Disponibilidad, { clase: string; texto: string }> = {
  hoy: { clase: 'ok', texto: 'hoy' },
  parcial: { clase: 'warn', texto: 'parcial' },
  aun_no: { clase: 'idle', texto: 'aún no' },
};

/** Texto corto de la respuesta, para la burbuja ya contestada. */
function resumen(p: Pregunta, r: Respuesta): string {
  if (p.tipo === 'texto') return `«${(r.texto ?? '').trim()}»`;
  const o = opcionDe(p, r);
  if (!o) return '—';
  if (o.pide === 'medidas' && r.medidas) return `${r.medidas.largo_mm} × ${r.medidas.ancho_mm} mm`;
  if (o.pide === 'referencias' && r.referencias) return r.referencias.join(', ');
  return o.texto;
}

/** Avisos que dependen de la combinación de respuestas. Cada uno dice qué no se va a poder comprobar. */
function avisos(r: Respuestas): string[] {
  const out: string[] = [];
  if (r.energia?.opcionId === 'red_ac') out.push('220 V: lo conectado a la red no se diseña solo (C2 · nivel C). El sistema prepara datos y riesgos; una persona diseña.');
  if (r.conectividad?.opcionId === 'wifi' || r.conectividad?.opcionId === 'bluetooth') out.push('Radio: se usa un módulo certificado; la antena queda en «solo asiste».');
  if (r.objetivo?.opcionId === 'forma') out.push('Forma: el generador de contorno es el paso 8 del roadmap. Hoy se registra el pedido, no se construye.');
  if (r.meta?.opcionId === 'menos25') out.push('Ruteo: sin autorruteador integrado, achicar 25 % probablemente deja pistas sueltas. El informe lo dirá.');
  if (r.meta?.opcionId === 'capas') out.push('Capas: bajar capas es «solo asiste» y casi siempre exige rutear de nuevo.');
  return out;
}

/** Contorno objetivo dibujado a escala dentro de un marco de 180 × 100. */
function contorno(r: Respuestas): { w: number; h: number; etiqueta: string; redondo: boolean; ancladoDerecha: boolean; placa: boolean } | null {
  const placa = r.modo?.opcionId === 'placa' && Boolean(r.placa);
  const ancladoDerecha = Boolean(r.fijas && r.fijas.opcionId !== 'nada');
  const dims = (l: number, a: number, etiqueta: string) => {
    const s = Math.min(180 / l, 100 / a);
    return { w: l * s, h: a * s, etiqueta, redondo: false, ancladoDerecha, placa };
  };
  if (r.modo?.opcionId === 'idea') {
    const m = r.medidas;
    if (m?.medidas) return dims(m.medidas.largo_mm, m.medidas.ancho_mm, `envolvente · ${m.medidas.largo_mm} × ${m.medidas.ancho_mm} mm`);
    if (m?.opcionId === 'tarjeta') return dims(85, 54, 'envolvente · ≈ 85 × 54 mm');
    if (m?.opcionId === 'fosforos') return dims(50, 35, 'envolvente · ≈ 50 × 35 mm');
    if (r.forma) return { w: 180, h: 100, etiqueta: 'envolvente · medidas sin definir', redondo: r.forma.opcionId === 'cuerpo', ancladoDerecha, placa };
    return null;
  }
  if (!placa) return null;
  const f = { max: 0.82, menos10: Math.sqrt(0.9), menos25: Math.sqrt(0.75) }[r.meta?.opcionId ?? ''];
  if (f) return { w: 180 * f, h: 100 * f, etiqueta: `objetivo · ${Math.round(f * f * 100)} % del área`, redondo: false, ancladoDerecha, placa };
  if (r.meta?.opcionId === 'redonda') return { w: 100, h: 100, etiqueta: 'objetivo · redonda', redondo: true, ancladoDerecha, placa };
  if (r.meta?.medidas) return { ...dims(r.meta.medidas.largo_mm, r.meta.medidas.ancho_mm, `objetivo · ${r.meta.medidas.largo_mm} × ${r.meta.medidas.ancho_mm} mm`), placa };
  return { w: 180, h: 100, etiqueta: 'contorno actual', redondo: false, ancladoDerecha, placa };
}

/** YAML con la clave atenuada y los valores desconocidos (null) en gris: se lee qué falta de un vistazo. */
function Yaml({ texto }: { texto: string }) {
  return (
    <>
      {texto.split('\n').map((linea, i) => {
        const c = linea.indexOf(' #');
        const cuerpo = c >= 0 ? linea.slice(0, c) : linea;
        const nota = c >= 0 ? linea.slice(c) : '';
        const dos = cuerpo.indexOf(':');
        const clave = dos >= 0 ? cuerpo.slice(0, dos + 1) : cuerpo;
        const valor = dos >= 0 ? cuerpo.slice(dos + 1) : '';
        return (
          <span key={i} className="cx-yaml__l">
            <span className={cuerpo.trimStart().startsWith('#') ? 'cx-yaml__nota' : 'cx-yaml__k'}>{clave}</span>
            {valor && <span className={valor.trim() === 'null' ? 'cx-yaml__nulo' : 'cx-yaml__v'}>{valor}</span>}
            {nota && nota.trim() !== '# usuario' && <span className="cx-yaml__nota">{nota}</span>}
            {'\n'}
          </span>
        );
      })}
    </>
  );
}

function DatoExtra({ opcion, onListo }: { opcion: Opcion; onListo: (r: Partial<Respuesta>) => void }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [refs, setRefs] = useState('');
  if (opcion.pide === 'medidas') {
    const ok = Number(a) > 0 && Number(b) > 0;
    return (
      <form className="cx-extra" onSubmit={(e) => { e.preventDefault(); if (ok) onListo({ medidas: { largo_mm: Number(a), ancho_mm: Number(b) } }); }}>
        <label><span className="sr-only">Largo en mm</span><input className="pq-input mono" autoFocus inputMode="decimal" placeholder="largo" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <span className="mono cx-extra__x" aria-hidden="true">×</span>
        <label><span className="sr-only">Ancho en mm</span><input className="pq-input mono" inputMode="decimal" placeholder="ancho" value={b} onChange={(e) => setB(e.target.value)} /></label>
        <span className="mono cx-extra__x">mm</span>
        <button className="dx-chip-btn dx-chip-btn--fuerte" type="submit" disabled={!ok}>Usar<IconoFlecha /></button>
      </form>
    );
  }
  const lista = refs.split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
  return (
    <form className="cx-extra" onSubmit={(e) => { e.preventDefault(); if (lista.length) onListo({ referencias: lista }); }}>
      <label className="cx-extra__ancho"><span className="sr-only">Referencias fijas</span><input className="pq-input mono" autoFocus placeholder="J1, U3, SW2" value={refs} onChange={(e) => setRefs(e.target.value)} /></label>
      <button className="dx-chip-btn dx-chip-btn--fuerte" type="submit" disabled={!lista.length}>Usar<IconoFlecha /></button>
    </form>
  );
}

export function Entrevista({ respuestas: r, onRespuestas: setR, anterior, onGuardada }: {
  respuestas: Respuestas;
  onRespuestas: (r: Respuestas) => void;
  /** La ficha más reciente guardada en el servidor, si hay. */
  anterior: FichaGuardada | null;
  onGuardada: (f: FichaGuardada) => void;
}) {
  const [extra, setExtra] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [guardadaId, setGuardadaId] = useState<string | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [respaldo, setRespaldo] = useState<Respuestas | null>(null);
  const [confirmarReinicio, setConfirmarReinicio] = useState(false);
  const guardarBtn = useRef<HTMLButtonElement>(null);
  const actual = useRef<HTMLLIElement>(null);
  const hilo = useRef<HTMLOListElement>(null);
  const montada = useRef(false);

  const estado = recorrer(r);
  const preguntas = secuencia(r);
  const idxActual = estado.completa ? preguntas.length : preguntas.findIndex((p) => p.id === estado.siguiente.id);
  const pregunta = estado.completa ? null : estado.siguiente;

  const responder = (p: Pregunta, resp: Respuesta) => {
    const motivo = revisarRespuesta(p, resp);
    if (motivo) { setError(motivo); return; }
    // Cambiar una respuesta conserva las siguientes que siguen aplicando. podar quita las que no
    // (otra rama, o la meta de otro objetivo): «Cambiar» no borra trabajo de más.
    setR(podar({ ...(respaldo ?? r), [p.id]: resp }));
    setRespaldo(null); setExtra(null); setTexto(''); setError(null); setNota(null); setGuardadaId(null); setConfirmarReinicio(false);
    pulsar(0.32, 0.55);
  };

  const volverA = (i: number) => {
    const conservar = Object.fromEntries(preguntas.slice(0, i).filter((x) => r[x.id]).map((x) => [x.id, r[x.id]]));
    // Las respuestas de después quedan de respaldo: al responder vuelven las que sigan aplicando.
    setRespaldo((x) => x ?? r);
    setR(conservar); setExtra(null); setError(null); setNota(null); setGuardadaId(null);
    const p = preguntas[i];
    setTexto(p.tipo === 'texto' ? (r[p.id]?.texto ?? '') : '');
  };

  const elegir = (p: Pregunta, o: Opcion) => {
    if (o.bloqueada) { setNota(o.bloqueada); return; }
    if (o.pide) { setExtra(o.id); setError(null); return; }
    responder(p, { opcionId: o.id });
  };

  // Teclado: 1–4 elige y Retroceso vuelve, solo con el foco dentro del hilo y fuera de un campo
  // (WCAG 2.1.4). Mantener una tecla apretada no contesta varias preguntas.
  const teclas = (e: TeclaReact<HTMLElement>) => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) return;
    if (pregunta?.tipo === 'opciones' && /^[1-4]$/.test(e.key)) {
      const o = pregunta.opciones[Number(e.key) - 1];
      if (o) { e.preventDefault(); elegir(pregunta, o); }
    }
    if (e.key === 'Backspace' && idxActual > 0 && t.closest('.cx-opciones')) { e.preventDefault(); volverA(idxActual - 1); }
  };

  // Al avanzar, el hilo baja al final y el foco va a la primera opción disponible, al campo de texto
  // (vive en el composer) o a Guardar si la ficha está completa. Al abrir la vista no se roba el foco.
  const destinoFoco = estado.completa ? 'guardar' : pregunta?.tipo === 'texto' ? 'texto' : 'opcion';
  useEffect(() => {
    const el = hilo.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (!montada.current) { montada.current = true; return; }
    const destino = destinoFoco === 'guardar' ? guardarBtn.current
      : destinoFoco === 'texto' ? document.getElementById('cx-texto')
      : actual.current?.querySelector<HTMLElement>('.cx-extra input, .cx-opcion:not([aria-disabled="true"])');
    destino?.focus({ preventScroll: true });
  }, [idxActual, extra, destinoFoco]);

  const guardar = async () => {
    setGuardando(true); setError(null);
    try {
      const res = await fetch('/api/contexto/ficha', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ respuestas: r }) });
      const d = await res.json().catch(() => null) as { ficha?: FichaGuardada; error?: string } | null;
      if (res.status === 201 && d?.ficha) { setGuardadaId(d.ficha.id); onGuardada(d.ficha); pulsar(0.72, 0.4); }
      else setError(d?.error ?? `El servidor respondió ${res.status}.`);
    } catch (e) {
      setError(`No se pudo guardar (${e instanceof Error ? e.message : String(e)}).`);
    } finally {
      setGuardando(false);
    }
  };

  const enviarTexto = (p: Pregunta) => { if (texto.trim()) responder(p, { texto }); };
  const teclasTexto = (p: Pregunta) => (e: TeclaReact<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviarTexto(p); }
  };

  const yaml = r.modo ? fichaYaml(estado.campos, estado.completa ? estado.abiertas : []) : '';
  const forma = contorno(r);
  const lista = avisos(r);
  const respondidas = Math.max(idxActual, 0);
  const progreso = r.modo ? respondidas / preguntas.length : 0;
  const etapa = r.modo?.opcionId === 'placa' ? 'etapas 9–10 · mejorar' : 'etapa 1 de 10';
  const sello = guardadaId ? { clase: 'ok', texto: 'Guardada' }
    : estado.completa ? { clase: 'action', texto: 'Lista para guardar' }
    : r.modo ? { clase: 'idle', texto: 'En curso' } : { clase: 'idle', texto: 'Sin empezar' };

  return (
    <>
      <div className="dx-head">
        <div className="dx-head__label"><span className="eyebrow">01 · Contexto</span><span className="mono dx-head__id">{anterior ? anterior.id : 'sin ficha guardada'}</span></div>
        <div className="dx-head__titulo">
          <h1>¿Qué quieres lograr con la placa?</h1>
          <p>Preguntas cortas con opciones. Cada respuesta llena un campo de la ficha de producto; «No sé» lo deja abierto y nada se inventa. El agente recibe la ficha junto a cada hallazgo.</p>
        </div>
      </div>

      <div className="dx-grid">
        <section className="dx-card cx-hilo" aria-labelledby="cx-titulo" onKeyDown={teclas}>
          <div className="dx-card__head">
            <div><span className="eyebrow">Entrevista · {etapa}</span><h2 id="cx-titulo">Entender</h2></div>
            {r.modo && <span className="dx-contador mono"><span aria-hidden="true">{respondidas}/{preguntas.length}</span><span className="sr-only">{respondidas} de {preguntas.length} respondidas</span></span>}
          </div>
          <div className="cx-progreso" aria-hidden="true"><i style={{ transform: `scaleX(${progreso})` }} /></div>

          <ol className="cx-mensajes" ref={hilo}>
            {anterior && !r.modo && (
              <li className="msg msg--sistema">
                <span className="msg__autor mono">SISTEMA · FICHA GUARDADA</span>
                <article className="doc">
                  <div className="doc__top"><span className="status-mark status-mark--ok"><i />guardada</span><span className="mono doc__regla">{anterior.modo === 'placa' ? 'placa existente' : 'idea'}</span><span className="mono doc__pos">{new Date(anterior.guardadoEn).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}</span></div>
                  <p className="doc__texto">{anterior.campos.filter((c) => c.origen === 'usuario').length} datos respondidos · {anterior.abiertas.length} preguntas abiertas para la etapa 2.</p>
                  <p className="doc__evidencia mono">{anterior.id}</p>
                  <div className="doc__acciones"><button type="button" className="dx-chip-btn dx-chip-btn--fuerte" onClick={() => setR(anterior.respuestas)}>Retomarla<IconoFlecha /></button></div>
                </article>
              </li>
            )}

            {preguntas.map((p, i) => {
              if (i > idxActual) return null;
              const k = String(i + 1).padStart(2, '0');
              if (i < idxActual) {
                return (
                  <li key={p.id} className="cx-par">
                    <div className="msg msg--sistema"><span className="msg__autor mono">{k} · PREGUNTA</span><p className="msg__texto">{p.texto}</p></div>
                    <div className="msg msg--persona">
                      <p className="msg__texto">{resumen(p, r[p.id])}</p>
                      <button type="button" className="cx-cambiar mono" onClick={() => volverA(i)} aria-label={`Cambiar la respuesta: ${p.texto}`}>Cambiar</button>
                    </div>
                  </li>
                );
              }
              return (
                <li key={p.id} className="cx-par" ref={actual}>
                  <div className="msg msg--sistema cx-pregunta">
                    <span className="msg__autor mono">{k} · PREGUNTA</span>
                    <h3 className="cx-pregunta__texto" id={`cx-q-${p.id}`}>{p.texto}</h3>
                    <p className="msg__detalle">{p.porque}</p>
                    {p.tipo === 'opciones' && (
                      <div className="cx-opciones" role="group" aria-labelledby={`cx-q-${p.id}`}>
                        {p.opciones.map((o, j) => (
                          <div key={o.id} style={{ ['--i' as string]: j }} className="cx-opcion-caja">
                            <button type="button" className={`cx-opcion${extra === o.id ? ' is-active' : ''}`} aria-disabled={o.bloqueada ? 'true' : undefined}
                              aria-expanded={o.pide ? extra === o.id : undefined} aria-describedby={o.bloqueada ? `cx-b-${p.id}-${o.id}` : undefined} onClick={() => elegir(p, o)}>
                              <kbd className="mono">{j + 1}</kbd>
                              <span className="cx-opcion__texto">{o.texto}{o.detalle && <small>{o.detalle}</small>}{o.bloqueada && <small className="cx-opcion__motivo" id={`cx-b-${p.id}-${o.id}`}>{o.bloqueada}</small>}</span>
                              {o.disponibilidad && <span className={`status-mark status-mark--${MARCA[o.disponibilidad].clase}`}><i />{MARCA[o.disponibilidad].texto}</span>}
                            </button>
                            {extra === o.id && <DatoExtra opcion={o} onListo={(x) => responder(p, { opcionId: o.id, ...x })} />}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}

            {estado.completa && (
              <li className="msg msg--sistema cx-fin">
                <span className="msg__autor mono">SISTEMA · FICHA LISTA</span>
                <p className="msg__texto">La ficha está completa. Revísala y guárdala.</p>
                <p className="msg__detalle">Lo que quedó en <span className="mono">null</span> se pregunta en la etapa 2 o se propone con su motivo.</p>
              </li>
            )}
          </ol>

          {nota && <p className="cx-nota" role="status">{nota}</p>}
          {error && <p className="cx-error" role="alert">{error}</p>}
          <p className="sr-only" role="status">{estado.completa ? 'Ficha completa: revísala y guárdala.' : ''}</p>

          {pregunta?.tipo === 'texto' ? (
            <form className="chat__composer cx-composer" onSubmit={(e) => { e.preventDefault(); enviarTexto(pregunta); }}>
              <label className="sr-only" htmlFor="cx-texto">{pregunta.texto}</label>
              <textarea id="cx-texto" rows={1} maxLength={280} value={texto} placeholder={pregunta.ejemplo} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclasTexto(pregunta)} />
              <button type="submit" className="chat__enviar" disabled={!texto.trim()} aria-label="Responder"><IconoEnviar /></button>
              <p className="chat__pie">Enter responde · <span className="mono">{texto.length}/280</span> · queda textual en la ficha</p>
            </form>
          ) : pregunta ? (
            <footer className="cx-pie">
              <span><kbd className="mono">1–4</kbd> elige</span>
              <span><kbd className="mono">⌫</kbd> vuelve</span>
              {pregunta.opciones.some((o) => o.id === 'no_se') && <span>«No sé» deja el campo abierto para la etapa 2.</span>}
            </footer>
          ) : null}
        </section>

        <aside className="dx-card cx-ficha" aria-labelledby="cx-ficha-titulo" data-spotlight>
          <div className="dx-card__head">
            <div><span className="eyebrow">A9 · pcbqa.ficha.v1</span><h2 id="cx-ficha-titulo">Ficha de producto</h2></div>
            <span className={`status-mark status-mark--${sello.clase}`}><i />{sello.texto}</span>
          </div>

          <div className="cx-escena">
            <span className="cx-escena__lbl mono">{forma?.etiqueta ?? 'envolvente · sin definir'}</span>
            <svg viewBox="0 0 240 150" role="img" aria-label={forma?.etiqueta ?? 'Envolvente sin definir'}>
              <rect x="30" y="25" width="180" height="100" className={forma?.placa ? 'cx-svg-actual' : 'cx-svg-fantasma'} />
              {forma?.placa && (
                <g className="cx-svg-piezas">
                  <rect x="48" y="42" width="22" height="14" /><rect x="96" y="40" width="34" height="34" /><rect x="150" y="50" width="14" height="8" />
                  <rect x="64" y="96" width="12" height="18" /><rect x="120" y="98" width="30" height="16" />
                  <rect x="190" y="62" width="20" height="26" className={forma.ancladoDerecha ? 'cx-svg-fija' : 'cx-svg-pad'} />
                </g>
              )}
              {forma && <rect className="cx-svg-objetivo" x={forma.ancladoDerecha ? 210 - forma.w : 30} y={25} width={forma.w} height={forma.h} rx={forma.redondo ? forma.h / 2 : 0} />}
            </svg>
          </div>

          <pre className="cx-yaml">{yaml ? <Yaml texto={yaml} /> : <span className="cx-yaml__nota"># Elige cómo empiezas para ver la ficha.</span>}</pre>
          {yaml && <p className="cx-leyenda">Cada valor es lo que respondiste. <span className="mono">null</span> = no sabes: queda abierto para la etapa 2.</p>}

          {lista.length > 0 && <ul className="cx-avisos" aria-label="Lo que no se va a poder comprobar">{lista.map((t) => <li key={t}>{t}</li>)}</ul>}

          <div className="cx-acciones">
            <button type="button" ref={guardarBtn} className="dx-btn dx-btn--primary dx-btn--sm" disabled={!estado.completa || guardando} aria-busy={guardando} onClick={guardar}>
              <span className="dx-btn__label">{guardando ? 'Guardando…' : 'Guardar ficha'}</span>
            </button>
            {confirmarReinicio ? (
              <span className="cx-confirmar" role="group" aria-label="¿Borrar todas las respuestas?">
                <button type="button" className="dx-btn dx-btn--ghost cx-confirmar__si" onClick={() => { setR({}); setRespaldo(null); setGuardadaId(null); setError(null); setNota(null); setExtra(null); setTexto(''); setConfirmarReinicio(false); }}>
                  <span className="dx-btn__label">Borrar las respuestas</span>
                </button>
                <button type="button" className="dx-btn dx-btn--ghost" autoFocus onClick={() => setConfirmarReinicio(false)}><span className="dx-btn__label">Cancelar</span></button>
              </span>
            ) : (
              <button type="button" className="dx-btn dx-btn--ghost" disabled={!r.modo} onClick={() => setConfirmarReinicio(true)}>
                <span className="dx-btn__label">Empezar de nuevo</span>
              </button>
            )}
          </div>
          {guardadaId && (
            <p className="cx-guardada" role="status">
              Guardada como <span className="mono">{guardadaId}</span>. {r.modo?.opcionId === 'placa'
                ? 'Viaja con el paquete del agente en cada hallazgo (vista Propuesta).'
                : 'Queda lista para la etapa 2 (requisitos).'}
            </p>
          )}
        </aside>
      </div>
    </>
  );
}
