'use client';
import { useEffect, useState } from 'react';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import type { PcbQaFinding } from '@/contracts/pcbqa';
import { EJEMPLO_LAB, FASES_LAB, type EstadoLab, type FaseLabId, type RevisionLab } from '@/huecos/contexto/laboratorio';
import { VisorPlaca } from './VisorPlaca';
import './panel.css';
import './laboratorio.css';

const API = '/api/agente/laboratorio';
const NOMBRES: Record<FaseLabId, string> = { requisitos: 'Idea y PCB', tecnica: 'ERC · DRC', electrica: 'Eléctrica DC', esfuerzo: 'Carga y tolerancias', propuesta: 'Propuesta', comparacion: 'Comparación', retroalimentacion: 'Retroalimentación' };
const ESTADOS: Record<EstadoLab, { texto: string; clase: string }> = { not_executed: { texto: 'No ejecutada', clase: 'idle' }, completed: { texto: 'Completada', clase: 'ok' }, findings: { texto: 'Con hallazgos', clase: 'bad' }, tool_error: { texto: 'Error de herramienta', clase: 'bad' }, pending_approval: { texto: 'Requiere aprobación', clase: 'warn' } };
type Detalle = { revision: RevisionLab; board: Board | null; findings: PcbQaFinding[] };
const objeto = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const num = (v: unknown, digits = 4) => typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('es-CL', { maximumFractionDigits: digits }) : 'no medido';
const rango = (v: unknown, unidad: string) => Array.isArray(v) ? `${num(v[0])}–${num(v[1])} ${unidad}` : 'no medido';
const enlace = (id: string, archivo: string) => `${API}?id=${encodeURIComponent(id)}&archivo=${archivo}`;
const valorOpcional = (value: string, fallback: number) => value.trim() === '' ? fallback : Number(value);

function Estado({ estado }: { estado: EstadoLab }) { const s = ESTADOS[estado]; return <span className={`status-mark status-mark--${s.clase}`}><i />{s.texto}</span>; }
async function respuesta(res: Response) {
  const body = await res.json(); if (!res.ok) throw Error(body.error ?? `HTTP ${res.status}`); return body;
}

