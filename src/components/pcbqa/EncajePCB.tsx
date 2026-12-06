'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Aprendizaje, EntradaEncaje, EstadoEncaje, MedicionEncaje, RespuestaEncaje } from '@/server/encaje-aprendizaje/tipos';
import { FondoVivo } from './FondoVivo';
import { NavegacionPCB } from './NavegacionPCB';
import { OrdenEnsayosPCB } from './OrdenEnsayosPCB';
import { COTA_VACIA, leerAlturas, leerCota, leerEspacios, type AlturaFormulario, type CotaFormulario, type EspacioFormulario } from './encaje-formulario';
import './panel.css';
import './estudio.css';
import './biblioteca.css';
import './encaje.css';

const CAMPOS = [
  ['ancho', 'Ancho interior de carcasa'], ['alto', 'Largo interior de carcasa'],
  ['alturaInterior', 'Altura interior disponible'], ['espesorPlaca', 'Espesor de PCB con tolerancia'],
  ['toleranciaFabricacion', 'Tolerancia de contorno (± por dimensión)'], ['holgura', 'Holgura mínima por lado'],
] as const;
type Campo = typeof CAMPOS[number][0];
const ESTADOS: Record<EstadoEncaje, { texto: string; clase: string }> = {
  dentro_limites_declarados: { texto: 'Dentro de límites declarados', clase: 'ok' },
  fuera_limites: { texto: 'Fuera de límites', clase: 'bad' },
  no_medido: { texto: 'Comprobación incompleta', clase: 'warn' },
};
const alturaVacia = (): AlturaFormulario => ({ ...COTA_VACIA, referencias: '', lado: 'superior' });
const espacioVacio = (): EspacioFormulario => ({ ...COTA_VACIA, id: '', lado: 'superior', tipo: 'cable' });
const numero = (valor: number | null) => valor === null ? 'No medido' : `${valor.toLocaleString('es-CL', { maximumFractionDigits: 6 })} mm`;

async function leerRespuesta(respuesta: Response): Promise<RespuestaEncaje> {
  const datos = await respuesta.json();
  if (!respuesta.ok) throw Error(datos.error ?? `La medición no respondió (${respuesta.status}).`);
  if (!datos.cad?.boardHash || !Array.isArray(datos.historial) && !datos.medicion) throw Error('La respuesta no identifica una medición CAD.');
  return { ...datos, historial: datos.historial ?? [] };
}

function CotaCampos({ valor, cambiar, nombre }: { valor: CotaFormulario; cambiar: (valor: CotaFormulario) => void; nombre: string }) {
  return <div className="fit-interval"><label><span>Mínimo · mm</span><input aria-label={`${nombre}: mínimo en mm`} className="mono" inputMode="decimal" value={valor.min} placeholder="Desconocido" onChange={e => cambiar({ ...valor, min: e.target.value })} /></label><label><span>Máximo · mm</span><input aria-label={`${nombre}: máximo en mm`} className="mono" inputMode="decimal" value={valor.max} placeholder="Desconocido" onChange={e => cambiar({ ...valor, max: e.target.value })} /></label><label className="fit-interval__source"><span>Fuente o requisito con versión</span><input aria-label={`${nombre}: fuente`} value={valor.fuente} maxLength={500} placeholder="Plano, hoja de datos o requisito de montaje" onChange={e => cambiar({ ...valor, fuente: e.target.value })} /></label></div>;
}

function Estado({ estado }: { estado: EstadoEncaje }) { const e = ESTADOS[estado]; return <span className={`status-mark status-mark--${e.clase}`}><i />{e.texto}</span>; }

