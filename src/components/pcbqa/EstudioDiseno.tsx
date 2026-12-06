'use client';
import { useEffect, useRef, useState } from 'react';
import { CAMPOS_DISENO, type CampoDiseno, type SesionDiseno } from '@/huecos/contexto/diseno';
import { Laboratorio } from './Laboratorio';
import './panel.css';
import './laboratorio.css';
import './diseno.css';

const API='/api/agente/diseno';
const STORAGE='pcbqa.diseno.activo.v1';
type Conexion={disponible:boolean;modelo:string;esfuerzo:string;detalle:string};
type Resumen={id:string;idea:string;estado:string;actualizada:string};
const ESTADOS:Record<SesionDiseno['estado'],string>={aclarando:'Definiendo el producto',sin_conectar:'Agente sin conectar',error_agente:'Respuesta del agente rechazada',plan_propuesto:'Plan revisable',bloqueado:'Construcción pendiente',artefactos:'Archivos generados'};
async function body(res:Response){const d=await res.json();if(!res.ok)throw Error(d.error??`HTTP ${res.status}`);return d;}

function DatosDivisor({ocupado,guardar}:{ocupado:boolean;guardar:(datos:Record<string,unknown>)=>void}){
  const [valores,setValores]=useState<Record<string,string>>({});const [error,setError]=useState('');
  const campos=[['vinMin','Entrada mínima · V'],['vinMax','Entrada máxima · V'],['voutMin','Salida requerida mínima · V'],['voutMax','Salida requerida máxima · V'],['cargaMin','Carga nominal mínima · Ω'],['cargaMax','Carga nominal máxima · Ω'],['superiores','Resistores superiores · Ω, separados por coma'],['inferior','Resistor inferior · Ω'],['tolerancia','Tolerancia · %'],['potencia','Potencia máxima por resistor · mW'],['tension','Tensión máxima por resistor · V'],['estresMin','Carga de esfuerzo mínima · Ω'],['estresMax','Carga de esfuerzo máxima · Ω']];
  function enviar(){
    const numero=(key:string)=>Number((valores[key]??'').replace(',','.'));
    if(campos.slice(0,11).some(([key])=>!valores[key]?.trim())){setError('La ficha eléctrica sigue incompleta. Puedes dejarla pendiente y continuar definiendo el producto.');return;}
    const superiores=(valores.superiores??'').split(',').map(v=>Number(v.trim()));
    const inferior=numero('inferior');
    guardar({ficha:{superiores_ohm:superiores,inferior_ohm:inferior,valores_permitidos_ohm:[...new Set([...superiores,inferior])],vin_V:[numero('vinMin'),numero('vinMax')],salida_V:[numero('voutMin'),numero('voutMax')],carga_ohm:[numero('cargaMin'),numero('cargaMax')],tolerancia_rel:numero('tolerancia')/100,potencia_max_W:numero('potencia')/1000,tension_max_resistor_V:numero('tension')},cargaEsfuerzo:valores.estresMin?.trim()&&valores.estresMax?.trim()?[numero('estresMin'),numero('estresMax')]:null});
  }
  return <><div className="lab-form-grid">{campos.map(([key,label])=><label className="pq-field" key={key}><span>{label}</span><input className="pq-input mono" inputMode="decimal" value={valores[key]??''} placeholder="Por definir" onChange={e=>setValores(v=>({...v,[key]:e.target.value}))}/></label>)}</div>{error&&<p className="pq-hint" role="status">{error}</p>}<button type="button" className="pq-btn" disabled={ocupado} onClick={enviar}>Guardar ficha y revisar plan</button></>;
}

