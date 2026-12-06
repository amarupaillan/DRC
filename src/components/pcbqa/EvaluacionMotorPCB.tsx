'use client';

import { useEffect, useState } from 'react';
import type { EvaluacionPCB, FuenteEvaluacion } from '@/server/evaluacion-pcb/tipos';
import { Etiqueta, EtiquetaEjemplo, Severidad } from './etiquetas';

export const DOMINIOS = {
  entorno_biblioteca: 'Entorno y bibliotecas',
  metadatos_paridad: 'Metadatos y paridad',
  geometria_fabricacion: 'Geometría y fabricación',
  electrico_por_revisar: 'Eléctrico · por revisar',
  otros: 'Otros · por revisar',
};

/** La identidad incluye el hash; una respuesta anterior nunca describe otra PCB. */
export function useEvaluacionesMotor(runIds: string[], boardHash: string | null): { datos: Record<string, EvaluacionPCB>; errores: Record<string, string> } {
  const ids = [...new Set(runIds)].sort().join(',');
  const key = `${ids}:${boardHash}`;
  const [estado, setEstado] = useState<{ key: string; datos: Record<string, EvaluacionPCB>; errores: Record<string, string> } | null>(null);
  useEffect(() => {
    if (!ids || !boardHash) return;
    const control = new AbortController();
    void Promise.all(ids.split(',').map(async runId => {
      try {
        const r = await fetch(`/api/pcbqa/evaluacion?runId=${encodeURIComponent(runId)}`, { cache: 'no-store', signal: control.signal });
        const d = await r.json();
        if (!r.ok) throw Error(d.error ?? `No se pudo leer la evaluación (${r.status}).`);
        const evaluacion = d.evaluacion as EvaluacionPCB;
        if (evaluacion.runId !== runId || evaluacion.boardHash !== boardHash) throw Error('La evaluación no corresponde a esta corrida y hash.');
        return { runId, evaluacion, error: null };
      } catch (e) { return { runId, evaluacion: null, error: (e as Error).message }; }
    })).then(resultados => {
      if (control.signal.aborted) return;
      const datos: Record<string, EvaluacionPCB> = {}, errores: Record<string, string> = {};
      for (const r of resultados) { if (r.evaluacion) datos[r.runId] = r.evaluacion; else errores[r.runId] = r.error ?? 'Evaluación no disponible.'; }
      setEstado({ key, datos, errores });
    });
    return () => control.abort();
  }, [ids, boardHash, key]);
  return estado?.key === key ? estado : { datos: {}, errores: {} };
}

function Fuente({ fuente }: { fuente: FuenteEvaluacion }) {
  return <span className="mono evaluation-source">{fuente.archivo}{fuente.jsonPointer ? ` · ${fuente.jsonPointer}` : ''}<br />SHA {fuente.sha256}</span>;
}