export function Laboratorio({ revisionInicial }: { revisionInicial?: string } = {}) {
  const [lista, setLista] = useState<RevisionLab[]>([]);
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [fase, setFase] = useState<FaseLabId>('requisitos');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const idea = EJEMPLO_LAB.idea;
  const [superiores, setSuperiores] = useState('1000, 1000, 2000');
  const [inferior, setInferior] = useState('4000');
  const [vinMin, setVinMin] = useState('3.2'), [vinMax, setVinMax] = useState('3.4');
  const [voutMin, setVoutMin] = useState('1.52'), [voutMax, setVoutMax] = useState('1.73');
  const [cargaMin, setCargaMin] = useState('100000'), [cargaMax, setCargaMax] = useState('1000000');
  const [estresMin, setEstresMin] = useState('10000'), [estresMax, setEstresMax] = useState('20000');
  const [potencia, setPotencia] = useState('50');
  const [confirmado, setConfirmado] = useState(false);

  useEffect(() => { let vivo = true; fetch(API, { cache: 'no-store' }).then(respuesta).then((d: { revisiones: RevisionLab[] }) => { if (vivo) setLista(d.revisiones); }).catch((e: Error) => { if (vivo) setError(e.message); }); return () => { vivo = false; }; }, []);
  useEffect(() => { if(!revisionInicial)return;let vivo=true;
    fetch(`${API}?id=${encodeURIComponent(revisionInicial)}`,{cache:'no-store'}).then(respuesta).then((d:Detalle)=>{if(vivo){setDetalle(d);setSelectedId(null);setFase('requisitos');}}).catch((e:Error)=>{if(vivo)setError(e.message);});return()=>{vivo=false;};
  },[revisionInicial]);

  const aceptar = (d: Detalle) => { setDetalle(d); setSelectedId(null); setLista((actual) => [d.revision, ...actual.filter((r) => r.id !== d.revision.id)]); };
  async function cargar(id: string) {
    setOcupado('cargar'); setError('');
    try { aceptar(await fetch(`${API}?id=${id}`, { cache: 'no-store' }).then(respuesta)); setFase('requisitos'); }
    catch (e) { setError((e as Error).message); } finally { setOcupado(null); }
  }
  async function post(body: Record<string, unknown>): Promise<Detalle> {
    const d = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(105000) }).then(respuesta);
    aceptar(d); return d;
  }
  async function crear(event: React.FormEvent) {
    event.preventDefault(); setOcupado('crear'); setError(''); setFase('requisitos');
    try {
      await post({ accion: 'crear', modo: 'ejemplo_divisor', idea, confirmarSupuestos: confirmado,
        ficha: { ...EJEMPLO_LAB.ficha,
          superiores_ohm: superiores.trim() === '' ? EJEMPLO_LAB.ficha.superiores_ohm : superiores.split(',').map((v) => Number(v.trim())),
          inferior_ohm: valorOpcional(inferior, EJEMPLO_LAB.ficha.inferior_ohm),
          vin_V: [valorOpcional(vinMin, EJEMPLO_LAB.ficha.vin_V[0]), valorOpcional(vinMax, EJEMPLO_LAB.ficha.vin_V[1])],
          salida_V: [valorOpcional(voutMin, EJEMPLO_LAB.ficha.salida_V[0]), valorOpcional(voutMax, EJEMPLO_LAB.ficha.salida_V[1])],
          carga_ohm: [valorOpcional(cargaMin, EJEMPLO_LAB.ficha.carga_ohm[0]), valorOpcional(cargaMax, EJEMPLO_LAB.ficha.carga_ohm[1])],
          potencia_max_W: valorOpcional(potencia, EJEMPLO_LAB.ficha.potencia_max_W * 1000) / 1000 },
        cargaEsfuerzo: [valorOpcional(estresMin, EJEMPLO_LAB.cargaEsfuerzo[0]), valorOpcional(estresMax, EJEMPLO_LAB.cargaEsfuerzo[1])] });
    } catch (e) { setError((e as Error).message); } finally { setOcupado(null); }
  }
  async function actuar(accion: FaseLabId | 'aplicar') {
    if (!detalle) return;
    setOcupado(accion); setError('');
    try {
      await post({ accion, id: detalle.revision.id, ...(accion === 'aplicar' ? { propuestaId: detalle.revision.propuesta?.id, aprobada: true } : {}) });
      setFase(accion === 'aplicar' ? 'requisitos' : accion);
    } catch (e) { setError((e as Error).message); } finally { setOcupado(null); }
  }
  async function ejecutarPruebas() {
    if (!detalle) return;
    setError(''); let actual = detalle.revision;
    try {
      for (const id of ['tecnica', 'electrica', 'esfuerzo'] as const) {
        if (actual.fases[id].estado !== 'not_executed') continue;
        setOcupado(id); setFase(id);
        actual = (await post({ accion: id, id: actual.id })).revision;
        if (actual.fases[id].estado === 'tool_error') break;
      }
    } catch (e) { setError((e as Error).message); } finally { setOcupado(null); }
  }
  const r = detalle?.revision;
  const actual = r?.fases[fase];
  const datos = actual?.datos ?? {};
  const componentesCad = Array.isArray(objeto(datos.consistencia).componentes) ? (objeto(datos.consistencia).componentes as unknown[]).map(objeto) : [];
  const modelo = objeto(datos.modelo);
  const motores = objeto(datos.motores);
  const motoresTecnicos = objeto(r?.fases.tecnica.datos.motores);
  const replicas = Array.isArray(datos.replicas) ? datos.replicas.map(objeto) : [];
  const mediciones = Array.isArray(datos.medidas) ? datos.medidas.map(objeto) : [];
  const totalPotencia = Array.isArray(modelo.cotas_potencia_W) && modelo.cotas_potencia_W.length ? Math.max(...modelo.cotas_potencia_W.filter((v): v is number => typeof v === 'number')) : null;
  const pendientes = !!r && (['tecnica', 'electrica', 'esfuerzo'] as const).some((id) => r.fases[id].estado === 'not_executed');
  const necesarias: Partial<Record<FaseLabId, FaseLabId[]>> = { electrica: ['tecnica'], esfuerzo: ['tecnica', 'electrica'], propuesta: ['tecnica', 'electrica', 'esfuerzo'], comparacion: ['tecnica', 'electrica', 'esfuerzo'] };
  const faltanAnteriores = !!r && (necesarias[fase] ?? []).some((id) => !['completed', 'findings'].includes(r.fases[id].estado));
  const input = (label: string, value: string, set: (v: string) => void) => <label className="pq-field"><span>{label}</span><input className="pq-input mono" inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} /></label>;

  return <main className="pq-page lab-page">
    <div className="workbench__context"><div><span className="eyebrow">Diseño y factibilidad · familia de referencia</span><h1>{r ? 'Divisor DC · revisión de trabajo' : 'De una idea a una PCB medible'}</h1><p>Esquema y placa KiCad reales · pruebas separadas · cambios revisados</p></div>
      <div className="lab-revision-picker"><label className="pq-field"><span>Revisión activa</span><select className="pq-input mono" disabled={!!ocupado} value={r?.id ?? ''} onChange={(e) => e.target.value && cargar(e.target.value)}><option value="">Nueva idea</option>{lista.map((v) => <option key={v.id} value={v.id}>{v.padre ? 'Variante' : 'Base'} · {v.id.slice(0, 8)}</option>)}</select></label><button type="button" className="pq-btn" disabled={!!ocupado} onClick={() => { setDetalle(null); setFase('requisitos'); setError(''); }}>Nueva idea</button></div>
    </div>
    <div className="sample-banner"><span className="sample-banner__pip" /><span><b>Diseño de ejemplo · motores reales.</b> Generador acotado a un divisor resistivo. Traducción general desde texto y agente LLM: sin conectar.</span></div>
    {error && <div className="pq-alert pq-alert--bad" role="alert">{error}</div>}
    <nav className="phase-strip lab-phases" aria-label="Fases de diseño y factibilidad">{FASES_LAB.map((id, i) => <button key={id} type="button" className={`phase${fase === id ? ' is-active' : ''}`} aria-current={fase === id ? 'step' : undefined} onClick={() => setFase(id)}><span className="phase__top"><span className="phase__number">{String(i + 1).padStart(2, '0')}</span>{ocupado === id ? <span className="status-mark status-mark--action"><i />Esperando motor</span> : <Estado estado={r?.fases[id].estado ?? 'not_executed'} />}</span><strong>{NOMBRES[id]}</strong></button>)}</nav>

    {!r ? <form className="lab-idea-form area" onSubmit={crear}><header className="area__head"><h2 className="area__title">Idea y requisitos confirmados</h2><span className="mono">VIN → divisor → VOUT</span></header><div className="pq-form">
      <p>{idea}</p>
      <p className="pq-hint">Modo ejemplo: solo genera un divisor DC. Para describir otro dispositivo, vuelve a «Diseñar desde una idea».</p>
      <p className="pq-hint">Puedes continuar sin completar voltajes ni cargas. Se usará la configuración del ejemplo; todavía no la decide una IA a partir de tu idea.</p>
      <details className="lab-advanced"><summary>Ajustes técnicos (opcional)</summary>
        <p className="pq-hint">Los valores vienen preparados. Cambia solo los que conozcas; si dejas un campo vacío, se usará su valor del ejemplo.</p>
        <h3>Voltajes y cargas</h3>
        <div className="lab-form-grid">{input('Entrada mínima · V', vinMin, setVinMin)}{input('Entrada máxima · V', vinMax, setVinMax)}{input('Salida mínima requerida · V', voutMin, setVoutMin)}{input('Salida máxima requerida · V', voutMax, setVoutMax)}{input('Carga nominal mínima · Ω', cargaMin, setCargaMin)}{input('Carga nominal máxima · Ω', cargaMax, setCargaMax)}{input('Carga de esfuerzo mínima · Ω', estresMin, setEstresMin)}{input('Carga de esfuerzo máxima · Ω', estresMax, setEstresMax)}</div>
        <h3>Componentes y supuestos del ejemplo</h3>
        <div className="lab-form-grid">{input('Resistores superiores · Ω, separados por coma', superiores, setSuperiores)}{input('Resistor inferior · Ω', inferior, setInferior)}{input('Potencia máxima por resistor · mW', potencia, setPotencia)}</div>
        <p className="pq-hint">Contorno fijo de <span className="mono">60 × 8 mm</span>, dos capas, tres pads VIN/VOUT/GND, resistores 0805 ideales y tolerancia <span className="mono">±1 %</span>. Catálogo exploratorio: <span className="mono">100, 200, 400, 1000, 2000, 4000 Ω</span>. Sin MPN ni disponibilidad comprobados.</p>
      </details>
      <label className="lab-confirm"><input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} />Acepto usar la configuración de ejemplo y los ajustes que haya cambiado.</label>
      <div className="pq-actions"><button type="submit" className="pq-btn pq-btn--primary" disabled={!confirmado || !!ocupado}>{ocupado === 'crear' ? 'Generando archivos KiCad…' : 'Crear PCB y verla en 2D'}</button><span className="pq-hint">Primero se construye; las pruebas se ejecutan después.</span></div>
    </div></form> : <>
      <div className="lab-toolbar"><span className="mono">{r.padre ? `Variante de ${r.padre.slice(0, 8)}` : 'Revisión base'} · {r.id.slice(0, 8)}</span><span className="mono lab-hash">sha256 {r.boardHash ?? 'sin placa'}</span><button className="pq-btn pq-btn--primary" type="button" disabled={!!ocupado || !r.boardHash || !pendientes} onClick={ejecutarPruebas}>{ocupado ? 'Esperando resultado…' : pendientes ? 'Ejecutar pruebas pendientes' : 'Pruebas registradas'}</button></div>
      <div className="lab-workspace"><section className="visual-panel"><header className="visual-panel__head"><div><span className="eyebrow">Geometría de la revisión seleccionada</span><h2>Placa del divisor DC</h2></div><div className="view-switch"><button type="button" className="is-active" aria-pressed="true">2D</button><button type="button" disabled title="No hay render 3D conectado">3D · sin conectar</button></div></header><div className="board-stage lab-board"><VisorPlaca key={r.id} board={detalle.board} findings={detalle.findings} selectedId={selectedId} onSelect={setSelectedId} selectedNet={fase === 'esfuerzo' || fase === 'electrica' ? '/VOUT' : null} showReferences /></div><div className="visual-caption"><span>KiCad real · geometría del archivo con el hash mostrado.</span><a href={enlace(r.id, 'placa')}>Descargar PCB</a><a href={enlace(r.id, 'esquema')}>Esquema</a></div>{(fase === 'esfuerzo' || fase === 'electrica') && <p className="lab-note">La selección azul señala la red VOUT medida por el ensayo. Sus posiciones vienen del archivo; no es un marcador DRC.</p>}</section>

      <section className="finding-panel lab-context" aria-live="polite"><header className="finding-panel__head"><h2>{NOMBRES[fase]}</h2>{actual && <Estado estado={actual.estado} />}</header><div className="lab-context-body"><p>{actual?.detalle}</p>
        {Array.isArray(datos.incidencias) && datos.incidencias.map((x, i) => <div className="pq-alert pq-alert--bad" key={i}><span>{String(objeto(x).criterio)}<small className="mono"> · {String(objeto(x).fuente)}</small></span></div>)}
        {fase === 'requisitos' && <><p>{r.idea}</p>{!r.diseno && r.idea!==EJEMPLO_LAB.idea && <div className="pq-alert pq-alert--warn">Registro anterior: esta placa es un divisor de ejemplo y no implementa el producto descrito.</div>}<dl className="lab-kv"><div><dt>Entrada declarada</dt><dd>{rango(r.ficha.vin_V, 'V')}</dd></div><div><dt>Salida requerida</dt><dd>{rango(r.ficha.salida_V, 'V')}</dd></div><div><dt>Resistencias superiores</dt><dd>{r.ficha.superiores_ohm.join(' + ')} Ω</dd></div><div><dt>Resistencia inferior</dt><dd>{num(r.ficha.inferior_ohm)} Ω</dd></div></dl><a href={enlace(r.id, 'ficha')}>Ficha de requisitos</a></>}
        {fase === 'tecnica' && <>{actual?.fecha && <div className="lab-table-wrap"><table><thead><tr><th>Motor</th><th>Resultado literal</th><th>Entradas</th></tr></thead><tbody>{Object.entries(motores).map(([name, m]) => <tr key={name}><th scope="row">{name}</th><td className="mono">{String(objeto(m).estado ?? 'no medido')}</td><td className="mono">{num(objeto(m).cantidad, 0)}</td></tr>)}</tbody></table></div>}{detalle.findings.map((f) => <button type="button" key={f.findingId} className={`finding-row${selectedId === f.findingId ? ' is-selected' : ''}`} onClick={() => setSelectedId(f.findingId)}><strong className="mono">{f.ruleCode}</strong><span>{f.message}</span><small className="mono">{f.evidence.jsonPointer}{!f.location && ' · sin coordenadas PCB'}</small></button>)}<p className="pq-hint">ERC y DRC comprueban reglas declaradas; no establecen funcionamiento eléctrico.</p>{actual?.fecha && <div className="pq-actions"><a href={enlace(r.id, 'erc')}>Reporte ERC</a><a href={enlace(r.id, 'drc')}>Reporte DRC</a></div>}</>}
        {fase === 'requisitos' && componentesCad.length > 0 && <details><summary>Componentes leídos del CAD</summary><div className="lab-table-wrap"><table><thead><tr><th>Referencia</th><th>Valor</th><th>Huella</th></tr></thead><tbody>{componentesCad.map(c=><tr key={String(c.referencia)}><td className="mono">{String(c.referencia)}</td><td className="mono">{String(c.valor)}</td><td className="mono">{String(c.huella)}</td></tr>)}</tbody></table></div><a href={enlace(r.id, 'consistencia')}>Evidencia de consistencia</a> · <a href={enlace(r.id, 'manifiesto')}>Manifiesto de archivos</a></details>}
        {(fase === 'electrica' || fase === 'esfuerzo') && actual?.fecha && <><dl className="lab-kv"><div><dt>Salida · cotas analíticas</dt><dd>{rango(modelo.salida_V, 'V')}</dd></div><div><dt>Límite requerido</dt><dd>{rango(r.ficha.salida_V, 'V')}</dd></div><div><dt>Máxima cota por resistor</dt><dd>{totalPotencia === null ? 'no medido' : `${num(totalPotencia * 1000)} mW`}</dd></div><div><dt>Límite por resistor</dt><dd>{num(r.ficha.potencia_max_W * 1000)} mW</dd></div></dl><div className="lab-table-wrap"><table><thead><tr><th>Punto ngspice</th><th>VOUT · V</th></tr></thead><tbody>{mediciones.map((m) => <tr key={String(m.caso)}><td>{String(m.caso)}</td><td className="mono">{num(m.salida_V, 6)}</td></tr>)}</tbody></table></div>{replicas.length > 0 && <div className="lab-table-wrap"><table><thead><tr><th>Monte Carlo</th><th>Cumplen / muestras</th><th>Fracción</th></tr></thead><tbody>{replicas.map((x) => <tr key={String(x.semilla)}><td className="mono">{String(x.semilla)}</td><td className="mono">{num(x.pasan, 0)} / {num(x.muestras, 0)}</td><td className="mono">{typeof x.fraccion_cumple === 'number' ? `${num(x.fraccion_cumple * 100, 2)} %` : 'no medido'}</td></tr>)}</tbody></table></div>}<p className="pq-hint">{String(datos.supuestos ?? 'Modelo resistivo DC; tres puntos contrastados con la netlist de KiCad.')}</p><a href={enlace(r.id, fase === 'electrica' ? 'dc' : 'esfuerzo')}>Evidencia de esta fase</a></>}
        {fase === 'propuesta' && r.propuesta && <><p>{r.propuesta.texto}</p><dl className="lab-kv"><div><dt>Superiores propuestos</dt><dd>{r.propuesta.ficha.superiores_ohm.join(' + ')} Ω</dd></div><div><dt>Inferior propuesto</dt><dd>{num(r.propuesta.ficha.inferior_ohm)} Ω</dd></div></dl><p className="pq-hint">Receta determinista preparada desde el contexto. Todavía no se ha medido esta variante. Conserva límites y reglas.</p><details><summary>Paquete del hueco 5</summary><pre className="pq-pre">{JSON.stringify(r.propuesta.paquete, null, 2)}</pre></details><button type="button" className="pq-btn pq-btn--primary" disabled={!!ocupado} onClick={() => actuar('aplicar')}>Aprobar y construir otra revisión</button></>}
        {fase === 'comparacion' && actual?.fecha && <><p>{datos.requisitoCargaResuelto === true ? 'La variante satisface el requisito de carga que falló en la base, dentro del alcance simulado.' : 'No se ha demostrado que esta variante resuelva el requisito de carga.'}</p><div className="lab-table-wrap"><table><thead><tr><th>Bajo la misma carga</th><th>Base</th><th>Variante</th></tr></thead><tbody><tr><td>VOUT · V</td><td className="mono">{rango(objeto(datos.antes).salida_V, '')}</td><td className="mono">{rango(objeto(datos.despues).salida_V, '')}</td></tr></tbody></table></div><p className="pq-hint">La reducción de impedancia aumenta consumo y disipación: revisar las cotas de potencia de ambas revisiones. Los cambios de reglas impiden contar una mejora. La comparación conserva diferencias de componentes y pines.</p><a href={enlace(r.id, 'comparacion')}>Comparación completa</a></>}
        {fase === 'retroalimentacion' && actual?.fecha && <><p>El registro liga la decisión con ambas revisiones y su evidencia. La memoria de ejemplo usa como estado un requisito de carga pendiente o resuelto; no mide fiabilidad física.</p><a href={enlace(r.id, 'feedback')}>Registro de retroalimentación</a></>}
        {(['tecnica', 'electrica', 'esfuerzo', 'propuesta', 'comparacion'] as FaseLabId[]).includes(fase) && actual?.estado === 'not_executed' && <><button type="button" className="pq-btn pq-btn--primary" disabled={!!ocupado || faltanAnteriores || (fase === 'comparacion' && !r.padre)} onClick={() => actuar(fase)}>{fase === 'propuesta' ? 'Preparar propuesta revisable' : fase === 'comparacion' ? 'Comparar y registrar resultado' : `Ejecutar ${NOMBRES[fase]}`}</button>{faltanAnteriores && <p className="pq-hint">Ejecuta las fases anteriores para habilitar esta acción.</p>}{fase === 'comparacion' && !r.padre && <p className="pq-hint">La comparación se ejecuta desde una variante aprobada, después de medirla.</p>}</>}
        {actual?.estado === 'tool_error' && <p className="pq-hint">Este intento conserva su error y evidencia. Crea otra revisión para repetirlo con la configuración corregida.</p>}
        {fase === 'retroalimentacion' && actual?.estado === 'not_executed' && <p className="pq-hint">Se registra después de comparar una variante medida con su base.</p>}
        <details><summary>Datos y limitaciones de esta fase</summary><pre className="pq-pre">{JSON.stringify(datos, null, 2)}</pre></details>
      </div></section>
      <section className="activity-panel"><header className="activity-panel__head"><h2>Actividad observada</h2><span className="activity-label">local</span></header><ol className="activity-list">{r.actividad.map((event, i) => <li className="activity-item" key={`${event.fecha}-${i}`}><span className="activity-node" /><div><b>{event.texto}</b><time>{new Date(event.fecha).toLocaleTimeString('es-CL')}</time></div><span className="activity-origin">{event.origen}</span></li>)}</ol></section>
      <section className="coverage-panel"><header className="coverage-panel__head"><h2>Alcance y pendientes</h2></header><ul><li>Primer encendido, fabricación, montaje, EMC y certificación.</li><li>Transitorios, temperatura, piezas reales, MPN y derating.</li></ul>{Array.isArray(r.fases.tecnica.datos.notChecked) && <><p className="lab-note">Fuera del alcance de ERC/DRC; otras fases pueden aportar simulaciones específicas:</p><ul>{r.fases.tecnica.datos.notChecked.map((x, i) => <li key={i}>{String(x)}</li>)}</ul></>}{Object.entries(motoresTecnicos).filter(([, m]) => Array.isArray(objeto(m).omitidos)).map(([motor, m]) => <p className="lab-note" key={motor}><b>{motor.toUpperCase()} · controles ignorados:</b> <span className="mono">{(objeto(m).omitidos as unknown[]).map(String).join(', ') || 'ninguno reportado'}</span></p>)}<p className="lab-note">Los reportes originales conservan el alcance de cada motor. Sin entradas no significa aprobado.</p></section>
      </div>
    </>}
  </main>;
}
