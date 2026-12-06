'use client';

import { useState } from 'react';
import { z } from 'zod';
import { PcbQaRun } from '@/contracts/pcbqa';
import type { RespuestaPriorizar } from '@/server/encaje-aprendizaje/tipos';

const Biblioteca = z.object({ proyectos: z.array(z.object({ projectId: z.string(), archivado: z.boolean(), idea: z.string().nullable(), runs: z.array(PcbQaRun), revisiones: z.array(z.object({ revisionId: z.string(), revisionLabel: z.string(), boardHash: z.string().nullable(), productoId: z.string().nullable() })) })) });
type Candidata = { clave: string; runId?: string; productoId?: string; boardHash: string; nombre: string; proyecto: string; projectId: string; ejemplo: boolean | null; archivada: boolean; perfil: string | null; perfilNombre: string };

/** Ordenar no lanza DRC ni modifica CAD; cada producto nuevo se verifica por hash al seleccionarlo. */
export function OrdenEnsayosPCB() {
  const [candidatas, setCandidatas] = useState<Candidata[] | null>(null);
  const [seleccionadas, setSeleccionadas] = useState<string[]>([]);
  const [referenciaRunId, setReferenciaRunId] = useState('');
  const [ocupado, setOcupado] = useState(false), [error, setError] = useState('');
  const [resultado, setResultado] = useState<RespuestaPriorizar | null>(null);
  const referencia = candidatas?.find(c => c.runId === referenciaRunId);
  const visibles = candidatas?.filter(c => referencia && c.projectId === referencia.projectId && (c.perfil === referencia.perfil || c.perfil === null)) ?? [];
  const pendientes = visibles.filter(c => c.productoId).length;
  const nuevasSeleccionadas = candidatas?.some(c => c.productoId && seleccionadas.includes(c.clave));
  async function cargar() {
    setError(''); setOcupado(true);
    try {
      const res = await fetch('/api/pcbqa/biblioteca?estado=todos', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw Error(`No se pudo leer la biblioteca (${res.status}).`);
      const biblioteca = Biblioteca.parse(await res.json());
      const vistas = new Set<string>(), lista: Candidata[] = [];
      for (const p of biblioteca.proyectos) {
        for (const r of [...p.runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt))) {
          if (r.checkType !== 'pcb_drc' || !['findings', 'no_findings'].includes(r.result)) continue;
          const perfil = JSON.stringify({ checkType: r.checkType, rulesHash: r.rulesHash, engine: r.engine.name, version: r.engine.version, argv: r.engine.argv, coverage: { ignoredChecks: r.coverage.ignoredChecks, includedSeverities: r.coverage.includedSeverities, notChecked: r.coverage.notChecked } });
          const identidad = `${p.projectId}/${r.boardHash}/${perfil}`;
          if (vistas.has(identidad)) continue;
          vistas.add(identidad);
          lista.push({ clave: r.runId, runId: r.runId, boardHash: r.boardHash, nombre: r.revisionLabel || r.revisionId, proyecto: p.idea ?? p.projectId, projectId: p.projectId, ejemplo: r.isSampleData, archivada: p.archivado, perfil, perfilNombre: `KiCad ${r.engine.version} · reglas ${r.rulesHash?.slice(0, 10) ?? 'no declaradas'}` });
        }
        for (const r of p.revisiones) {
          if (!r.productoId || !r.boardHash || p.runs.some(run => run.checkType === 'pcb_drc' && (run.revisionId === r.productoId || run.boardHash === r.boardHash))) continue;
          const clave = `producto-${r.productoId}`;
          if (vistas.has(clave)) continue;
          vistas.add(clave);
          lista.push({ clave, productoId: r.productoId, boardHash: r.boardHash, nombre: r.revisionLabel || r.revisionId, proyecto: p.idea ?? p.projectId, projectId: p.projectId, ejemplo: null, archivada: p.archivado, perfil: null, perfilNombre: 'CAD generado · sin DRC registrado en biblioteca' });
        }
      }
      setCandidatas(lista); setReferenciaRunId(''); setSeleccionadas([]); setResultado(null);
    } catch (e) { setError((e as Error).message); }
    finally { setOcupado(false); }
  }
  async function seleccionar(c: Candidata, marcar: boolean) {
    if (ocupado) return;
    setResultado(null); setError('');
    if (!marcar) { setSeleccionadas(s => s.filter(id => id !== c.clave)); return; }
    if (seleccionadas.length >= 20) return;
    if (candidatas?.some(a => a.boardHash === c.boardHash && seleccionadas.includes(a.clave))) { setError('Ese CAD ya está seleccionado con el mismo hash. Elige una variante diferente.'); return; }
    if (c.productoId) {
      setOcupado(true);
      try {
        const res = await fetch(`/api/pcbqa/encaje?productoId=${encodeURIComponent(c.productoId)}&boardHash=${c.boardHash}`, { cache: 'no-store', signal: AbortSignal.timeout(120000) });
        const datos = await res.json();
        if (!res.ok) throw Error(datos.error ?? `No se pudo verificar el producto (${res.status}).`);
        if (datos.cad?.boardHash !== c.boardHash || typeof datos.cad?.isSampleData !== 'boolean') throw Error('El producto recibido no acredita el hash y la procedencia esperados.');
        if (datos.drcPendiente !== true) throw Error('Este producto ya tiene un registro DRC. Selecciona su corrida completada para compararlo de forma retrospectiva.');
        setCandidatas(lista => lista?.map(a => a.clave === c.clave ? { ...a, ejemplo: datos.cad.isSampleData } : a) ?? null);
      } catch (e) { setError((e as Error).message); return; }
      finally { setOcupado(false); }
    }
    setSeleccionadas(s => [...s, c.clave]);
  }
  async function ordenar() {
    if (!referencia || ocupado) return;
    setError(''); setOcupado(true); setResultado(null);
    try {
      const elegidas = candidatas?.filter(c => seleccionadas.includes(c.clave)) ?? [];
      const res = await fetch('/api/pcbqa/encaje', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'priorizar', referenciaRunId, candidatas: elegidas.map(c => ({ ...(c.runId ? { runId: c.runId } : { productoId: c.productoId }), boardHash: c.boardHash })) }), signal: AbortSignal.timeout(120000) });
      const datos = await res.json();
      if (!res.ok) throw Error(datos.error ?? `No se pudo evaluar el orden (${res.status}).`);
      setResultado(datos as RespuestaPriorizar);
    } catch (e) { setError((e as Error).name === 'TimeoutError' ? 'Se agotó la espera al medir las candidatas. No hay un orden nuevo disponible.' : (e as Error).message); }
    finally { setOcupado(false); }
  }
  return <section className="dx-card fit-ranking" aria-labelledby="orden-ensayos"><span className="eyebrow">Preparar el próximo ensayo</span><h2 id="orden-ensayos">Ordenar variantes antes de ejecutar su DRC</h2><p>Elige una corrida base completada y entre dos y veinte CAD distintos de su proyecto. Puedes incluir productos generados que todavía no tienen DRC. El servidor contrasta su linaje y sus reglas con la base; no ejecuta DRC al ordenar.</p><p>La regresión se utiliza cuando supera las referencias y las candidatas están dentro de su dominio. En los demás casos se conserva el criterio heurístico de complejidad CAD. Todavía no hay un ahorro de tiempo medido.</p>
    {!candidatas ? <button className="dx-btn dx-btn--glass dx-btn--sm" disabled={ocupado} type="button" onClick={() => void cargar()}><span className="dx-btn__label">{ocupado ? 'Leyendo revisiones…' : 'Elegir revisiones de la biblioteca'}</span></button> : <>
      <label className="fit-select"><span>Corrida base · motor, reglas y cobertura</span><select value={referenciaRunId} disabled={ocupado} onChange={e => { setReferenciaRunId(e.target.value); setSeleccionadas([]); setResultado(null); setError(''); }}><option value="">Selecciona una corrida base…</option>{candidatas.filter(c => c.runId).map(c => <option key={c.clave} value={c.runId}>{c.proyecto.slice(0, 50)} · {c.nombre} · {c.perfilNombre} · {c.runId}</option>)}</select></label>
      {referencia && <><p className="mono fit-hash">Base {referenciaRunId} · SHA {referencia.boardHash}</p><p>{pendientes ? `${pendientes} productos del proyecto sin DRC en la biblioteca. Su hash se verifica al seleccionarlos.` : 'La biblioteca no contiene productos nuevos sin DRC para esta base. Puedes comparar las revisiones ya ensayadas de forma retrospectiva.'}</p><div className="fit-candidates">{visibles.map(c => <label key={c.clave}><input type="checkbox" disabled={ocupado || !seleccionadas.includes(c.clave) && seleccionadas.length >= 20} checked={seleccionadas.includes(c.clave)} onChange={e => void seleccionar(c, e.target.checked)} /><span><b>{c.nombre}</b><small>{c.productoId ? 'CAD a verificar · sin DRC registrado en biblioteca' : 'DRC existente · comparación retrospectiva'}</small><span className="mono">{c.runId ?? c.productoId} · SHA {c.boardHash.slice(0, 12)} · {c.ejemplo === null ? 'Procedencia pendiente de verificar' : c.ejemplo ? 'Ejemplo' : 'Datos reales'}{c.archivada ? ' · Archivada' : ''}</span></span></label>)}</div><div className="fit-ranking__actions"><span className="mono">{seleccionadas.length} / 20 revisiones</span><button className="dx-btn dx-btn--primary dx-btn--sm" disabled={ocupado || seleccionadas.length < 2} type="button" onClick={() => void ordenar()}><span className="dx-btn__label">{ocupado ? 'Verificando las candidatas…' : nuevasSeleccionadas ? 'Sugerir orden antes del DRC' : 'Evaluar orden retrospectivo'}</span></button></div></>}
      {!candidatas.some(c => c.runId) && <p>No hay una corrida DRC completada que pueda servir como base.</p>}
    </>}
    {error && <p className="library-feedback" role="alert">{error}</p>}
    {resultado && <div className="fit-ranking__result" role="status"><span className={`status-mark status-mark--${resultado.orden.every(c => c.metodo === 'regresion') ? 'ok' : 'warn'}`}><i />{resultado.orden.every(c => c.metodo === 'regresion') ? 'Orden sugerido por regresión' : 'Orden heurístico · regresión no aplicada'}</span><p>{resultado.aprendizaje.motivo}</p><p>{resultado.orden.some(c => c.drcPendiente) ? 'Este orden incluye CAD cuyo DRC aún no se ha ejecutado. Sus hallazgos permanecen desconocidos.' : 'Comparación retrospectiva: estas revisiones ya tienen un DRC.'}</p><ol>{resultado.orden.map((c, i) => <li key={`${c.boardHash}/${i}`}><b>{candidatas?.find(a => a.runId && a.runId === c.seleccion.runId || a.productoId && a.productoId === c.seleccion.productoId)?.nombre ?? c.boardHash.slice(0, 12)}</b><span className="mono">{c.boardHash.slice(0, 12)} · {c.drcPendiente ? 'DRC pendiente' : 'DRC existente'}</span>{c.metodo === 'regresion' && c.prediccionHallazgos !== null && <span className="mono">Estimación: {c.prediccionHallazgos.toLocaleString('es-CL', { maximumFractionDigits: 3 })} entradas DRC</span>}<p>{c.motivo}</p></li>)}</ol><ul>{resultado.notChecked.map((n, i) => <li key={i}>{n}</li>)}</ul><p>Este orden no modifica revisiones ni declara que una candidata haya mejorado. Los motores deben comprobar cada intento.</p></div>}
  </section>;
}
