'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { detalleProducto } from '@/huecos/agente/diseno/producto/servicio';
import type { SesionDiseno } from '@/huecos/contexto/diseno';
import { VERSION_CICLO } from '@/huecos/contexto/ciclo-producto';
import { CicloProducto } from './CicloProducto';
import { ReparacionProducto } from './ReparacionProducto';
import { enlaceAgentes } from './agentes-seleccion';

type Detalle = Awaited<ReturnType<typeof detalleProducto>>;
async function leer(r: Response) { const d = await r.json(); if (!r.ok) throw Error(d.error ?? `El servicio respondió ${r.status}.`); return d; }

export function ReparacionesAgentesPCB({ detalleInicial, onOcupado }: { detalleInicial: Detalle; onOcupado?: (v: boolean) => void }) {
  const [detalle, setDetalle] = useState(detalleInicial), [sesion, setSesion] = useState<SesionDiseno | null>(null);
  const [ocupado, setOcupado] = useState(false), [error, setError] = useState(''), [actividad, setActividad] = useState('');
  const pendiente = useRef(false);
  const revision = detalle.revision;
  const vigente = sesion?.productoId === revision.id;
  const corriendo = sesion?.cicloEstado === 'en_curso';
  useEffect(() => { onOcupado?.(ocupado || corriendo); }, [ocupado, corriendo, onOcupado]);
  useEffect(() => () => onOcupado?.(false), [onOcupado]);
  useEffect(() => { const c = new AbortController(); fetch(`/api/agente/diseno?id=${encodeURIComponent(revision.sesionId)}`, { cache: 'no-store', signal: c.signal }).then(leer).then(d => setSesion(d.sesion)).catch(e => { if (!c.signal.aborted) setError(e.message); }); return () => c.abort(); }, [revision.sesionId]);
  useEffect(() => {
    if (!corriendo) return;
    const reloj = setInterval(() => { void Promise.all([fetch(`/api/agente/diseno?id=${revision.sesionId}`, { cache: 'no-store' }).then(leer), fetch(`/api/agente/diseno?producto=${revision.id}`, { cache: 'no-store' }).then(leer)]).then(([s, d]) => { setSesion(s.sesion); setDetalle(d); }).catch(e => setError(e.message)); }, 2000);
    return () => clearInterval(reloj);
  }, [corriendo, revision.sesionId, revision.id]);
  async function actuar(accion: string, datos: Record<string, unknown> = {}) {
    if (!sesion || pendiente.current || !vigente) return;
    pendiente.current = true; setOcupado(true); setError(''); setActividad('Procesando la operación sobre una copia…');
    try {
      // Leer de nuevo evita operar sobre la sesión vigente de otra pestaña o revisión.
      const actual: SesionDiseno = (await fetch(`/api/agente/diseno?id=${revision.sesionId}`, { cache: 'no-store' }).then(leer)).sesion;
      setSesion(actual);
      if (actual.productoId !== revision.id) throw Error('La sesión tiene otra revisión vigente. Abre esa revisión explícitamente para repararla.');
      const d = await fetch('/api/agente/diseno', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion, id: actual.id, revision: actual.revision, ...datos }), signal: AbortSignal.timeout(1200000) }).then(leer);
      setSesion(d.sesion);
      setDetalle(await fetch(`/api/agente/diseno?producto=${revision.id}`, { cache: 'no-store' }).then(leer));
      setActividad('Operación registrada. Revisa la comparación y las pruebas pendientes.');
      if (d.sesion.error) setError(d.sesion.error);
    } catch (e) { setError((e as Error).message); setActividad('La operación no se completó. La base seleccionada se conserva.'); }
    finally { pendiente.current = false; setOcupado(false); }
  }
  async function detener() {
    if (!sesion) return;
    await fetch('/api/agente/diseno', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'detener_ciclo', id: sesion.id, revision: sesion.revision }), signal: AbortSignal.timeout(15000) }).then(leer);
  }
  return <div className="agent-product-repair">
    <p>Arreglar conserva los requisitos: corrige hallazgos con operadores acotados. Las propuestas individuales se preparan de forma determinista; el ciclo automático consulta al modelo para decidir entre aplicar la propuesta o detenerse.</p>
    {error && <p className="ar-pcb__error" role="alert">{error}</p>}{actividad && <p role="status">{actividad}</p>}
    {sesion && !vigente && <p className="pq-alert pq-alert--warn">Esta revisión es histórica. No se modificará la sesión vigente. {sesion.productoId && <Link href={enlaceAgentes({ productoId: sesion.productoId }, 'arreglar')}>Abrir la revisión vigente para arreglarla</Link>}</p>}
    <ReparacionProducto propuesta={detalle.propuestaReparacion} resultado={detalle.resultadoReparacion} ocupado={ocupado || corriendo} vigente={vigente} preparar={() => void actuar('proponer_reparacion')} aplicar={p => void actuar('aplicar_reparacion', { propuestaId: p.id, propuestaHash: p.hash, aprobada: true })} />
    <details><summary>Encadenar hasta tres reparaciones con el agente</summary><CicloProducto ciclo={detalle.ciclo} boardHash={revision.boardHash} ocupado={ocupado} vigente={vigente} cerrado={detalle.cierre.sinHallazgosCad} iniciar={boardHash => void actuar('reparar_automaticamente', { boardHash, aprobada: true, version: VERSION_CICLO })} detener={detener} /></details>
    {revision.construccion.tipo === 'producto' && <details><summary>Recuperar bibliotecas y volver a comprobar</summary><p>Si el CAD tiene una incidencia de formato de biblioteca, genera una revisión nueva conservando sus hashes de PCB, esquema y reglas. Repite DRC, ERC, paridad e inspección.</p><button type="button" className="dx-btn dx-btn--glass" disabled={!vigente || ocupado || corriendo} onClick={() => void actuar('recomprobar')}>Recuperar bibliotecas en una revisión nueva</button></details>}
  </div>;
}
