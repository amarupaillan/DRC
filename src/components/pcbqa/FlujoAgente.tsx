'use client';

import { useEffect, useState } from 'react';
import { pendienteEnPropuesta } from './borradores';
import type { PcbQaFinding, PcbQaRun } from '@/contracts/pcbqa';
import { armarPaquete, TIPOS_PLACA, type DatosPersona, type ResultadoPaquete, type TipoPlaca } from '@/huecos/contexto/paquete';
import { paraAgente, type FichaGuardada } from '@/huecos/contexto/entrevista';
import { EstadoDecision, EstadoValidacion } from './etiquetas';

interface ModeloDisponible { id: string; nombre: string; disponible: boolean }
interface CapacidadesAgente {
  habilidades: { id: string; nombre: string; estado: 'conectado' | 'ejemplo' | 'sin_conectar'; detalle: string }[];
  conexiones: { id: string; nombre: string; estado: 'detectada' | 'sin_conectar'; version: string | null; detalle: string }[];
}
interface ResultadoAgente {
  modelo: string;
  estado: 'aceptada' | 'rechazada';
  motivos: string[];
  respuesta: unknown;
}
interface DecisionGuardada { id: string; decision: 'aprobada' | 'rechazada'; guardadoEn: string }

const PERSONA_VACIA: DatosPersona = { tipoPlaca: 'sin_especificar', fabricante: '', notas: '' };

