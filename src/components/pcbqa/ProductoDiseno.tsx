'use client';
import { useEffect, useState } from 'react';
import { FASES_PRODUCTO, type RevisionProducto } from '@/huecos/contexto/construccion';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import type { PcbQaRun } from '@/contracts/pcbqa';
import { VisorPlaca } from './VisorPlaca';

const API='/api/agente/diseno';
type Detalle={revision:RevisionProducto;board:Board|null;run:PcbQaRun|null;bom:{referencia:string;valor:string;mpn:string|null;fuente:string}[];erc?:unknown};
const ESTADOS={not_executed:'No ejecutada',completed:'Completada',findings:'Con hallazgos',tool_error:'Error de herramienta'};
const FASES={construccion:'CAD',ruteo:'Ruteo',drc:'DRC',erc:'ERC',paridad:'Paridad',electrica:'Eléctrica',esfuerzo:'Esfuerzo'};
export function ProductoDiseno({id,ocupado,ejecutar,revisar,vigente}:{id:string;ocupado:boolean;vigente:boolean;revisar:()=>void;ejecutar:(fase:'ruteo'|'drc'|'erc'|'paridad'|'electrica')=>void}){
  const [detalle,setDetalle]=useState<Detalle|null>(null),[error,setError]=useState('');
  const [fase,setFase]=useState<typeof FASES_PRODUCTO[number]>('construccion');
  const [selectedId,setSelectedId]=useState<string|null>(null);
  useEffect(()=>{let activo=true;fetch(`${API}?producto=${id}`,{cache:'no-store'}).then(async res=>{const d=await res.json();if(!res.ok)throw Error(d.error??'No se pudo leer la revisión.');return d;}).then(d=>{if(activo){setDetalle(d);setError('');}}).catch(e=>{if(activo)setError(e.message);});return()=>{activo=false;};},[id,ocupado]);
  const enlace=(key:string)=>`${API}?producto=${id}&archivo=${key}`;
  if(error)return <div className="pq-alert pq-alert--bad" role="alert">{error}</div>;
  if(!detalle)return <p role="status">Cargando la geometría del proyecto…</p>;
  const r=detalle.revision,actual=r.fases[fase],findings=detalle.run?.findings??[],seleccion=findings.find(f=>f.findingId===selectedId);
  return <section id="pcb-producto" className="product-review" aria-label="PCB generada">
    {r.isSampleData&&<p className="pq-alert pq-alert--warn">Datos de ejemplo · prototipo de desarrollo. No es una aprobación de producto.</p>}
    <nav className="product-phases" aria-label="Fases de construcción y ensayo">{FASES_PRODUCTO.map(f=><button key={f} type="button" className={fase===f?'is-active':''} onClick={()=>setFase(f)} aria-pressed={fase===f}><b>{FASES[f]}</b><span className={`status-mark status-mark--${r.fases[f].estado==='findings'||r.fases[f].estado==='tool_error'?'bad':r.fases[f].estado==='completed'?'good':'off'}`}><i/>{ESTADOS[r.fases[f].estado]}</span></button>)}</nav>
    <div className="product-grid">
      <section className="visual-panel"><header className="visual-panel__head"><div><span className="eyebrow">Revisión KiCad · prototipo de ingeniería</span><h2>{r.construccion.tipo==='producto'?r.construccion.receta:r.construccion.fuente}</h2></div><div className="view-switch"><button type="button" className="is-active" aria-pressed="true">2D</button><button type="button" disabled>3D · sin conectar</button></div></header>
        <div className="board-stage product-board"><VisorPlaca key={r.id} board={detalle.board} findings={fase==='drc'?findings:[]} selectedId={selectedId} onSelect={setSelectedId} showReferences/></div>
        <div className="visual-caption"><span>Geometría del archivo KiCad generado. No es una imagen de ejemplo.</span><a href={enlace('proyecto-zip')}>Proyecto KiCad completo</a><a href={enlace('placa')}>PCB</a><a href={enlace('esquema')}>Esquema</a></div>
        <details className="pq-form"><summary>Actividad observada</summary><ol className="product-activity">{r.actividad.map((e,i)=><li key={i}><time dateTime={e.fecha}>{new Date(e.fecha).toLocaleTimeString()}</time><b>{e.origen}</b><span>{e.texto}</span></li>)}</ol></details>
      </section>
      <aside className="area product-context"><header className="area__head"><h2 className="area__title">{FASES[fase]}</h2><span>{ESTADOS[actual.estado]}</span></header><div className="pq-form">
        {!vigente&&<p className="pq-alert pq-alert--warn">Revisión anterior. El nuevo plan aún no se ha construido.</p>}<p>{actual.detalle}</p>{r.error&&<p className="pq-alert pq-alert--bad">{r.error}</p>}
        {(['ruteo','drc','erc','paridad','electrica'] as string[]).includes(fase)&&<button type="button" className="pq-btn pq-btn--primary" disabled={ocupado||!vigente||!r.boardHash||fase==='ruteo'&&r.construccion.tipo==='referencia'||fase!=='ruteo'&&actual.fecha!==null} onClick={()=>ejecutar(fase as 'ruteo'|'drc'|'erc'|'paridad'|'electrica')}>{ocupado?'Procesando…':fase==='ruteo'?'Rutear en nueva revisión':`Ejecutar ${FASES[fase]}`}</button>}
        {fase==='drc'&&detalle.run&&<><p><b className="mono">{findings.filter(f=>f.severity==='error').length}</b> errores · <b className="mono">{findings.filter(f=>f.severity==='warning').length}</b> advertencias. Las cifras vienen de KiCad.</p><div className="product-findings"><table><thead><tr><th>Estado</th><th>Regla</th><th>Mensaje del motor</th></tr></thead><tbody>{findings.map(f=><tr key={f.findingId} className={selectedId===f.findingId?'is-selected':''}><td>{f.severity==='error'?'Error':'Aviso'}</td><td className="mono"><button type="button" className="design-edit" onClick={()=>setSelectedId(f.findingId)}>{f.ruleCode}</button></td><td>{f.message}</td></tr>)}</tbody></table></div>{seleccion&&<section className="product-finding"><b>{seleccion.ruleCode}</b><p>{seleccion.message}</p><p className="mono">{seleccion.evidence.reportName} · {seleccion.evidence.jsonPointer}</p><p>{seleccion.location?`x ${seleccion.location.x} mm · y ${seleccion.location.y} mm`:'Sin coordenadas disponibles.'}</p><pre className="pq-pre">{JSON.stringify(seleccion.evidence.raw,null,2)}</pre></section>}<a href={enlace('drc')}>Registro completo de la corrida</a></>}
        {['paridad','electrica'].includes(fase)&&actual.evidencia&&<a href={enlace(fase)}>Evidencia original de {FASES[fase]}</a>}{fase==='erc'&&actual.evidencia&&<><a href={enlace('erc')}>Reporte original ERC</a><details><summary>Ver evidencia ERC</summary><pre className="pq-pre">{JSON.stringify(detalle.erc,null,2)}</pre></details></>}
        <details><summary>Componentes propuestos</summary><table><thead><tr><th>Ref.</th><th>Parte</th><th>Fuente</th></tr></thead><tbody>{detalle.bom.map(c=><tr key={c.referencia}><td className="mono">{c.referencia}</td><td>{c.valor}<small className="mono">{c.mpn??'MPN de compra pendiente'}</small></td><td>{c.fuente}</td></tr>)}</tbody></table><a href={enlace('bom')}>BOM y conexiones</a></details>
        <div className="product-coverage"><b>Qué no se comprobó</b><ul>{[...new Set([...actual.notChecked,...(fase==='drc'?detalle.run?.coverage.notChecked??[]:[])])].map(s=><li key={s}>{s}</li>)}</ul></div>
        <button type="button" className="pq-btn" disabled={ocupado} onClick={revisar}>Revisar estos resultados con el agente</button><a href="/pcbqa#comparacion">Comparar corridas en el panel</a><details><summary>Identidad de revisión</summary><p className="mono">PCB {r.boardHash??'No generada'}</p><p className="mono">Reglas {r.rulesHash??'No medidas'}</p><a href={enlace('manifiesto')}>Manifiesto de archivos y hashes</a></details>
      </div></aside>
    </div>
  </section>;
}
