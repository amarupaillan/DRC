'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  fichaYaml, opcionDe, podar, recorrer, revisarRespuesta, secuencia,
  type Disponibilidad, type FichaGuardada, type Opcion, type Pregunta, type Respuesta, type Respuestas,
} from '@/huecos/contexto/entrevista';
import './panel.css';
import './entrevista.css';

const MARCA: Record<Disponibilidad, { clase: string; texto: string }> = {
  hoy: { clase: 'ok', texto: 'hoy' },
  parcial: { clase: 'warn', texto: 'parcial' },
  aun_no: { clase: 'idle', texto: 'aún no' },
};

/** Texto corto de la respuesta, para la fila ya contestada. */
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

function DatoExtra({ opcion, onListo }: { opcion: Opcion; onListo: (r: Partial<Respuesta>) => void }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [refs, setRefs] = useState('');
  if (opcion.pide === 'medidas') {
    const ok = Number(a) > 0 && Number(b) > 0;
    return (
      <form className="ent-extra" onSubmit={(e) => { e.preventDefault(); if (ok) onListo({ medidas: { largo_mm: Number(a), ancho_mm: Number(b) } }); }}>
        <label><span className="sr-only">Largo en mm</span><input className="pq-input mono" autoFocus inputMode="decimal" placeholder="largo" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <span className="mono" aria-hidden="true">×</span>
        <label><span className="sr-only">Ancho en mm</span><input className="pq-input mono" inputMode="decimal" placeholder="ancho" value={b} onChange={(e) => setB(e.target.value)} /></label>
        <span className="mono dim">mm</span>
        <button className="pq-btn pq-btn--primary" type="submit" disabled={!ok}>Usar</button>
      </form>
    );
  }
  const lista = refs.split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
  return (
    <form className="ent-extra" onSubmit={(e) => { e.preventDefault(); if (lista.length) onListo({ referencias: lista }); }}>
      <label className="ent-extra__wide"><span className="sr-only">Referencias fijas</span><input className="pq-input mono" autoFocus placeholder="J1, U3, SW2" value={refs} onChange={(e) => setRefs(e.target.value)} /></label>
      <button className="pq-btn pq-btn--primary" type="submit" disabled={!lista.length}>Usar</button>
    </form>
  );
}

