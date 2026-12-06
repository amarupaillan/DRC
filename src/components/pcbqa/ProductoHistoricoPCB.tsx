'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { detalleProducto } from '@/huecos/agente/diseno/producto/servicio';
import { VisorPlaca } from './VisorPlaca';
import { EtiquetaEjemplo } from './etiquetas';
import { enlaceAgentes } from './agentes-seleccion';
import './panel.css';
import './laboratorio.css';
import './diseno.css';

type Detalle = Awaited<ReturnType<typeof detalleProducto>>;
const FASES = { construccion: 'CAD', ruteo: 'Ruteo', drc: 'DRC', erc: 'ERC', paridad: 'Paridad', electrica: 'Eléctrica', esfuerzo: 'Esfuerzo' };
const ESTADOS = { not_executed: 'No ejecutada', completed: 'Completada', findings: 'Con hallazgos', tool_error: 'Error de herramienta' };

/** Abre el ID solicitado; no utiliza el producto vigente de una sesión como sustituto. */
export function ProductoHistoricoPCB({ id }: { id: string }) {
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [error, setError] = useState('');
  const [hallazgo, setHallazgo] = useState<string | null>(null);
  useEffect(() => {
    const control = new AbortController();
    fetch(`/api/agente/diseno?producto=${encodeURIComponent(id)}`, { cache: 'no-store', signal: control.signal }).then(async res => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `No se pudo leer la revisión (${res.status}).`);
      if (data.revision?.id !== id) throw new Error('La revisión recibida no coincide con el enlace solicitado.');
      return data as Detalle;
    }).then(setDetalle).catch(e => { if (!control.signal.aborted) setError((e as Error).message); });
    return () => control.abort();
  }, [id]);
  const archivo = (clave: string) => `/api/agente/diseno?producto=${encodeURIComponent(id)}&archivo=${clave}`;
  if (error) return <main className="pq-page"><h1>Revisión no disponible</h1><p className="pq-alert pq-alert--bad" role="alert">{error}</p><p>No se ha abierto otra revisión en su lugar.</p><Link href="/pcbqa/biblioteca">Volver a la biblioteca</Link></main>;
  if (!detalle) return <main className="pq-page" aria-busy="true"><p role="status">Cargando la revisión histórica solicitada…</p><p className="mono">{id}</p></main>;
  const r = detalle.revision;
  const findings = detalle.run?.findings ?? [];
  const pendiente = [...new Set([...Object.values(r.fases).flatMap(f => f.notChecked), ...(detalle.run?.coverage.notChecked ?? []), ...(detalle.ercRun?.coverage.notChecked ?? [])])];
  return <main className="pq-page historical-pcb"><div className="workbench__context"><div><span className="eyebrow">Revisión histórica · solo lectura</span><h1>{r.construccion.tipo === 'producto' ? r.construccion.receta : r.construccion.fuente}</h1><p>Estás viendo los archivos y resultados guardados de esta revisión exacta.</p></div><Link className="pq-btn" href="/pcbqa/biblioteca">Volver a biblioteca</Link></div>
    {r.isSampleData && <EtiquetaEjemplo />}
    <section className="area"><header className="area__head"><h2 className="area__title">Identidad de la revisión</h2><span className="status-mark status-mark--idle"><i />Solo lectura</span></header><dl className="pq-form historical-identity"><div><dt>Revisión</dt><dd className="mono">{r.id}</dd></div><div><dt>PCB · SHA-256</dt><dd className="mono">{r.boardHash ?? 'No generada'}</dd></div><div><dt>Reglas</dt><dd className="mono">{r.rulesHash ?? 'No medidas'}</dd></div></dl></section>
    <section className="visual-panel"><header className="visual-panel__head"><h2>PCB histórica · vista 2D</h2><span className="mono">{id.slice(0, 8)}</span></header><div className="board-stage product-board"><VisorPlaca key={id} board={detalle.board} grafica={detalle.grafica} findings={findings} selectedId={hallazgo} onSelect={setHallazgo} showReferences /></div><div className="visual-caption">{r.boardHash ? <><Link href={enlaceAgentes({productoId:r.id},'chat')}>Abrir Chat y agentes sobre esta revisión</Link><a href={archivo('proyecto-zip')}>Descargar este proyecto KiCad</a><a href={archivo('placa')}>PCB de esta revisión</a><a href={archivo('manifiesto')}>Manifiesto y hashes</a><Link href={`/pcbqa/encaje?productoId=${encodeURIComponent(r.id)}`}>Medir encaje de esta revisión</Link>{r.construccion.tipo === 'referencia' && r.construccion.camara && <><a href={archivo('camara')}>Pinout y alimentación de cámara</a><a href={archivo('esquemaComposicion')}>Alcance del esquema</a></>}</> : <span>CAD no generado. No hay un archivo que descargar.</span>}</div></section>
    <section className="area"><header className="area__head"><h2 className="area__title">Comprobaciones registradas</h2></header><div className="pq-form"><p>Estos estados pertenecen a esta revisión. La vista histórica no ejecuta motores ni genera cambios.</p><div className="lab-table-wrap"><table><thead><tr><th>Fase</th><th>Estado</th><th>Evidencia y alcance</th></tr></thead><tbody>{Object.entries(r.fases).map(([id, fase]) => <tr key={id}><th>{FASES[id as keyof typeof FASES]}</th><td>{ESTADOS[fase.estado]}</td><td>{fase.detalle}{fase.evidencia && ['drc', 'erc', 'paridad', 'electrica'].includes(id) && <p><a href={archivo(id)}>Descargar evidencia registrada</a></p>}</td></tr>)}</tbody></table></div>{detalle.run && <p>Resultado DRC: <span className="mono">{detalle.run.result}</span>. <Link href={`/pcbqa?revision=${encodeURIComponent(detalle.run.runId)}`}>Abrir esta corrida en el panel</Link></p>}<div className="product-coverage"><b>Qué no se comprobó</b><ul>{pendiente.map(p => <li key={p}>{p}</li>)}</ul><p>Estos reportes no demuestran funcionamiento ni constituyen aprobación de fabricación.</p></div></div></section>
  </main>;
}
