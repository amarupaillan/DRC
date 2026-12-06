'use client';

import { useRef, useState, type FormEvent } from 'react';
import { PcbQaRun } from '@/contracts/pcbqa';

type Propuesta = { propuestaHash: string; previewHash: string; descripcion: string; puntos: { x: number; y: number }[] };

/** Extensión del editor existente: contorno libre, propuesta y confirmación antes de crear la hija. */
export function ContornoPersonalizado({ run, onCreada }: { run: PcbQaRun; onCreada: (run: PcbQaRun, baseRunId: string) => void }) {
  const [vertices, setVertices] = useState('');
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  const [pendiente, setPendiente] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const bloqueo = useRef(false);
  async function solicitar(body: unknown) {
    const res = await fetch('/api/agente/editar-existente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'No se pudo editar el contorno.');
    return data;
  }
  async function cargarContorno() {
    if (bloqueo.current) return;
    bloqueo.current = true; setPendiente(true); setError(null);
    try {
      const res = await fetch(`/api/pcbqa/board?runId=${encodeURIComponent(run.runId)}`);
      const data = await res.json();
      const edges = data.board?.edges as [{ x: number; y: number }, { x: number; y: number }][] | undefined;
      if (!res.ok || !edges?.length) throw new Error('Esta placa no tiene un contorno legible. Escribe sus vértices desde las medidas del proyecto.');
      // La caja es un punto de partida explícito; no sustituye calados ni el contorno original.
      const ps = edges.flat(), xs = ps.map(p => p.x), ys = ps.map(p => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      setVertices(`${x0}, ${y0}\n${x1}, ${y0}\n${x1}, ${y1}\n${x0}, ${y1}`); setPropuesta(null);
      setMensaje('Se cargó el rectángulo envolvente medido. Modifica sus vértices para proponer otra forma.');
    } catch (e) { setError((e as Error).message); }
    finally { bloqueo.current = false; setPendiente(false); }
  }
  async function previsualizar(e: FormEvent) {
    e.preventDefault();
    if (bloqueo.current) return;
    bloqueo.current = true; setPendiente(true); setError(null); setMensaje(null); setPropuesta(null);
    try {
      const puntos = vertices.trim().split(/\n/).map(l => {
        const partes = l.trim().split(/\s*,\s*|\s+/).filter(Boolean);
        if (partes.length !== 2 || partes.some(p => !Number.isFinite(Number(p)))) throw new Error('Escribe dos coordenadas por línea: X, Y. Usa punto decimal.');
        return { x: Number(partes[0]), y: Number(partes[1]) };
      });
      const data = await solicitar({ modo: 'previsualizar', baseRunId: run.runId, boardHash: run.boardHash, cambio: { tipo: 'contorno_poligono', puntos } });
      setPropuesta({ ...data, puntos });
    } catch (e) { setError((e as Error).message); }
    finally { bloqueo.current = false; setPendiente(false); }
  }
  async function confirmar() {
    if (bloqueo.current || !propuesta) return;
    bloqueo.current = true; setPendiente(true); setError(null);
    try {
      const data = await solicitar({ modo: 'aplicar', baseRunId: run.runId, boardHash: run.boardHash, cambio: { tipo: 'contorno_poligono', puntos: propuesta.puntos }, propuestaHash: propuesta.propuestaHash, aprobado: true });
      onCreada(PcbQaRun.parse(data.run), run.runId);
    } catch (e) { setError((e as Error).message); }
    finally { bloqueo.current = false; setPendiente(false); }
  }
  return <section className="dx-editar" aria-label="Contorno personalizado">
    <form className="dx-editar__form" onSubmit={previsualizar}>
      <div className="dx-editar__cambio"><span className="eyebrow">Forma de la placa</span><b>Proponer un contorno propio</b>
        <p>Define un rectángulo, chaflanes o muescas con vértices en orden. La copia conserva componentes y pistas; KiCad comprueba el cambio.</p></div>
      <button type="button" className="pq-btn" disabled={pendiente} onClick={() => void cargarContorno()}>Tomar rectángulo de la placa</button>
      <label className="pq-field"><span>Vértices X, Y (mm), uno por línea</span><textarea className="pq-input mono" rows={6} required maxLength={12000} value={vertices} disabled={pendiente} onChange={e => { setVertices(e.target.value); setPropuesta(null); setMensaje(null); }} aria-describedby="ayuda-contorno" /></label>
      <p className="pq-hint" id="ayuda-contorno">Usa punto decimal. El último vértice se une al primero. Los calados existentes requieren una edición específica. Encaje físico y funcionamiento pendientes.</p>
      <button className="pq-btn" type="submit" disabled={pendiente}>Preparar vista previa</button>
    </form>
    {mensaje && <p className="pq-hint" role="status">{mensaje}</p>}
    {error && <p className="pq-alert pq-alert--bad" role="alert">{error}</p>}
    {propuesta && <section className="dx-editar__resultado" aria-live="polite">
      <p>{propuesta.descripcion}</p>
      <svg viewBox="0 0 320 180" role="img" aria-label="Forma propuesta del contorno" style={{ width: '100%', maxHeight: 180 }}>
        {(() => {
          const ps = propuesta.puntos, xs = ps.map(p => p.x), ys = ps.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
          const escala = Math.min(280 / (Math.max(...xs) - x), 140 / (Math.max(...ys) - y));
          return <polygon points={ps.map(p => `${20 + (p.x - x) * escala},${20 + (p.y - y) * escala}`).join(' ')} fill="none" stroke="currentColor" strokeWidth={1.5} />;
        })()}
      </svg>
      <p className="pq-hint">La vista previa muestra la forma propuesta. Los componentes se revisan en 2D y 3D después de medir la copia.</p>
      <button type="button" className="dx-btn dx-btn--primary dx-btn--sm" disabled={pendiente} aria-busy={pendiente} onClick={() => void confirmar()}><span className="dx-btn__label">{pendiente ? 'Creando copia y midiendo…' : 'Aprobar contorno, crear copia y medir'}</span></button>
    </section>}
  </section>;
}
