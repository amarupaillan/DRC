'use client';

import { useEffect, useRef, useState } from 'react';

type Conexion = { disponible: boolean; proveedor: string; modelo: string; esfuerzo: string; detalle: string; comprobacion: 'modelo_anunciado' | 'configuracion_detectada' | 'respuesta_verificada' | 'no_disponible' };

export function ConexionAgentesPCB() {
  const [conexion, setConexion] = useState<Conexion | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const pendiente = useRef(false);
  useEffect(() => {
    const control = new AbortController();
    fetch('/api/agente/asistente-pcb/conexion', { cache: 'no-store', signal: control.signal }).then(async r => { const d = await r.json(); if (!r.ok) throw Error(d.error ?? `Estado del agente: HTTP ${r.status}.`); return d; }).then(setConexion).catch(e => { if (!control.signal.aborted) setError(e.message); });
    return () => control.abort();
  }, []);
  async function probar() {
    if (pendiente.current) return;
    pendiente.current = true; setOcupado(true); setError('');
    try {
      const r = await fetch('/api/agente/asistente-pcb/conexion', { method: 'POST', signal: AbortSignal.timeout(90000) });
      const d = await r.json(); if (!r.ok) throw Error(d.error ?? `Prueba del agente: HTTP ${r.status}.`); setConexion(d);
    } catch (e) { setError(e instanceof Error ? e.message : 'El agente no respondió.'); }
    finally { pendiente.current = false; setOcupado(false); }
  }
  const verificada = conexion?.comprobacion === 'respuesta_verificada';
  return <section className="agent-connection" aria-label="Conexión del modelo" aria-busy={ocupado}>
    <div><span className={`status-mark status-mark--${error || conexion?.comprobacion === 'no_disponible' ? 'bad' : verificada ? 'ok' : 'warn'}`}><i />{ocupado ? 'Probando una respuesta real…' : error ? 'No se pudo comprobar la conexión' : verificada ? 'Respuesta real verificada' : conexion?.disponible ? 'Modelo anunciado · respuesta por comprobar' : conexion ? 'Agente no disponible' : 'Consultando el estado del agente…'}</span>
      {conexion && <><p className="mono">{conexion.proveedor} · {conexion.modelo} · {conexion.esfuerzo}</p><p>{conexion.detalle}</p></>}{error && <p className="ar-pcb__error" role="alert">{error}</p>}
      <p className="pq-hint">La prueba llama al modelo sin enviar el CAD. Los ensayos de motores y las operaciones del catálogo pueden ejecutarse sin una conversación con IA.</p></div>
    <button type="button" className="dx-btn dx-btn--glass dx-btn--sm" disabled={ocupado} onClick={() => void probar()}>{ocupado ? 'Esperando respuesta…' : error || conexion?.comprobacion === 'no_disponible' ? 'Reintentar conexión' : 'Probar respuesta del agente'}</button>
  </section>;
}
