'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PcbQaRun } from '@/contracts/pcbqa';
import type { detalleProducto } from '@/huecos/agente/diseno/producto/servicio';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import type { GraficaProducto } from '@/huecos/contexto/inspeccion-producto';
import { ContenedorAgentesPCB, type PestanaAgentes } from './ContenedorAgentesPCB';
import { ReparacionesAgentesPCB } from './ReparacionesAgentesPCB';
import { comprobarCorridaProducto, corridaExacta, type ModoAgentes, type SeleccionAgentes } from './agentes-seleccion';
import { FondoVivo } from './FondoVivo';
import { NavegacionPCB } from './NavegacionPCB';
import { VisorPlaca } from './VisorPlaca';
import './panel.css';
import './estudio.css';
import './biblioteca.css';
import './laboratorio.css';
import './diseno.css';
import './agentes.css';

type Detalle = Awaited<ReturnType<typeof detalleProducto>>;
type Datos = { run: PcbQaRun | null; producto: Detalle | null; board: Board | null; grafica: GraficaProducto | null; boardHash: string | null };
async function leer(r: Response) { const d = await r.json(); if (!r.ok) throw Error(d.error ?? `El servicio respondió ${r.status}.`); return d; }

export function SectorAgentesPCB({ seleccion, modoInicial, enlaceInvalido }: { seleccion: SeleccionAgentes | null; modoInicial: ModoAgentes; enlaceInvalido: boolean }) {
  const [datos, setDatos] = useState<Datos | null>(null), [error, setError] = useState(''), [version, setVersion] = useState(0);
  const [pestana, setPestana] = useState<PestanaAgentes>(modoInicial), [hallazgo, setHallazgo] = useState<string | null>(null);
  const borradores = useRef(new Map<string, boolean>());
  const avisar = useCallback((clave: string, v: boolean) => { if (v) borradores.current.set(clave, true); else borradores.current.delete(clave); }, []);
  const repararOcupado = useCallback((v: boolean) => avisar('reparacion', v), [avisar]);
  const puedeSalir = useCallback(() => !borradores.current.size || confirm('Hay una consulta, propuesta o ensayo en curso. ¿Quieres salir de esta revisión?'), []);
  useEffect(() => { const salir = (e: BeforeUnloadEvent) => { if (borradores.current.size) e.preventDefault(); }; addEventListener('beforeunload', salir); return () => removeEventListener('beforeunload', salir); }, []);
  const runId = seleccion?.runId, productoId = seleccion?.productoId;
  useEffect(() => {
    if (!runId && !productoId) return;
    const c = new AbortController();
    const cargar = async () => {
      try {
        if (productoId) {
          const producto: Detalle = await fetch(`/api/agente/diseno?producto=${encodeURIComponent(productoId)}`, { cache: 'no-store', signal: c.signal }).then(leer);
          if (producto.revision.id !== productoId) throw Error('La revisión recibida no coincide con el producto solicitado.');
          const run = comprobarCorridaProducto(producto.run, productoId, producto.revision.boardHash);
          if (!c.signal.aborted) setDatos({ run, producto, board: producto.board, grafica: producto.grafica, boardHash: producto.revision.boardHash });
        } else {
          const lista = await fetch('/api/pcbqa/runs', { cache: 'no-store', signal: c.signal }).then(leer);
          const run = corridaExacta(lista, runId!);
          let board: Board | null = null, grafica: GraficaProducto | null = null;
          try { const d = await fetch(`/api/pcbqa/board?runId=${encodeURIComponent(runId!)}`, { cache: 'no-store', signal: c.signal }).then(leer); board = d.board ?? null; grafica = d.grafica ?? null; }
          catch { /* La evidencia puede existir aunque el visor no tenga geometría. */ }
          if (!c.signal.aborted) setDatos({ run, producto: null, board, grafica, boardHash: run.boardHash });
        }
        if (!c.signal.aborted) setError('');
      } catch (e) { if (!c.signal.aborted) setError((e as Error).message); }
    };
    void cargar(); return () => c.abort();
  }, [runId, productoId, version]);
  const cambiar = (v: PestanaAgentes) => { setPestana(v); const url = new URL(location.href); url.searchParams.set('modo', v); history.replaceState(history.state, '', url.pathname + url.search); };
  const creada = useCallback((run: PcbQaRun) => { setDatos(d => d && !d.run && run.boardHash === d.boardHash ? { ...d, run } : d); }, []);
  const volver = productoId ? `/pcbqa/crear?producto=${encodeURIComponent(productoId)}` : runId ? `/pcbqa?revision=${encodeURIComponent(runId)}` : '/pcbqa/biblioteca';
  return <div className="dx dx-agents"><FondoVivo /><a className="dx-skip" href="#contenido-agentes">Saltar al espacio de agentes</a><header className="dx-top"><Link href="/" className="dx-marca" onClick={e => { if (!puedeSalir()) e.preventDefault(); }}>DRC</Link><NavegacionPCB activa="agentes" puedeSalir={puedeSalir} /><span className="dx-top__producto">Chat, pruebas y cambios de PCB</span></header>
    {!seleccion || enlaceInvalido ? <main className="library-main"><section className="dx-card agent-empty"><span className="eyebrow">Agentes de PCB</span><h1>{enlaceInvalido ? 'El enlace identifica más de una revisión' : 'Selecciona una PCB para trabajar'}</h1><p>Chat, Testear, Modificar y Arreglar comparten una revisión y su hash. Abre el proyecto que quieras desde la biblioteca; no se elige otra PCB automáticamente.</p><Link className="dx-btn dx-btn--primary" href="/pcbqa/biblioteca">Elegir PCB en la biblioteca</Link><Link href="/pcbqa#subir-revision">Subir un proyecto KiCad</Link></section></main>
      : error ? <main className="library-main"><section className="dx-card agent-empty" role="alert"><h1>No se pudo abrir esta revisión</h1><p>{error}</p><button type="button" className="dx-btn dx-btn--glass" onClick={() => setVersion(v => v + 1)}>Reintentar carga de la revisión</button><Link href="/pcbqa/biblioteca">Abrir biblioteca</Link></section></main>
        : !datos ? <main className="library-main" aria-busy="true"><p role="status">Cargando la revisión y su evidencia…</p></main>
          : <main className="dx-main agent-workspace" id="contenido-agentes"><div className="dx-columna"><ContenedorAgentesPCB run={datos.run} seleccion={seleccion} boardHash={datos.boardHash} activa={pestana} cambiar={cambiar} onRunCreated={creada} onBorrador={avisar} reparacion={datos.producto ? <ReparacionesAgentesPCB detalleInicial={datos.producto} onOcupado={repararOcupado} /> : undefined} /></div>
            <section className="dx-escenario agent-board" aria-label="PCB de la revisión seleccionada"><header className="agent-board__head"><div><span className="eyebrow">PCB seleccionada</span><h1>{datos.run?.revisionLabel ?? productoId}</h1><p className="mono agent-evidence">SHA {datos.boardHash ?? 'No generado'}</p>{datos.run?.isSampleData || datos.producto?.revision.isSampleData ? <span className="status-mark status-mark--warn"><i />Datos de ejemplo</span> : null}</div><Link href={volver} onClick={e => { if (!puedeSalir()) e.preventDefault(); }}>Abrir proyecto y visor completo</Link></header><VisorPlaca board={datos.board} grafica={datos.grafica} findings={datos.run?.findings ?? []} selectedId={hallazgo} onSelect={setHallazgo} showReferences /><details className="agent-board__findings"><summary>Hallazgos registrados de esta revisión · {datos.run?.findings.length ?? 'No medidos'}</summary>{datos.run?.findings.map(f => <button key={f.findingId} type="button" onClick={() => setHallazgo(f.findingId)}><span className="mono">{f.ruleCode}</span><span>{f.message}</span></button>)}</details></section>
          </main>}
  </div>;
}