export function EvaluacionMotorPCB({ evaluacion: e }: { evaluacion: EvaluacionPCB }) {
  const [dominio, setDominio] = useState('todos'), [todos, setTodos] = useState(false), [todosParametros, setTodosParametros] = useState(false);
  const findings = e.hallazgos.filter(f => dominio === 'todos' || f.dominio === dominio);
  const visibles = todos ? findings : findings.slice(0, 20);
  return <section className="evaluation-pcb" aria-label={`Mediciones y criterios de ${e.motor.checkType}`}>
    <header><span className="eyebrow">Lectura del reporte · {e.motor.checkType === 'sch_erc' ? 'ERC' : 'DRC y paridad'}</span><h3>Medición, criterio y funcionamiento</h3>{e.isSampleData && <EtiquetaEjemplo />}<p className="mono evaluation-source">{e.runId} · SHA {e.boardHash.slice(0, 12)}</p><p className="mono evaluation-source">{e.motor.name} {e.motor.version} · resultado original: {e.motor.result}</p></header>
    <div className="evaluation-counts" aria-label="Severidades originales"><Etiqueta tono={e.resumen.errores ? 'bad' : 'neutral'} forma={e.resumen.errores ? 'rombo' : 'hueco'} texto={`${e.resumen.errores} ERRORES`} /><Etiqueta tono={e.resumen.avisos ? 'warn' : 'neutral'} forma="triangulo" texto={`${e.resumen.avisos} AVISOS`} /><Etiqueta tono="neutral" forma="raya" texto={`${e.resumen.exclusiones} EXCLUIDOS`} />{e.resumen.desconocidos > 0 && <Etiqueta tono="warn" forma="hueco" texto={`${e.resumen.desconocidos} SIN CLASIFICAR`} />}</div>
    <p><b>Decisión funcional: no evaluada.</b> La severidad del motor conserva el criterio configurado; no demuestra por sí sola un fallo físico ni que el circuito funcione.</p>
    <details><summary>Separar los {e.resumen.total} hallazgos por dominio</summary><ul className="evaluation-domains">{e.dominios.map(d => <li key={d.id}><b>{DOMINIOS[d.id]}</b><span className="mono">{d.errores} errores · {d.avisos} avisos · {d.exclusiones} excluidos{d.desconocidos ? ` · ${d.desconocidos} sin clasificar` : ''}</span><p>{d.fundamento}</p></li>)}</ul><p>Estos grupos orientan la revisión. Un aviso de biblioteca o paridad sigue en el reporte original.</p></details>
    <details><summary>Ver medición y criterio de cada hallazgo</summary><label className="evaluation-filter">Dominio<select value={dominio} onChange={event => { setDominio(event.target.value); setTodos(false); }}><option value="todos">Todos</option>{Object.entries(DOMINIOS).map(([id, texto]) => <option key={id} value={id}>{texto}</option>)}</select></label><p className="mono">{findings.length} hallazgos · {visibles.length} visibles</p>{visibles.map(f => <article key={f.findingId} className="evaluation-finding"><Severidad f={f} /><b className="mono">{f.ruleCode}</b><p>{f.message}</p><small>{DOMINIOS[f.dominio]}</small><dl><div><dt>Medición estructurada</dt><dd>{f.medicion.valor === null ? 'No disponible en este reporte' : <span className="mono">{f.medicion.valor} {f.medicion.unidad}</span>}</dd></div><div><dt>Criterio aplicado a este objeto</dt><dd>No determinado · falta vincular límite y procedencia</dd></div><div><dt>Decisión funcional</dt><dd>No evaluada</dd></div></dl><details><summary>Fuente original y severidad literal</summary><p className="mono">{f.engineSeverity || 'No declarada'}</p><Fuente fuente={f.medicion.fuente} /><pre className="pq-pre">{JSON.stringify(f.evidence.raw, null, 2)}</pre></details></article>)}{!findings.length && <p>No hay entradas en este dominio.</p>}{!todos && findings.length > visibles.length && <button type="button" className="dx-btn dx-btn--ghost dx-btn--sm" onClick={() => setTodos(true)}>Mostrar los {findings.length} hallazgos</button>}</details>
    <details><summary>Parámetros declarados y sus fuentes · {e.parametros.length}</summary><p>Son valores del proyecto y su entorno. Su presencia no identifica el límite efectivo de cada objeto ni una tolerancia funcional.</p>{(todosParametros ? e.parametros : e.parametros.slice(0, 40)).map((p, i) => <article className="evaluation-parameter" key={`${p.clave}:${i}`}><b className="mono">{p.clave}</b><p className="mono">{p.valor === null ? 'No determinado' : String(p.valor)} {p.unidad ?? ''} · {p.origen} · {p.estado === 'declarado' ? 'Declarado' : 'No determinado'}</p><Fuente fuente={p.fuente} /></article>)}{!todosParametros && e.parametros.length > 40 && <button type="button" className="dx-btn dx-btn--ghost dx-btn--sm" onClick={() => setTodosParametros(true)}>Mostrar los {e.parametros.length} parámetros</button>}</details>
    <details><summary>Alcance y evidencia verificable</summary><a href={`/api/pcbqa/evaluacion?runId=${encodeURIComponent(e.runId)}`} target="_blank" rel="noreferrer">Abrir evaluación derivada en JSON</a><ul>{e.limites.map((l, i) => <li key={i}>{l}</li>)}{e.cobertura.notChecked.map((l, i) => <li key={`c${i}`}>{l}</li>)}</ul><Fuente fuente={e.evidencia.run} /></details>
  </section>;
}
