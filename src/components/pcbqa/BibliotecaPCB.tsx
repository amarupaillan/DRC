'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { PcbQaRun } from '@/contracts/pcbqa';
import { FondoVivo } from './FondoVivo';
import { IconoFlecha } from './iconos';
import { NavegacionPCB } from './NavegacionPCB';
import './panel.css';
import './estudio.css';
import './biblioteca.css';

const Proyecto = z.object({
  projectId: z.string(), archivado: z.boolean(), archivadoEn: z.string().nullable(),
  revisionCount: z.number(), runCount: z.number(), latestRun: PcbQaRun.nullable(), isSampleData: z.boolean(),
  sesionId: z.string().nullable(), idea: z.string().nullable(), productoActualId: z.string().nullable(), actualizada: z.string().nullable(),
  candidatoEnsayo: z.object({ valor: z.boolean(), motivos: z.array(z.string()) }),
  revisiones: z.array(z.object({ revisionId: z.string(), revisionLabel: z.string(), boardHash: z.string().nullable(), runIds: z.array(z.string()), productoId: z.string().nullable() })),
  runs: z.array(PcbQaRun),
});
const Biblioteca = z.object({ proyectos: z.array(Proyecto), totales: z.object({ activos: z.number(), archivados: z.number() }), advertencias: z.array(z.string()) });
type Proyecto = z.infer<typeof Proyecto>;
type Biblioteca = z.infer<typeof Biblioteca>;
type EstadoArchivo = 'activos' | 'archivados' | 'todos';
type Tipo = 'todos' | 'reales' | 'ejemplos' | 'ensayos';