function AprendizajeMedido({ aprendizaje }: { aprendizaje: Aprendizaje }) {
  const habilitado = aprendizaje.estado === 'habilitado';
  return <section className="dx-card fit-learning" aria-labelledby="aprendizaje-titulo"><header><span className="eyebrow">Aprendizaje entre revisiones</span><h2 id="aprendizaje-titulo">¿La regresión mejora el orden de los ensayos?</h2><span className={`status-mark status-mark--${habilitado ? 'ok' : 'warn'}`}><i />{habilitado ? 'Regresión habilitada para ordenar ensayos' : aprendizaje.estado === 'insuficiente_datos' ? 'Datos independientes insuficientes' : 'La regresión no supera la referencia'}</span></header>
    <p>{aprendizaje.motivo}</p><dl className="fit-measures"><div><dt>Placas independientes</dt><dd className="mono">{aprendizaje.grupos}</dd></div><div><dt>Observaciones</dt><dd className="mono">{aprendizaje.observaciones}</dd></div><div><dt>MAE · regresión</dt><dd className="mono">{aprendizaje.maeModelo === null ? 'No medido' : `${aprendizaje.maeModelo.toLocaleString('es-CL', { maximumFractionDigits: 4 })} entradas`}</dd></div><div><dt>MAE · mejor heurística</dt><dd className="mono">{aprendizaje.maeHeuristica === null ? 'No medido' : `${aprendizaje.maeHeuristica.toLocaleString('es-CL', { maximumFractionDigits: 4 })} entradas`}</dd></div></dl>
    <p>El objetivo estimado es la cantidad de hallazgos DRC no excluidos. El error se evalúa con placas separadas del entrenamiento; las hijas de una misma placa permanecen juntas. La predicción no comprueba encaje ni funcionamiento.</p>
    <details><summary>Grupos de evaluación y alcance</summary><p>Referencia por media: <span className="mono">{aprendizaje.reproducibilidad.maeMedia === null ? 'No medido' : `${aprendizaje.reproducibilidad.maeMedia.toLocaleString('es-CL', { maximumFractionDigits: 4 })} entradas`}</span>. Referencia por complejidad: <span className="mono">{aprendizaje.reproducibilidad.maeComplejidad === null ? 'No medido' : `${aprendizaje.reproducibilidad.maeComplejidad.toLocaleString('es-CL', { maximumFractionDigits: 4 })} entradas`}</span>.</p><p className="mono fit-hash">Dataset SHA {aprendizaje.reproducibilidad.datasetHash}</p><p>Entrenamiento: <span className="mono">{aprendizaje.entrenamientoGrupos.join(', ') || 'Sin grupos'}</span></p><p>Validación: <span className="mono">{aprendizaje.validacionGrupos.join(', ') || 'Sin grupos'}</span></p><ul>{aprendizaje.notChecked.map((p, i) => <li key={i}>{p}</li>)}</ul></details>
  </section>;
}

function Resultado({ medicion }: { medicion: MedicionEncaje }) {
  return <section className="dx-card fit-result" aria-labelledby="resultado-encaje"><header><span className="eyebrow">Resultado con fuentes</span><h2 id="resultado-encaje" tabIndex={-1}>Encaje de esta revisión</h2>{medicion.isSampleData && <span className="status-mark status-mark--warn"><i />Medición con datos de ejemplo</span>}<Estado estado={medicion.estado} /><p>Alcance: contorno rectangular y altura declarada; consulta los pendientes.</p><p className="mono fit-hash">SHA {medicion.boardHash}</p><p className="mono">{new Date(medicion.creada).toLocaleString('es-CL')}</p></header>
    <div className="fit-table"><table><thead><tr><th>Comprobación</th><th>Resultado</th><th>Medido / exigido</th><th>Margen</th><th>Evidencia</th></tr></thead><tbody>{medicion.comprobaciones.map(c => <tr key={c.id}><th>{c.id}</th><td><Estado estado={c.estado} /></td><td className="mono">{numero(c.medidoMm)}<br /><span className="fit-muted">Límite: {numero(c.limiteMm)}</span></td><td className="mono">{numero(c.margenMm)}</td><td>{c.detalle}<details><summary>Fuentes</summary><ul>{c.fuentes.map((f, i) => <li key={i}>{f}</li>)}</ul></details></td></tr>)}</tbody></table></div>
    {medicion.faltantes.length > 0 && <div className="fit-coverage"><b>Datos pendientes</b><ul>{medicion.faltantes.map((f, i) => <li key={i}>{f}</li>)}</ul></div>}
    <div className="fit-coverage"><b>Qué no se comprobó</b><ul>{medicion.notChecked.map((f, i) => <li key={i}>{f}</li>)}</ul></div>
    <details className="fit-evidence"><summary>Registro completo e identidad</summary><p className="mono">{medicion.id}</p><pre>{JSON.stringify(medicion, null, 2)}</pre></details>
  </section>;
}