export function Entrevista() {
  const [r, setR] = useState<Respuestas>({});
  const [extra, setExtra] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [anterior, setAnterior] = useState<FichaGuardada | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [guardada, setGuardada] = useState<FichaGuardada | null>(null);
  const [cambio, setCambio] = useState<string | null>(null);
  const actual = useRef<HTMLLIElement>(null);

  useEffect(() => {
    let vivo = true;
    fetch('/api/contexto/ficha', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((d: { ficha: FichaGuardada | null } | null) => { if (vivo && d?.ficha) setAnterior(d.ficha); })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  const estado = recorrer(r);
  const preguntas = secuencia(r);
  const idxActual = estado.completa ? preguntas.length : preguntas.findIndex((p) => p.id === estado.siguiente.id);

  const responder = (p: Pregunta, resp: Respuesta) => {
    const motivo = revisarRespuesta(p, resp);
    if (motivo) { setError(motivo); return; }
    // Cambiar una respuesta descarta las que venían después: pueden haber dejado de aplicar.
    const i = preguntas.findIndex((x) => x.id === p.id);
    const previas = Object.fromEntries(preguntas.slice(0, i).filter((x) => r[x.id]).map((x) => [x.id, r[x.id]]));
    setR(podar({ ...previas, [p.id]: resp }));
    setExtra(null); setTexto(''); setError(null); setGuardada(null); setCambio(p.id);
  };

  const volverA = (i: number) => {
    const conservar = Object.fromEntries(preguntas.slice(0, i).filter((x) => r[x.id]).map((x) => [x.id, r[x.id]]));
    setR(conservar); setExtra(null); setError(null); setGuardada(null);
    const p = preguntas[i];
    setTexto(p.tipo === 'texto' ? (r[p.id]?.texto ?? '') : '');
  };

  const elegir = (p: Pregunta, o: Opcion) => {
    if (o.bloqueada) { setError(o.bloqueada); return; }
    if (o.pide) { setExtra(o.id); setError(null); return; }
    responder(p, { opcionId: o.id });
  };

  // Teclado: 1–4 elige en la pregunta actual; Retroceso vuelve a la anterior.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (!estado.completa && /^[1-4]$/.test(e.key) && estado.siguiente.tipo === 'opciones') {
        const o = estado.siguiente.opciones[Number(e.key) - 1];
        if (o) { e.preventDefault(); elegir(estado.siguiente, o); }
      }
      if (e.key === 'Backspace' && idxActual > 0) { e.preventDefault(); volverA(idxActual - 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    actual.current?.querySelector<HTMLElement>('button:not([aria-disabled="true"]), input')?.focus({ preventScroll: true });
  }, [idxActual, extra]);

  const guardar = async () => {
    setGuardando(true); setError(null);
    try {
      const res = await fetch('/api/contexto/ficha', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ respuestas: r }) });
      const d = await res.json().catch(() => null) as { ficha?: FichaGuardada; error?: string } | null;
      if (res.status === 201 && d?.ficha) { setGuardada(d.ficha); setAnterior(d.ficha); }
      else setError(d?.error ?? `El servidor respondió ${res.status}.`);
    } catch (e) {
      setError(`No se pudo guardar (${e instanceof Error ? e.message : String(e)}).`);
    } finally {
      setGuardando(false);
    }
  };

  const yaml = r.modo ? fichaYaml(estado.campos, estado.completa ? estado.abiertas : []) : '';
  const forma = contorno(r);
  const lista = avisos(r);
  const progreso = r.modo ? Math.round((Math.max(idxActual, 0) / preguntas.length) * 100) : 0;

  return (
    <main className="pq-page ent">
      <div className="ent-grid">
        <section className="ent-col" aria-labelledby="ent-t">
          <header className="ent-head">
            <span className="ent-head__n mono">01</span>
            <h1 id="ent-t">Entender</h1>
            <span className="ent-head__meta mono">{r.modo?.opcionId === 'placa' ? 'etapas 9–10 · mejorar' : 'etapa 1 de 10'}</span>
          </header>
          <div className="ent-progress" aria-hidden="true"><i style={{ width: `${progreso}%` }} /></div>

          {anterior && !r.modo && (
            <div className="ent-resume">
              <span>Hay una ficha guardada · <span className="mono">{anterior.id.slice(0, 15)}</span> · {anterior.modo === 'idea' ? 'idea' : 'placa existente'}</span>
              <button type="button" className="pq-btn" onClick={() => setR(anterior.respuestas)}>Retomarla</button>
            </div>
          )}

          <ol className="ent-thread" aria-live="polite">
            {preguntas.map((p, i) => {
              if (i > idxActual) return null;
              const k = String(i + 1).padStart(2, '0');
              if (i < idxActual) {
                return (
                  <li key={p.id} className="ent-q ent-q--done">
                    <span className="ent-q__k mono">{k}</span>
                    <p className="ent-q__p">{p.texto} <b>{resumen(p, r[p.id])}</b>
                      <button type="button" className="ent-edit" onClick={() => volverA(i)} aria-label={`Cambiar: ${p.texto}`}>cambiar</button></p>
                  </li>
                );
              }
              return (
                <li key={p.id} className="ent-q ent-q--now" ref={actual}>
                  <span className="ent-q__k mono">{k}</span>
                  <div>
                    <h2 className="ent-q__p" id={`q-${p.id}`}>{p.texto}</h2>
                    <p className="ent-q__why">{p.porque}</p>
                    {p.tipo === 'texto' ? (
                      <form className="ent-extra" onSubmit={(e) => { e.preventDefault(); responder(p, { texto }); }}>
                        <label className="ent-extra__wide"><span className="sr-only">{p.texto}</span>
                          <input className="pq-input" maxLength={280} placeholder={p.ejemplo} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
                        <button className="pq-btn pq-btn--primary" type="submit" disabled={!texto.trim()}>Seguir</button>
                      </form>
                    ) : (
                      <div className="ent-opts" role="group" aria-labelledby={`q-${p.id}`}>
                        {p.opciones.map((o, j) => (
                          <div key={o.id}>
                            <button type="button" className={`ent-opt${extra === o.id ? ' is-active' : ''}`} aria-disabled={o.bloqueada ? 'true' : undefined}
                              title={o.bloqueada} onClick={() => elegir(p, o)}>
                              <kbd className="mono">{j + 1}</kbd>
                              <span>{o.texto}{o.detalle && <small>{o.detalle}</small>}</span>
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
              <li className="ent-q ent-q--now">
                <span className="ent-q__k mono">OK</span>
                <div>
                  <h2 className="ent-q__p">Ficha lista para revisar.</h2>
                  <p className="ent-q__why">Lo que quedó en <span className="mono">null</span> se pregunta en la etapa 2 o se propone con su motivo. Nada se inventa.</p>
                </div>
              </li>
            )}
          </ol>
          {error && <div className="pq-alert pq-alert--bad ent-error" role="alert"><p>{error}</p></div>}
          <footer className="ent-foot"><span><kbd className="mono">1–4</kbd> elegir</span><span><kbd className="mono">⌫</kbd> volver</span><span>«No sé» siempre vale: queda como pregunta abierta.</span></footer>
        </section>

        <aside className="ent-col" aria-labelledby="ent-ficha">
          <header className="ent-head">
            <span className="ent-head__n mono">01·b</span>
            <h2 id="ent-ficha">Ficha de producto</h2>
            <span className="ent-head__meta mono">A9 · pcbqa.ficha.v1</span>
          </header>
          <div className="ent-side">
            <div className="ent-stage">
              <span className="ent-stage__lbl mono">{forma?.etiqueta ?? 'envolvente · sin definir'}</span>
              <svg viewBox="0 0 240 150" role="img" aria-label={forma?.etiqueta ?? 'Envolvente sin definir'}>
                <rect x="30" y="25" width="180" height="100" className={forma?.placa ? 'ent-svg-old' : 'ent-svg-ghost'} />
                {forma?.placa && (
                  <g className="ent-svg-parts">
                    <rect x="48" y="42" width="22" height="14" /><rect x="96" y="40" width="34" height="34" /><rect x="150" y="50" width="14" height="8" />
                    <rect x="64" y="96" width="12" height="18" /><rect x="120" y="98" width="30" height="16" />
                    <rect x="190" y="62" width="20" height="26" className={forma.ancladoDerecha ? 'ent-svg-fixed' : 'ent-svg-pad'} />
                  </g>
                )}
                {forma && (
                  <rect className="ent-svg-target" x={forma.ancladoDerecha ? 210 - forma.w : 30} y={25} width={forma.w} height={forma.h} rx={forma.redondo ? forma.h / 2 : 0} />
                )}
              </svg>
            </div>
            <pre className="ent-yaml" aria-label="Ficha en YAML">{yaml || '# Elige cómo empiezas para ver la ficha.'}</pre>
            {lista.length > 0 && <ul className="ent-limits">{lista.map((t) => <li key={t}>{t}</li>)}</ul>}
            <div className="pq-actions">
              <button type="button" className="pq-btn pq-btn--primary" disabled={!estado.completa || guardando} onClick={guardar}>
                {guardando ? 'Guardando…' : 'Guardar ficha'}
              </button>
              <button type="button" className="pq-btn" onClick={() => { setR({}); setGuardada(null); setError(null); setCambio(null); }}>Empezar de nuevo</button>
            </div>
            {guardada && (
              <div className="pq-alert pq-alert--info" role="status">
                <p>Ficha guardada · <span className="mono">{guardada.id}</span>. {guardada.modo === 'placa'
                  ? <>El agente la recibe junto a cada hallazgo. <Link href="/pcbqa">Ir al panel</Link>.</>
                  : <>Queda lista para la etapa 2 (requisitos). <Link href="/pcbqa">Ir al panel</Link>.</>}</p>
              </div>
            )}
            {cambio && <span className="sr-only" aria-live="polite">Ficha actualizada.</span>}
          </div>
        </aside>
      </div>
    </main>
  );
}