export function EstudioDiseno(){
  const [modo,setModo]=useState<'diseno'|'ejemplo'|'revision'>('diseno');
  const [idea,setIdea]=useState('');const [sesion,setSesion]=useState<SesionDiseno|null>(null);
  const [lista,setLista]=useState<Resumen[]>([]);const [agente,setAgente]=useState<Conexion|null>(null);
  const [ocupado,setOcupado]=useState(false);const [error,setError]=useState('');
  const [respuesta,setRespuesta]=useState('');const [editar,setEditar]=useState<CampoDiseno|null>(null);
  const [aprobado,setAprobado]=useState(false);
  const secuencia=useRef(0);
  useEffect(()=>{let activo=true;const ticket=secuencia.current;
    fetch(API,{cache:'no-store'}).then(body).then(async d=>{
      if(!activo||ticket!==secuencia.current)return;setLista(d.sesiones);setAgente(d.agente);
      const id=localStorage.getItem(STORAGE);if(!id)return;
      const saved=await fetch(`${API}?id=${encodeURIComponent(id)}`,{cache:'no-store'}).then(body);
      if(activo&&ticket===secuencia.current)setSesion(saved.sesion);
    }).catch((e:Error)=>{if(activo)setError(e.message);});return()=>{activo=false;};
  },[]);
  function aceptar(s:SesionDiseno){setSesion(s);localStorage.setItem(STORAGE,s.id);setLista(v=>[{id:s.id,idea:s.idea,estado:s.estado,actualizada:s.actualizada},...v.filter(x=>x.id!==s.id)]);setRespuesta('');setEditar(null);setAprobado(false);}
  async function cargar(id:string){if(!id)return;const ticket=++secuencia.current;setOcupado(true);setError('');
    try{const d=await fetch(`${API}?id=${encodeURIComponent(id)}`,{cache:'no-store'}).then(body);if(ticket===secuencia.current)aceptar(d.sesion);}
    catch(e){setError((e as Error).message);}finally{if(ticket===secuencia.current)setOcupado(false);}
  }
  async function actuar(accion:string,datos:Record<string,unknown>={}){
    const ticket=++secuencia.current;setOcupado(true);setError('');
    try{const d=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({accion,...(sesion?{id:sesion.id,revision:sesion.revision}:{}),...datos}),signal:AbortSignal.timeout(105000)}).then(body);if(ticket===secuencia.current)aceptar(d.sesion);}
    catch(e){setError((e as Error).message);if(sesion){const d=await fetch(`${API}?id=${sesion.id}`,{cache:'no-store'}).then(body).catch(()=>null);if(d&&ticket===secuencia.current)setSesion(d.sesion);}}
    finally{if(ticket===secuencia.current)setOcupado(false);}
  }
  function nueva(){secuencia.current++;setSesion(null);setRespuesta('');setEditar(null);setError('');setAprobado(false);localStorage.removeItem(STORAGE);}
  const campo=editar??sesion?.pregunta?.campo;
  return <>
    <nav className="design-mode" aria-label="Modo de trabajo"><button type="button" className={`pq-btn${modo==='diseno'?' pq-btn--primary':''}`} disabled={ocupado} onClick={()=>setModo('diseno')}>Diseñar desde una idea</button><button type="button" className={`pq-btn${modo==='ejemplo'?' pq-btn--primary':''}`} disabled={ocupado} onClick={()=>setModo('ejemplo')}>Probar divisor de ejemplo</button>{sesion?.revisionCad&&<button type="button" className="pq-btn" disabled={ocupado} onClick={()=>setModo('revision')}>Ver PCB y pruebas</button>}</nav>
    {modo!=='diseno'?<Laboratorio key={`${modo}-${sesion?.revisionCad??''}`} revisionInicial={modo==='revision'?sesion?.revisionCad??undefined:undefined}/>:<main className="pq-page design-page">
      <div className="workbench__context"><div><span className="eyebrow">De una idea a un diseño revisable</span><h1>¿Qué quieres construir?</h1><p>Define el dispositivo con el agente. Las decisiones técnicas se pueden desplegar.</p></div><div className="design-history"><label className="pq-field"><span>Tus ideas</span><select className="pq-input" value={sesion?.id??''} disabled={ocupado} onChange={e=>cargar(e.target.value)}><option value="">Nueva idea</option>{lista.map(s=><option key={s.id} value={s.id}>{s.idea.slice(0,65)}</option>)}</select></label><button type="button" className="pq-btn" disabled={ocupado} onClick={nueva}>Nueva idea</button></div></div>
      <div className="design-status"><span className={`status-mark status-mark--${sesion?.estado==='bloqueado'?'warn':sesion?.estado==='error_agente'?'bad':'action'}`}><i/>{sesion?ESTADOS[sesion.estado]:'Idea inicial'}</span><span className="mono">VibeProxy · gpt-6.1-sol · high</span>{agente&&!agente.disponible&&!sesion&&<span>{agente.detalle}</span>}</div>
      {error&&<div className="pq-alert pq-alert--bad" role="alert">{error}</div>}
      {!sesion?<form className="area design-start" onSubmit={e=>{e.preventDefault();actuar('iniciar',{idea});}}><header className="area__head"><h2 className="area__title">Cuéntanos tu idea</h2></header><div className="pq-form"><label className="pq-field"><span>Qué debe hacer y para quién</span><textarea className="pq-input" required minLength={10} maxLength={1200} value={idea} onChange={e=>setIdea(e.target.value)} placeholder="Quiero hacer un GPS para mi bicicleta…"/></label><div className="design-suggestions">{['Quiero hacer un GPS para mi bicicleta','Quiero un termostato para una habitación'].map(v=><button className="pq-btn" type="button" key={v} disabled={ocupado} onClick={()=>setIdea(v)}>{v}</button>)}</div><p className="pq-hint">No necesitas conocer voltajes ni cargas. El agente preguntará por el uso, el montaje y las conexiones. La PCB se genera cuando existe un plan compatible y aprobado.</p><button className="pq-btn pq-btn--primary" disabled={ocupado} type="submit">{ocupado?'Consultando al agente…':'Comenzar diseño'}</button></div></form>:<div className="design-workspace">
        <section className="area design-conversation"><header className="area__head"><h2 className="area__title">Diseñemos tu dispositivo</h2><span className="mono">v{sesion.revision}</span></header><ol className="design-messages" aria-label="Conversación">{sesion.mensajes.map(m=><li className={`design-message design-message--${m.rol}`} key={m.id}><span className="design-message-role">{m.rol==='usuario'?'Tú':m.rol==='agente'?'Agente':'Actividad'}<small>{m.origen}</small></span><p>{m.texto}</p></li>)}</ol>
          {ocupado&&<p className="design-wait" role="status">El agente está revisando el contexto y las fuentes…</p>}
          {sesion.propuestas.map(p=><div className="pq-form" key={p.id}><b>Recomendación · {CAMPOS_DISENO[p.campo]}</b><p>{p.valor}</p><small>{p.motivo} · Fuentes: {p.fuentes.join(', ')}</small><button className="pq-btn" type="button" disabled={ocupado} onClick={()=>actuar('aceptar',{propuestaId:p.id})}>Aceptar esta recomendación</button></div>)}
          {sesion.error&&<div className="pq-form"><p className="pq-alert pq-alert--bad">{sesion.error}</p><button type="button" className="pq-btn" disabled={ocupado} onClick={()=>actuar('continuar')}>Reintentar con el mismo modelo</button></div>}
          {campo&&<form className="pq-form design-answer" onSubmit={e=>{e.preventDefault();actuar(editar?'editar':'responder',{campo,respuesta});}}><label className="pq-field"><span>{editar?`Cambiar: ${CAMPOS_DISENO[editar]}`:'Tu respuesta'}</span><textarea className="pq-input" value={respuesta} onChange={e=>setRespuesta(e.target.value)} required maxLength={1200} disabled={ocupado}/></label>{!editar&&sesion.pregunta&&<><div className="design-suggestions">{[...new Set([...sesion.pregunta.opciones,'No sé, recomiéndame'])].map(v=><button className="pq-btn" key={v} type="button" disabled={ocupado} onClick={()=>setRespuesta(v)}>{v}</button>)}</div><small className="pq-hint">{sesion.pregunta.motivo}</small></>}<div className="pq-actions"><button type="submit" className="pq-btn pq-btn--primary" disabled={ocupado||!respuesta.trim()}>Enviar respuesta</button>{editar&&<button type="button" className="pq-btn" onClick={()=>setEditar(null)}>Cancelar</button>}</div></form>}
        </section>
        <aside className="design-context">
          <section className="area"><header className="area__head"><h2 className="area__title">Lo que estamos definiendo</h2></header><div className="pq-form"><p>{sesion.idea}</p><table><thead><tr><th>Decisión</th><th>Definición</th></tr></thead><tbody>{Object.entries(CAMPOS_DISENO).map(([id,label])=>{const dato=sesion.requisitos.find(r=>r.campo===id);return <tr key={id}><td>{label}</td><td>{dato?.valor??(dato?.mensajeId?'Pendiente de recomendación':'Por definir')}<button className="design-edit" type="button" disabled={ocupado} aria-label={`Cambiar ${label}`} onClick={()=>{setEditar(id as CampoDiseno);setRespuesta(dato?.valor??'');}}>Cambiar</button></td></tr>;})}</tbody></table><details><summary>Detalles técnicos (opcional)</summary><p className="pq-hint">Los datos desconocidos permanecen pendientes. No se usan voltajes ni cargas del divisor para un GPS o un termostato.</p>{sesion.familia==='divisor'?<><p className="pq-hint">La única familia construible actualmente es el divisor DC con pads VIN/VOUT/GND y contorno fijo de 60 × 8 mm. Para un uso distinto se necesita otro generador. Si ya tienes una ficha técnica del divisor, puedes adjuntarla.</p><DatosDivisor ocupado={ocupado} guardar={datos=>actuar('tecnica',datos)}/></>:<p className="pq-hint">Faltan los bloques y sus modelos eléctricos antes de calcular estos valores.</p>}</details></div></section>
          <section className="area"><header className="area__head"><h2 className="area__title">{sesion.revisionCad?'Revisión construida':'PCB aún no generada'}</h2></header><div className="pq-form"><p className="pq-hint">{sesion.revisionCad?'Los archivos están ligados al plan aprobado. Revisa la geometría y ejecuta las pruebas.':'Aquí aparecerá la PCB real cuando pueda construirse. La conversación y un plan de bloques todavía no son una placa.'}</p>{sesion.revisionCad&&<button className="pq-btn pq-btn--primary" type="button" onClick={()=>setModo('revision')}>Abrir vista 2D y pruebas</button>}</div></section>
        </aside>
        {sesion.plan&&<section className="area design-plan"><header className="area__head"><h2 className="area__title">Arquitectura propuesta · {sesion.plan.familia}</h2><span className={`status-mark status-mark--${sesion.plan.estado==='bloqueado'?'warn':'action'}`}><i/>{sesion.plan.estado==='bloqueado'?'Construcción pendiente':'Requiere aprobación'}</span></header><div className="pq-form"><div className="lab-table-wrap"><table><thead><tr><th>Bloque</th><th>Construcción</th><th>Evidencia</th></tr></thead><tbody>{sesion.plan.bloques.map(b=><tr key={b.id}><td>{b.nombre}</td><td>{b.construible?'Generador disponible':'Sin conectar'}</td><td>{b.fuentes.join(', ')}</td></tr>)}</tbody></table></div>{sesion.plan.bloqueos.length>0&&<div className="pq-alert pq-alert--warn"><div><b>Qué falta para construir</b><ul>{sesion.plan.bloqueos.map((b,i)=><li key={i}>{b}</li>)}</ul></div></div>}<details><summary>Pruebas previstas</summary><ul>{sesion.plan.pruebas.map(p=><li key={p.nombre}><b>{p.nombre}</b> · {p.estado==='not_executed'?'No ejecutada':'Disponible'} — {p.motivo}</li>)}</ul></details><details><summary>Identidad y requisitos del plan</summary><p className="mono">Plan: {sesion.plan.hash}</p><p className="mono">Requisitos: {sesion.plan.requisitosHash}</p></details>{sesion.plan.estado==='propuesto'&&!sesion.revisionCad&&<><label className="lab-confirm"><input type="checkbox" checked={aprobado} onChange={e=>setAprobado(e.target.checked)}/>Apruebo construir esta propuesta en una revisión nueva.</label><button type="button" className="pq-btn pq-btn--primary" disabled={ocupado||!aprobado} onClick={()=>actuar('construir',{planId:sesion.plan!.id,planHash:sesion.plan!.hash,aprobada:true})}>Aprobar y generar PCB</button></>}</div></section>}
        {sesion.fuentes.length>0&&<section className="area design-sources"><header className="area__head"><h2 className="area__title">Conocimiento consultado</h2></header><div className="pq-form">{sesion.fuentes.map(f=><details key={f.id}><summary>{f.titulo}</summary><p className="pq-hint">{f.nivel} · {f.seccion}</p><pre className="pq-pre">{f.extracto}</pre><p className="mono">sha256 {f.sha256}</p>{f.enlaces.filter(u=>/^https:\/\//.test(u)).map(u=><a href={u} key={u} target="_blank" rel="noreferrer">Fuente original</a>)}</details>)}</div></section>}
      </div>}
    </main>}
  </>;
}