const RESULTADOS: Record<PcbQaRun['result'], { texto: string; clase: string }> = {
  no_findings: { texto: 'Sin entradas', clase: 'ok' }, findings: { texto: 'Con hallazgos', clase: 'bad' },
  tool_error: { texto: 'Error del motor', clase: 'bad' }, not_executed: { texto: 'No ejecutada', clase: 'idle' },
};
const fecha = (valor: string) => new Date(valor).toLocaleString('es-CL', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const enlace = (run: PcbQaRun, hash = '') => `/pcbqa?revision=${encodeURIComponent(run.runId)}${hash}`;

function EstadoCorrida({ run }: { run: PcbQaRun }) {
  const resultado = RESULTADOS[run.result];
  return <span className={`status-mark status-mark--${resultado.clase}`}><i />{resultado.texto}</span>;
}

function Cobertura({ run }: { run: PcbQaRun }) {
  return <details className="library-coverage"><summary>Alcance de {run.checkType === 'pcb_drc' ? 'DRC' : 'ERC'} y pendientes</summary>
    <p>{run.result === 'tool_error' ? run.toolError?.message ?? 'El motor no terminó.' : run.result === 'not_executed' ? run.notExecutedReason ?? 'Comprobación no ejecutada.' : 'El resultado corresponde al reporte del motor. No confirma funcionamiento ni fabricación.'}</p>
    <ul>{run.coverage.notChecked.map((item, i) => <li key={i}>{item}</li>)}</ul>
    <p className="mono">{run.engine.name} {run.engine.version} · {run.checkType}</p>
  </details>;
}

function ProyectoCard({ proyecto, ocupado, cambiar }: { proyecto: Proyecto; ocupado: boolean; cambiar: () => void }) {
  const run = proyecto.runs.find(r => r.revisionId === proyecto.productoActualId && r.checkType === 'pcb_drc') ?? proyecto.latestRun;
  return <article className="dx-card library-project">
    <div className="library-project__main">
      <div className="library-project__identity">
        <div className="library-project__labels"><span className="eyebrow">Proyecto</span>{proyecto.isSampleData && <span className="status-mark status-mark--warn"><i />Datos de ejemplo</span>}{proyecto.archivado && <span className="status-mark status-mark--idle"><i />Archivado</span>}</div>
        <h2 className={proyecto.idea ? undefined : 'mono'}>{proyecto.idea ?? proyecto.projectId}</h2>
        {proyecto.idea && <p className="mono library-hash">{proyecto.projectId}</p>}
        <p>{run ? `Última comprobación: ${run.revisionLabel || run.revisionId}` : proyecto.productoActualId ? 'CAD guardado · sin corrida en el registro compartido' : 'Entrevista guardada · sin CAD generado'}</p>
        <div className="library-project__meta">{run && <span className="mono">Rev. {run.revisionId}</span>}{proyecto.actualizada && <time className="mono" dateTime={proyecto.actualizada}>{fecha(proyecto.actualizada)}</time>}</div>
      </div>
      <div className="library-project__result">{run ? <><EstadoCorrida run={run} />{run.isSampleData && !proyecto.isSampleData && <span className="library-sample">Corrida de ejemplo</span>}</> : <span className="status-mark status-mark--idle"><i />{proyecto.productoActualId ? 'Ver en su sesión' : 'Por definir'}</span>}<span className="mono">{proyecto.revisionCount} {proyecto.revisionCount === 1 ? 'revisión' : 'revisiones'} · {proyecto.runCount} {proyecto.runCount === 1 ? 'corrida' : 'corridas'}</span>{run && <span className="mono library-hash" title={run.boardHash}>SHA {run.boardHash.slice(0, 12)}</span>}</div>
      <div className="library-project__actions">{run ? <><Link className="dx-btn dx-btn--primary dx-btn--sm" href={enlace(run)}><span className="dx-btn__label">Abrir PCB</span><span className="dx-btn__icon"><IconoFlecha /></span></Link><div className="library-task-links"><Link href={enlace(run, '#testear')}>Testear</Link><Link href={enlace(run, '#modificar')}>Modificar</Link></div></> : proyecto.sesionId ? <Link className="dx-btn dx-btn--primary dx-btn--sm" href={`/pcbqa/crear?sesion=${encodeURIComponent(proyecto.sesionId)}`}><span className="dx-btn__label">{proyecto.productoActualId ? 'Abrir diseño y pruebas' : 'Retomar diseño'}</span><span className="dx-btn__icon"><IconoFlecha /></span></Link> : <span className="pq-hint">Sesión no disponible</span>}{run && proyecto.sesionId && <Link href={`/pcbqa/crear?sesion=${encodeURIComponent(proyecto.sesionId)}`}>Retomar entrevista</Link>}</div>
    </div>
    {proyecto.candidatoEnsayo.valor && <p className="library-trial"><span className="status-mark status-mark--warn"><i />Posible ensayo</span><span>{proyecto.candidatoEnsayo.motivos.join(' · ')}. Esta clasificación orienta la limpieza; no cambia sus datos.</span></p>}
    {run && <Cobertura run={run} />}
    <details className="library-history"><summary>Historial de revisiones <span className="mono">({proyecto.revisionCount})</span></summary><div className="library-history__list">{proyecto.revisiones.map(revision => {
      const corridas = proyecto.runs.filter(r => revision.runIds.includes(r.runId));
      return <section className="library-revision" key={`${revision.revisionId}/${revision.boardHash}`}><h3>{revision.revisionLabel || revision.revisionId} <span className="mono">· {revision.revisionId}</span></h3><p className="mono library-hash">{revision.boardHash ? `SHA ${revision.boardHash}` : 'Hash no disponible · CAD pendiente'}</p>{!corridas.length && <p className="pq-hint">Sin corrida en el registro compartido. {revision.productoId && <Link href={`/pcbqa/crear?producto=${encodeURIComponent(revision.productoId)}`}>Abrir esta revisión histórica</Link>}</p>}{corridas.map(r => <div className="library-run" key={r.runId}><div><EstadoCorrida run={r} />{r.isSampleData && <span className="library-sample">Ejemplo</span>}<time className="mono" dateTime={r.startedAt}>{fecha(r.startedAt)}</time><span className="mono">{r.checkType}</span></div><div className="library-task-links"><Link href={enlace(r)}>Abrir</Link><Link href={enlace(r, '#testear')}>Testear</Link><Link href={enlace(r, '#modificar')}>Modificar</Link></div><Cobertura run={r} /></div>)}</section>;
    })}</div></details>
    <footer className="library-project__footer"><span>{proyecto.archivado ? 'Oculto de la biblioteca activa. Los archivos y enlaces se conservan.' : 'Archivar conserva el CAD, las revisiones y la evidencia.'}</span><button className="dx-btn dx-btn--ghost dx-btn--sm" type="button" disabled={ocupado} onClick={cambiar}><span className="dx-btn__label">{ocupado ? 'Guardando…' : proyecto.archivado ? 'Restaurar proyecto' : 'Archivar proyecto'}</span></button></footer>
  </article>;
}

export function BibliotecaPCB({ estadoInicial = 'activos' }: { estadoInicial?: EstadoArchivo }) {
  const [datos, setDatos] = useState<Biblioteca | null>(null);
  const [estado, setEstado] = useState<EstadoArchivo>(estadoInicial);
  const [tipo, setTipo] = useState<Tipo>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const secuencia = useRef(0);
  const cargar = useCallback(async () => {
    const ticket = ++secuencia.current;
    setCargando(true); setError('');
    try {
      const respuesta = await fetch(`/api/pcbqa/biblioteca?estado=${estado}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!respuesta.ok) throw new Error(`La biblioteca no respondió (${respuesta.status}). No se han reemplazado sus datos por ejemplos.`);
      const datos = Biblioteca.safeParse(await respuesta.json());
      if (!datos.success) throw new Error('La respuesta de la biblioteca no tiene el formato esperado.');
      if (ticket === secuencia.current) setDatos(datos.data);
    } catch (e) { if (ticket === secuencia.current) setError((e as Error).message); }
    finally { if (ticket === secuencia.current) setCargando(false); }
  }, [estado]);
  useEffect(() => { const raf = requestAnimationFrame(() => void cargar()); return () => cancelAnimationFrame(raf); }, [cargar]);
  async function cambiar(proyecto: Proyecto) {
    if (ocupado) return;
    setOcupado(proyecto.projectId); setError(''); setAviso('');
    try {
      const respuesta = await fetch('/api/pcbqa/biblioteca', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: proyecto.archivado ? 'restaurar' : 'archivar', projectId: proyecto.projectId }), signal: AbortSignal.timeout(15000) });
      if (!respuesta.ok) throw new Error(`No se pudo ${proyecto.archivado ? 'restaurar' : 'archivar'} el proyecto (${respuesta.status}).`);
      setAviso(`${proyecto.projectId}: ${proyecto.archivado ? 'restaurado' : 'archivado'}. Se conservan todas sus revisiones y archivos.`);
      await cargar();
    } catch (e) { setError((e as Error).message); }
    finally { setOcupado(null); }
  }
  const consulta = busqueda.trim().toLocaleLowerCase('es');
  const proyectos = (datos?.proyectos ?? []).filter(p => (tipo === 'todos' || tipo === 'ejemplos' && p.isSampleData || tipo === 'reales' && !p.isSampleData || tipo === 'ensayos' && p.candidatoEnsayo.valor) && (!consulta || [p.projectId, p.idea ?? '', ...p.revisiones.flatMap(r => [r.revisionId, r.revisionLabel, r.boardHash ?? ''])].some(v => v.toLocaleLowerCase('es').includes(consulta))));
  return <div className="dx dx-library"><FondoVivo /><a className="dx-skip" href="#biblioteca">Saltar a la biblioteca</a><header className="dx-top"><Link href="/" className="dx-marca">DRC</Link><NavegacionPCB activa="biblioteca" /><span className="dx-top__producto">Diseños y revisiones</span></header>
    <main id="biblioteca" className="library-main" tabIndex={-1}><div className="library-heading"><div><span className="eyebrow">Tu espacio de trabajo</span><h1>Biblioteca de PCB</h1><p>Un proyecto, todas sus revisiones. Abre la última o recorre lo que cambió.</p></div><Link className="dx-btn dx-btn--primary" href="/pcbqa/crear?nueva=1"><span className="dx-btn__label">Crear nueva PCB</span><span className="dx-btn__icon"><IconoFlecha /></span></Link></div>
      <div className="library-entrypoints"><Link href="/pcbqa#subir-revision"><b>Traer una placa</b><span>Subir KiCad y ejecutar DRC.</span></Link><Link href="/pcbqa/crear"><b>Retomar un diseño</b><span>Volver a una entrevista guardada.</span></Link><Link href="/pcbqa?placa=pi4"><b>Explorar una referencia</b><span>Ver Raspberry en 2D y 3D, sin corrida asociada.</span></Link></div>
      <div className="dx-card library-toolbar"><label><span>Buscar proyecto o revisión</span><input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Nombre, revisión o hash…" /></label><label><span>Estado</span><select value={estado} onChange={e => setEstado(e.target.value as EstadoArchivo)} disabled={!!ocupado}><option value="activos">Activos{datos ? ` (${datos.totales.activos})` : ''}</option><option value="archivados">Archivados{datos ? ` (${datos.totales.archivados})` : ''}</option><option value="todos">Todos</option></select></label><label><span>Contenido</span><select value={tipo} onChange={e => setTipo(e.target.value as Tipo)}><option value="todos">Todos</option><option value="reales">Sin datos de ejemplo</option><option value="ejemplos">Datos de ejemplo</option><option value="ensayos">Posibles ensayos</option></select></label><button type="button" className="dx-btn dx-btn--ghost dx-btn--sm" onClick={() => void cargar()} disabled={cargando || !!ocupado}><span className="dx-btn__label">Actualizar</span></button></div>
      {error && <div className="pq-alert pq-alert--bad" role="alert">{error}</div>}{aviso && <p className="library-feedback" role="status">{aviso}</p>}{datos?.advertencias.map((a, i) => <p className="library-feedback" key={i} role="status">{a}</p>)}
      {cargando ? <p className="library-empty" role="status" aria-busy="true">Cargando proyectos…</p> : !error && <><p className="library-count mono">{proyectos.length} {proyectos.length === 1 ? 'proyecto' : 'proyectos'}</p><div className="library-list">{proyectos.map(p => <ProyectoCard key={p.projectId} proyecto={p} ocupado={ocupado === p.projectId} cambiar={() => void cambiar(p)} />)}</div>{!proyectos.length && <section className="dx-card library-empty"><h2>{datos?.proyectos.length ? 'No hay coincidencias' : estado === 'archivados' ? 'Sin proyectos archivados' : 'Tu biblioteca está lista'}</h2><p>{datos?.proyectos.length ? 'Prueba otra búsqueda o cambia los filtros.' : 'Puedes crear una PCB desde una idea o traer un archivo KiCad. Las revisiones aparecerán agrupadas aquí.'}</p><Link href="/pcbqa/crear?nueva=1">Crear una nueva PCB</Link></section>}</>}
    </main></div>;
}