export function EncajePCB({ runId, productoId }: { runId?: string; productoId?: string }) {
  const [datos, setDatos] = useState<RespuestaEncaje | null>(null), [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false), [resultado, setResultado] = useState<MedicionEncaje | null>(null);
  const [cotas, setCotas] = useState<Partial<Record<Campo, CotaFormulario>>>({});
  const [alturas, setAlturas] = useState<AlturaFormulario[]>([alturaVacia()]);
  const [espacios, setEspacios] = useState<EspacioFormulario[]>([espacioVacio()]);
  const [rotacion, setRotacion] = useState<0 | 90>(0), [completo, setCompleto] = useState(false), [fuenteEspacios, setFuenteEspacios] = useState('');
  const enCurso = useRef(false);
  const seleccion = runId ? { runId } : { productoId };
  const consulta = runId ? `runId=${encodeURIComponent(runId)}` : `productoId=${encodeURIComponent(productoId ?? '')}`;
  const volver = runId ? `/pcbqa?revision=${encodeURIComponent(runId)}` : `/pcbqa/crear?producto=${encodeURIComponent(productoId ?? '')}`;
  useEffect(() => {
    const control = new AbortController();
    fetch(`/api/pcbqa/encaje?${consulta}`, { cache: 'no-store', signal: control.signal }).then(leerRespuesta).then(d => { setDatos(d); setResultado(d.historial[0] ?? null); }).catch(e => { if (!control.signal.aborted) setError((e as Error).message); });
    return () => control.abort();
  }, [consulta]);
  async function medir() {
    if (!datos || enCurso.current) return;
    setError('');
    try {
      const envolvente = Object.fromEntries(CAMPOS.map(([campo, nombre]) => [campo, leerCota(cotas[campo] ?? COTA_VACIA, nombre)]).filter(([, valor]) => valor !== undefined));
      const entrada: EntradaEncaje = { accion: 'medir', ...seleccion, boardHash: datos.cad.boardHash, envolvente, rotacion, alturas: leerAlturas(alturas, datos.cad.referencias, datos.cad.lados), espacios: leerEspacios(espacios), ...(completo ? { declaracionEspacios: { completo: true, fuente: fuenteEspacios.trim() } } : {}) };
      if (completo && fuenteEspacios.trim().length < 3) throw Error('La declaración de espacios completos necesita una fuente de montaje.');
      enCurso.current = true; setOcupado(true);
      const d = await fetch('/api/pcbqa/encaje', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entrada), signal: AbortSignal.timeout(120000) }).then(leerRespuesta);
      if (d.cad.boardHash !== datos.cad.boardHash || d.medicion?.boardHash !== datos.cad.boardHash) throw Error('El hash del resultado no coincide con la revisión abierta.');
      setDatos({ ...d, historial: d.medicion ? [d.medicion, ...datos.historial.filter(m => m.id !== d.medicion!.id)] : datos.historial });
      setResultado(d.medicion ?? null);
      requestAnimationFrame(() => document.getElementById('resultado-encaje')?.focus());
    } catch (e) { setError((e as Error).name === 'TimeoutError' ? 'La medición agotó la espera. Consulta el historial antes de repetir.' : (e as Error).message); }
    finally { enCurso.current = false; setOcupado(false); }
  }
  function cargarFicha(m: MedicionEncaje) {
    const convertir = (c: { min: number; max: number; unidad: 'mm' | 'cm'; fuente: string }): CotaFormulario => ({ min: String(c.min * (c.unidad === 'cm' ? 10 : 1)), max: String(c.max * (c.unidad === 'cm' ? 10 : 1)), fuente: c.fuente });
    setCotas(Object.fromEntries(Object.entries(m.entrada.envolvente).map(([k, c]) => [k, convertir(c)])));
    setAlturas(m.entrada.alturas.length ? m.entrada.alturas.map(a => ({ ...convertir(a.altura), referencias: a.referencia, lado: a.lado })) : [alturaVacia()]);
    setEspacios(m.entrada.espacios.length ? m.entrada.espacios.map(e => ({ ...convertir(e.altura), id: e.id, tipo: e.tipo, lado: e.lado })) : [espacioVacio()]);
    setRotacion(m.entrada.rotacion); setCompleto(!!m.entrada.declaracionEspacios); setFuenteEspacios(m.entrada.declaracionEspacios?.fuente ?? '');
    document.getElementById('ficha-encaje')?.focus();
  }
  return <div className="dx dx-library fit-page"><FondoVivo /><header className="dx-top"><Link href="/" className="dx-marca">DRC</Link><span className="dx-separador">/</span><span className="dx-seccion">Encaje</span><NavegacionPCB activa="revision" /><span className="dx-top__producto mono">CAD → límites → evidencia</span></header><main className="library-main fit-main">
    <div className="library-heading"><div><span className="eyebrow">Restricciones mecánicas</span><h1>Las medidas también cuentan.</h1><p>Compara el CAD exacto con la carcasa, los componentes y el montaje declarados.</p></div><Link className="dx-btn dx-btn--glass dx-btn--sm" href={volver}><span className="dx-btn__label">Volver a esta PCB</span></Link></div>
    {error && <p className="library-feedback" role="alert">{error}</p>}
    {!datos ? <section className="dx-card fit-empty" aria-busy={!error}><p role="status">{error ? 'No hay una medición disponible. La revisión no se ha sustituido por otra.' : 'Midiendo el archivo exacto con KiCad…'}</p><p className="mono">{runId ?? productoId}</p></section> : <>
      <section className="dx-card fit-cad"><header><span className="eyebrow">Medición del archivo CAD</span><h2>La revisión que se está comprobando</h2>{datos.cad.isSampleData && <span className="status-mark status-mark--warn"><i />Datos de ejemplo</span>}</header><dl className="fit-measures"><div><dt>Ancho del contorno</dt><dd className="mono">{numero(datos.cad.anchoMm)}</dd></div><div><dt>Largo del contorno</dt><dd className="mono">{numero(datos.cad.altoMm)}</dd></div><div><dt>Espesor nominal CAD</dt><dd className="mono">{numero(datos.cad.espesorMm)}</dd></div><div><dt>Huellas</dt><dd className="mono">{datos.cad.referencias.length}</dd></div></dl><p className="fit-hash mono">SHA {datos.cad.boardHash}</p><p className="fit-muted">{datos.cad.fuente} · KiCad {datos.cad.version}</p><p>Una caja 3D del visor no acredita la altura real de una pieza. Añade las cotas y sus fuentes debajo.</p><details><summary>Referencias que deben tener altura declarada</summary><p className="mono">{datos.cad.referencias.map(r => `${r} (${datos.cad.lados[r]})`).join(', ') || 'Sin huellas en este CAD.'}</p></details></section>
      <form className="dx-card fit-form" onSubmit={e => { e.preventDefault(); void medir(); }} aria-busy={ocupado}><fieldset disabled={ocupado}><header><span className="eyebrow">Ficha de montaje · unidades mm</span><h2 id="ficha-encaje" tabIndex={-1}>Define los límites y su origen.</h2><p>Deja un intervalo vacío cuando no lo conozcas. Si una cota es exacta, escribe el mismo valor en mínimo y máximo. Las tolerancias y holguras requieren una fuente, incluso si son cero.</p></header>
        <div className="fit-cotas">{CAMPOS.map(([campo, nombre]) => <section key={campo}><h3>{nombre}</h3><CotaCampos nombre={nombre} valor={cotas[campo] ?? COTA_VACIA} cambiar={v => setCotas(c => ({ ...c, [campo]: v }))} /></section>)}</div>
        <label className="fit-select"><span>Orientación de la PCB en la carcasa</span><select className="mono" value={rotacion} onChange={e => setRotacion(Number(e.target.value) as 0 | 90)}><option value={0}>0° · ancho con ancho</option><option value={90}>90° · intercambiar ancho y largo</option></select></label>
        <section className="fit-parts"><h3>Alturas de componentes</h3><p>Puedes agrupar referencias que compartan altura y fuente. Cada lado se conserva como declaración; consulta las referencias del CAD para elegirlo.</p>{alturas.map((f, i) => <div className="fit-row" key={i}><div className="fit-row__identity"><label><span>Referencias CAD, separadas por coma</span><input className="mono" value={f.referencias} placeholder="U1, C1" onChange={e => setAlturas(a => a.map((v, j) => j === i ? { ...v, referencias: e.target.value } : v))} /></label><label><span>Lado de montaje</span><select value={f.lado} onChange={e => setAlturas(a => a.map((v, j) => j === i ? { ...v, lado: e.target.value as AlturaFormulario['lado'] } : v))}><option value="superior">Superior</option><option value="inferior">Inferior</option></select></label><button className="dx-btn dx-btn--ghost dx-btn--sm" type="button" onClick={() => setAlturas(a => a.filter((_, j) => j !== i))}><span className="dx-btn__label">Quitar grupo</span></button></div><CotaCampos nombre={`Altura grupo ${i + 1}`} valor={f} cambiar={v => setAlturas(a => a.map((f, j) => j === i ? { ...f, ...v } : f))} /></div>)}<button className="dx-btn dx-btn--glass dx-btn--sm" type="button" onClick={() => setAlturas(a => [...a, alturaVacia()])}><span className="dx-btn__label">Añadir grupo de componentes</span></button></section>
        <section className="fit-parts"><h3>Conectores y cables del montaje</h3><p>Declara la altura total que necesita cada conjunto, incluido su acceso. El espacio lateral y el radio de curvatura siguen fuera de esta comprobación rectangular.</p>{espacios.map((f, i) => <div className="fit-row" key={i}><div className="fit-row__identity"><label><span>Nombre del conjunto</span><input value={f.id} maxLength={80} placeholder="Flex de cámara montado" onChange={e => setEspacios(a => a.map((v, j) => j === i ? { ...v, id: e.target.value } : v))} /></label><label><span>Tipo</span><select value={f.tipo} onChange={e => setEspacios(a => a.map((v, j) => j === i ? { ...v, tipo: e.target.value as EspacioFormulario['tipo'] } : v))}><option value="cable">Cable</option><option value="conector">Conector</option></select></label><label><span>Lado</span><select value={f.lado} onChange={e => setEspacios(a => a.map((v, j) => j === i ? { ...v, lado: e.target.value as EspacioFormulario['lado'] } : v))}><option value="superior">Superior</option><option value="inferior">Inferior</option></select></label><button className="dx-btn dx-btn--ghost dx-btn--sm" type="button" onClick={() => setEspacios(a => a.filter((_, j) => j !== i))}><span className="dx-btn__label">Quitar espacio</span></button></div><CotaCampos nombre={`Espacio de montaje ${i + 1}`} valor={f} cambiar={v => setEspacios(a => a.map((f, j) => j === i ? { ...f, ...v } : f))} /></div>)}<button className="dx-btn dx-btn--glass dx-btn--sm" type="button" onClick={() => setEspacios(a => [...a, espacioVacio()])}><span className="dx-btn__label">Añadir conector o cable</span></button><label className="fit-confirm"><input type="checkbox" checked={completo} onChange={e => setCompleto(e.target.checked)} /><span>He declarado todos los conectores y cables que ocupan altura en este montaje, o mi montaje no los requiere.</span></label>{completo && <label className="fit-source"><span>Fuente de la declaración de montaje completo</span><input maxLength={500} value={fuenteEspacios} onChange={e => setFuenteEspacios(e.target.value)} placeholder="Plano de montaje y revisión" /></label>}</section>
        <footer><p>La medición guarda esta ficha y sus resultados con el hash de la PCB. El original permanece intacto.</p><button type="submit" className="dx-btn dx-btn--primary" disabled={ocupado}><span className="dx-btn__label">{ocupado ? 'Midiendo y comparando límites…' : 'Medir y registrar encaje'}</span></button></footer>
      </fieldset></form>
      {resultado && <Resultado medicion={resultado} />}
      {datos.historial.length > 0 && <section className="dx-card fit-history"><h2>Mediciones conservadas</h2><p>Son mediciones de esta revisión exacta; cambiar una ficha crea un registro nuevo.</p>{datos.historial.map(m => <div key={m.id}><span className="mono">{new Date(m.creada).toLocaleString('es-CL')}</span><Estado estado={m.estado} /><button className="dx-btn dx-btn--ghost dx-btn--sm" disabled={ocupado} type="button" onClick={() => setResultado(m)}><span className="dx-btn__label">Ver resultado</span></button><button className="dx-btn dx-btn--ghost dx-btn--sm" disabled={ocupado} type="button" onClick={() => cargarFicha(m)}><span className="dx-btn__label">Reutilizar ficha</span></button></div>)}</section>}
      <AprendizajeMedido aprendizaje={datos.aprendizaje} /><OrdenEnsayosPCB />
    </>}
  </main></div>;
}