async function postJson(ruta: string, cuerpo: unknown): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const res = await fetch(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * El camino de un hallazgo a una propuesta revisada por la persona. Se monta con `key` por hallazgo:
 * cambiar de hallazgo descarta paquete, respuesta y decisión.
 */
export function FlujoAgente({ run, finding, onGuardada, onBorrador }: { run: PcbQaRun; finding: PcbQaFinding; onGuardada: () => void; onBorrador?: (pendiente: string | null) => void }) {
  const [persona, setPersona] = useState<DatosPersona>(PERSONA_VACIA);
  const [ficha, setFicha] = useState<FichaGuardada | null | undefined>(undefined);
  const [paquete, setPaquete] = useState<ResultadoPaquete | null>(null);
  const [modelos, setModelos] = useState<ModeloDisponible[] | null>(null);
  const [capacidades, setCapacidades] = useState<CapacidadesAgente | null>(null);
  const [modelo, setModelo] = useState('falso');
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoAgente | null>(null);
  const [errorAgente, setErrorAgente] = useState<string | null>(null);
  const [decision, setDecision] = useState<'aprobada' | 'rechazada' | null>(null);
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [guardada, setGuardada] = useState<DecisionGuardada | null>(null);
  const [errorDecision, setErrorDecision] = useState<string | null>(null);

  // Avisa al panel si hay trabajo sin guardar, para que pregunte antes de cambiar de revisión (#31).
  const pendiente = pendienteEnPropuesta({ ruleCode: finding.ruleCode, persona, vacia: PERSONA_VACIA, hayRespuesta: resultado !== null, decision, motivo, guardada: guardada !== null });
  useEffect(() => { onBorrador?.(pendiente); }, [pendiente, onBorrador]);
  useEffect(() => () => onBorrador?.(null), [onBorrador]);

  useEffect(() => {
    let vivo = true;
    fetch('/api/agente')
      .then((r) => {
        if (!r.ok) throw new Error(`GET /api/agente respondió ${r.status}.`);
        return r.json();
      })
      .then((d: { modelos: ModeloDisponible[]; capacidades?: CapacidadesAgente }) => {
        if (vivo) { setModelos(d.modelos); setCapacidades(d.capacidades ?? null); if (d.modelos.some((m) => m.id === 'servicio' && m.disponible)) setModelo('servicio'); }
      })
      .catch(() => { if (vivo) setModelos([{ id: 'falso', nombre: 'Modelo falso (local, determinista)', disponible: true }]); });
    fetch('/api/contexto/ficha', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { ficha: null }))
      .then((d: { ficha: FichaGuardada | null }) => { if (vivo) setFicha(d.ficha); })
      .catch(() => { if (vivo) setFicha(null); });
    return () => { vivo = false; };
  }, []);

  // Lo que se envía es exactamente lo que la persona vio: tocar el formulario descarta el paquete armado.
  const editar = (p: Partial<DatosPersona>) => {
    setPersona((v) => ({ ...v, ...p }));
    setPaquete(null);
    setResultado(null);
    setErrorAgente(null);
    setGuardada(null);
  };

  const enviar = async () => {
    if (!paquete?.ok) return;
    setEnviando(true);
    setResultado(null);
    setErrorAgente(null);
    setDecision(null);
    setMotivo('');
    setGuardada(null);
    setErrorDecision(null);
    try {
      const r = await postJson('/api/agente', { paquete: paquete.paquete, modelo });
      if (r.status === 200 && r.data) setResultado(r.data as unknown as ResultadoAgente);
      else setErrorAgente(String(r.data?.error ?? `/api/agente respondió ${r.status}.`));
    } catch (e) {
      setErrorAgente(`/api/agente no respondió (${e instanceof Error ? e.message : String(e)}).`);
    } finally {
      setEnviando(false);
    }
  };

  const guardar = async () => {
    if (!paquete?.ok || !resultado || resultado.estado !== 'aceptada' || !decision) return;
    if (!motivo.trim()) {
      setErrorDecision('Escribe por qué. La decisión sin motivo no sirve como ejemplo.');
      return;
    }
    setGuardando(true);
    setErrorDecision(null);
    try {
      const r = await postJson('/api/agente/decisiones', { paquete: paquete.paquete, respuesta: resultado.respuesta, decision, motivo });
      if (r.status === 201 && r.data) {
        setGuardada(r.data as unknown as DecisionGuardada);
        onGuardada();
      } else {
        setErrorDecision(String(r.data?.error ?? `/api/agente/decisiones respondió ${r.status}.`));
      }
    } catch (e) {
      setErrorDecision(`/api/agente/decisiones no respondió (${e instanceof Error ? e.message : String(e)}).`);
    } finally {
      setGuardando(false);
    }
  };

  const resp = resultado?.estado === 'aceptada' ? (resultado.respuesta as {
    cita: { ruleCode: string; message: string; jsonPointer: string }; explicacion: string; propuesta: { texto: string };
  }) : null;

  return (
    <section className="area" aria-labelledby="t-flujo">
      <div className="area__head">
        <h2 className="area__title" id="t-flujo">De hallazgo a propuesta revisada</h2>
        <span className="area__note">El agente solo recibe el paquete del paso 1. El motor decide el resultado.</span>
      </div>
      <div className="pq-steps">
        {/* 1 · Contexto (hueco 5) */}
        <div className="pq-step">
          <div className="pq-step__head"><span className="pq-step__n">1</span><h3 className="pq-step__t">Contexto</h3></div>
          <div className="pq-form">
            <div className="pq-field">
              <span>Ficha de producto</span>
              {ficha === undefined ? <small aria-busy="true">Buscando la ficha…</small>
                : ficha ? <small><span className="mono">{ficha.id.slice(0, 15)}</span> · {ficha.modo === 'placa' ? 'placa existente' : 'idea'} · {ficha.campos.filter((c) => c.origen === 'usuario').length} datos · {ficha.abiertas.length} abiertos · viaja con el paquete. <a href="#contexto">Editar</a></small>
                : <small>Sin ficha: el agente no sabe qué quieres lograr. <a href="#contexto">Hacer la entrevista</a> (1 minuto).</small>}
            </div>
            <label className="pq-field">
              <span>Tipo de placa</span>
              <select className="pq-input" disabled={enviando || guardando} value={persona.tipoPlaca} onChange={(e) => editar({ tipoPlaca: e.target.value as TipoPlaca })}>
                {Object.entries(TIPOS_PLACA).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
              </select>
            </label>
            <label className="pq-field">
              <span>Fabricante y clase</span>
              <input className="pq-input" disabled={enviando || guardando} value={persona.fabricante} maxLength={200} onChange={(e) => editar({ fabricante: e.target.value })} placeholder="Ej.: 4 capas, 1.6 mm, clase estándar" />
            </label>
            <label className="pq-field">
              <span>Notas sobre la placa</span>
              <textarea className="pq-input" disabled={enviando || guardando} rows={3} value={persona.notas} maxLength={2000} onChange={(e) => editar({ notas: e.target.value })} placeholder="Qué no se puede mover, qué es intencional" />
              <small>Sin claves ni contraseñas: si aparece una, el paquete no se arma.</small>
            </label>
            <div className="pq-actions">
              <button type="button" className="pq-btn" disabled={enviando || guardando} onClick={() => setPaquete(armarPaquete(run, finding, persona, ficha ? paraAgente(ficha) : null))}>
                {paquete ? 'Volver a armar' : 'Armar paquete'}
              </button>
              {paquete?.ok && <span className="mono dim">{paquete.bytes} B</span>}
            </div>
            {paquete && !paquete.ok && <div className="pq-alert pq-alert--bad" role="alert"><p>{paquete.motivo}</p></div>}
            {paquete?.ok && (
              <>
                <p className="pq-hint">Esto es todo lo que recibirá el agente. No lleva la placa, ni nombres de archivo, ni los demás hallazgos.</p>
                <pre className="pq-pre" aria-label="Paquete que se enviará al agente">{JSON.stringify(paquete.paquete, null, 2)}</pre>
              </>
            )}
          </div>
        </div>

        {/* 2 · Agente (hueco 6) */}
        <div className="pq-step" aria-disabled={!paquete?.ok}>
          <div className="pq-step__head"><span className="pq-step__n">2</span><h3 className="pq-step__t">Agente</h3></div>
          <div className="pq-form">
            {!paquete?.ok ? (
              <p className="pq-hint">Arma y revisa el paquete primero.</p>
            ) : (
              <>
                <label className="pq-field">
                  <span>Modelo</span>
                  <select className="pq-input" disabled={enviando || guardando} value={modelo} onChange={(e) => { setModelo(e.target.value); setResultado(null); setGuardada(null); setErrorAgente(null); }}>
                    {(modelos ?? [{ id: 'falso', nombre: 'Modelo falso (local, determinista)', disponible: true }]).map((m) => (
                      <option key={m.id} value={m.id} disabled={!m.disponible}>{m.nombre}{m.disponible ? '' : ' · sin configurar'}</option>
                    ))}
                  </select>
                </label>
                {capacidades && <details className="agent-capabilities">
                  <summary>Skills y conexiones locales</summary>
                  <div className="agent-capabilities__group"><span className="pq-sub">Skills</span>
                    {capacidades.habilidades.map((h) => <div className="agent-capabilities__row" key={h.id}>
                      <span>{h.nombre}</span><span className={`status-mark status-mark--${h.estado === 'conectado' ? 'ok' : h.estado === 'ejemplo' ? 'warn' : 'idle'}`}><i />{h.estado.replace('_', ' ')}</span><small>{h.detalle}</small>
                    </div>)}
                  </div>
                  <div className="agent-capabilities__group"><span className="pq-sub">Conexiones</span>
                    {capacidades.conexiones.map((c) => <div className="agent-capabilities__row" key={c.id}>
                      <span>{c.nombre}{c.version && <span className="mono dim"> · {c.version}</span>}</span><span className={`status-mark status-mark--${c.estado === 'detectada' ? 'warn' : 'idle'}`}><i />{c.estado.replace('_', ' ')}</span><small>{c.detalle}</small>
                    </div>)}
                  </div>
                </details>}
                <div className="pq-actions">
                  <button type="button" className="pq-btn pq-btn--primary" onClick={enviar} disabled={enviando} aria-busy={enviando}>
                    {enviando ? 'Esperando al agente…' : 'Enviar el paquete'}
                  </button>
                </div>
              </>
            )}
            {errorAgente && <div className="pq-alert pq-alert--bad" role="alert"><p>{errorAgente}</p></div>}
            {resultado && (
              <div className="pq-field" aria-live="polite">
                <div className="pq-actions">
                  <EstadoValidacion estado={resultado.estado} />
                  <span className="mono dim">{resultado.modelo}</span>
                </div>
                {resultado.estado === 'rechazada' ? (
                  <>
                    <p className="pq-hint">La respuesta no se muestra como propuesta. Motivos:</p>
                    <ul className="pq-errors">{resultado.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
                    <details>
                      <summary className="pq-hint">Ver la respuesta rechazada tal como llegó</summary>
                      <pre className="pq-pre">{JSON.stringify(resultado.respuesta, null, 2)}</pre>
                    </details>
                  </>
                ) : resp && (
                  <>
                    <p className="pq-hint">
                      Cita <span className="mono">{resp.cita.ruleCode}</span> · <span className="mono">{resp.cita.jsonPointer}</span>
                    </p>
                    <blockquote className="pq-quote">{resp.cita.message}</blockquote>
                    <span className="pq-sub pq-sub--flush">Explicación</span>
                    <p className="pq-p">{resp.explicacion}</p>
                    <span className="pq-sub pq-sub--flush">Propuesta · requiere aprobación humana</span>
                    <p className="pq-p">{resp.propuesta.texto}</p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 3 · Decisión (hueco 7) */}
        <div className="pq-step" aria-disabled={resultado?.estado !== 'aceptada'}>
          <div className="pq-step__head"><span className="pq-step__n">3</span><h3 className="pq-step__t">Decisión</h3></div>
          <div className="pq-form">
            {resultado?.estado !== 'aceptada' ? (
              <p className="pq-hint">
                {resultado ? 'Una respuesta rechazada por la validación no llega a la persona: no hay nada que decidir.' : 'Aparece cuando hay una propuesta que pasa la validación.'}
              </p>
            ) : guardada ? (
              <div className="pq-field" role="status">
                <div className="pq-actions"><EstadoDecision decision={guardada.decision} /><span className="mono dim">{guardada.id}</span></div>
                <p className="pq-hint">Guardada en <span className="mono">stateDir/pcbqa/aprendizaje/{guardada.id}.json</span> con el paquete y la respuesta.</p>
              </div>
            ) : (
              <>
                <fieldset className="pq-field pq-fieldset">
                  <span>¿Qué haces con la propuesta?</span>
                  <div className="pq-radios">
                    <label><input type="radio" name="decision" disabled={guardando} checked={decision === 'aprobada'} onChange={() => setDecision('aprobada')} /> Aprobar</label>
                    <label><input type="radio" name="decision" disabled={guardando} checked={decision === 'rechazada'} onChange={() => setDecision('rechazada')} /> Rechazar</label>
                  </div>
                </fieldset>
                <label className="pq-field">
                  <span>Por qué</span>
                  <textarea className="pq-input" disabled={guardando} rows={3} value={motivo} maxLength={2000} onChange={(e) => setMotivo(e.target.value)} aria-invalid={!!errorDecision && !motivo.trim()} />
                </label>
                <p className="pq-hint">Aprobar registra tu decisión; no cambia la placa. Para probar un cambio en una copia, usa Editar.</p>
                {errorDecision && <div className="pq-alert pq-alert--bad" role="alert"><p>{errorDecision}</p></div>}
                <div className="pq-actions">
                  <button type="button" className="pq-btn pq-btn--primary" onClick={guardar} disabled={!decision || guardando} aria-busy={guardando}>
                    {guardando ? 'Guardando…' : 'Guardar decisión'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
