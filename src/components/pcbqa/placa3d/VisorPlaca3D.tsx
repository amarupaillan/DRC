'use client';

import { useEffect, useRef, useState } from 'react';
import { construirEscena, type Componente, type Escena3D } from '../../../../plataforma/src/kicad/escena3d';
import { montarMotor, type Biblioteca, type Motor, type Vista } from './motor';
import { fueraDelContorno, tipoPieza, type TipoPieza } from './despiece';
import estilos from './VisorPlaca3D.module.css';

/** Una placa del repositorio por nombre, o cualquier .kicad_pcb que el usuario abra (se convierte en el navegador). */
export type FuentePlaca = ({ ref: string; archivo?: undefined } | { archivo: File; ref?: undefined }) & { modelosUrl?: string; boardHash?: string };
export type Seleccion3D = {
  componenteSeleccionado?: string | null;
  onComponente?: (id: string | null) => void;
  cara?: 'todas' | 'frente' | 'reverso';
};
type Estado = { fuente: File | string; tipo: 'error'; mensaje: string } | { fuente: File | string; tipo: 'lista'; escena: Escena3D };

async function cargarEscena(fuente: FuentePlaca): Promise<Escena3D> {
  if (fuente.archivo) return construirEscena(await fuente.archivo.text(), fuente.archivo.name);
  const res = await fetch(`/pcbqa/escena3d?ref=${encodeURIComponent(fuente.ref)}`, { cache: 'no-store' });
  const body = await res.json().catch(() => null) as { escena?: Escena3D; error?: string } | null;
  if (!res.ok || !body?.escena) throw new Error(body?.error ?? `No se pudo cargar la escena (${res.status}).`);
  return body.escena;
}

export function VisorPlaca3D({ fuente, ...seleccion }: { fuente: FuentePlaca } & Seleccion3D) {
  const { ref, archivo } = fuente;
  const origen = archivo ?? ref ?? '';
  const [estado, setEstado] = useState<Estado | null>(null);
  useEffect(() => {
    let vigente = true;
    cargarEscena(archivo ? { archivo } : { ref: ref ?? '' })
      .then((escena) => vigente && setEstado({ fuente: origen, tipo: 'lista', escena }))
      .catch((error: unknown) => vigente && setEstado({ fuente: origen, tipo: 'error', mensaje: error instanceof Error ? error.message : String(error) }));
    return () => { vigente = false; };
  }, [ref, archivo, origen]);

  if (!estado || estado.fuente !== origen) return <p className="pq-empty" aria-busy="true">Preparando la vista 3D…</p>;
  if (estado.tipo === 'error') return <p className="pq-empty" role="alert">No se pudo armar la vista 3D. {estado.mensaje}</p>;
  // `pi4-<sha256>` es una copia de demo: usa los modelos de la Pi 4. La pieza movida no calza con su modelo y se dibuja estimada.
  const pi4 = ref === 'pi4' || !!ref?.startsWith('pi4-');
  const modelosUrl = fuente.modelosUrl ?? (pi4 ? '/pcbqa-modelos/pi4-rev-1.4.glb' : ref === 'cm4io' || ref === 'cm5io' ? `/pcbqa/modelos?ref=${ref}` : undefined);
  const realistaInicial = !!modelosUrl;
  return <Lienzo3D key={ref ?? estado.escena.nombre} escena={estado.escena} pi4={pi4} realistaInicial={realistaInicial} modelosUrl={modelosUrl} boardHash={fuente.boardHash} {...seleccion} />;
}

function Lienzo3D({ escena, pi4, realistaInicial, modelosUrl, boardHash, componenteSeleccionado, onComponente, cara }: { escena: Escena3D; pi4: boolean; realistaInicial: boolean; modelosUrl?: string; boardHash?: string } & Seleccion3D) {
  const caja = useRef<HTMLDivElement>(null);
  const motor = useRef<Motor | null>(null);
  const [acabadoElegido, setAcabadoElegido] = useState<boolean | null>(null);
  const realista = acabadoElegido ?? realistaInicial;
  const [mascara, setMascara] = useState(true);
  const [componentes, setComponentes] = useState(true);
  const [vistaLocal, setVistaLocal] = useState<{ cara: typeof cara; vista: Vista } | null>(null);
  const vista: Vista = vistaLocal && vistaLocal.cara === cara ? vistaLocal.vista : cara === 'frente' ? 'arriba' : cara === 'reverso' ? 'abajo' : 'iso';
  const [elegidoLocal, setElegidoLocal] = useState<Componente | null>(null);
  const emitir = useRef(onComponente);
  const vistaAplicada = useRef<Vista>('iso');
  const elegido = componenteSeleccionado === undefined
    ? elegidoLocal
    : escena.componentes.find((componente) => componente.id === componenteSeleccionado) ?? null;
  const [biblioteca, setBiblioteca] = useState<Biblioteca | null>(null);
  const [cargandoModelos, setCargandoModelos] = useState(!!modelosUrl);
  const [errorModelos, setErrorModelos] = useState('');
  const [aislar, setAislar] = useState(false);
  const [ocultas, setOcultas] = useState<ReadonlySet<string>>(() => new Set());
  const [tipo, setTipo] = useState<TipoPieza | ''>('');
  const [separacion, setSeparacion] = useState(0);
  const [corte, setCorte] = useState(0);
  const [mostrarFuera, setMostrarFuera] = useState(false);
  const elegidaFuera = !!elegido && fueraDelContorno(elegido, escena.bbox);
  const verFuera = mostrarFuera || elegidaFuera;
  const solo = aislar ? elegido?.id ?? null : null;
  // Este componente solo se carga en el cliente (dynamic con ssr: false).
  const [webgl] = useState(() => {
    const contexto = document.createElement('canvas').getContext('webgl2');
    contexto?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!contexto;
  });

  // three.js es un sistema externo: se monta una vez por escena y se libera al salir.
  useEffect(() => { emitir.current = onComponente; }, [onComponente]);

  useEffect(() => {
    if (!caja.current || !webgl) return;
    vistaAplicada.current = 'iso';
    const actual = motor.current = montarMotor(caja.current, escena, (componente) => {
      setElegidoLocal(componente);
      if (!componente) setAislar(false);
      emitir.current?.(componente?.id ?? null);
    }, { modoDespiece: pi4, realista: realistaInicial });
    const solicitud = new AbortController();
    if (modelosUrl) {
      fetch(modelosUrl, { signal: solicitud.signal })
        .then(async (res) => {
          if (!res.ok) {
            const detalle = await res.json().catch(() => null);
            throw new Error(detalle?.error ?? 'No se pudieron cargar las bibliotecas. La vista muestra las piezas estimadas.');
          }
          if (boardHash && res.headers.get('X-PCBQA-Board-Hash') !== boardHash) throw new Error('Los modelos no corresponden a esta revisión de la placa.');
          const archivo = new File([await res.blob()], 'bibliotecas-kicad.glb', { type: 'model/gltf-binary' });
          return solicitud.signal.aborted ? null : actual.modelos(archivo);
        })
        .then((resultado) => { if (!solicitud.signal.aborted) setBiblioteca(resultado); })
        .catch((error: unknown) => {
          if (!solicitud.signal.aborted) setErrorModelos(error instanceof Error ? error.message : String(error));
        })
        .finally(() => { if (!solicitud.signal.aborted) setCargandoModelos(false); });
    }
    return () => { solicitud.abort(); actual.destruir(); motor.current = null; };
  }, [escena, webgl, pi4, realistaInicial, modelosUrl, boardHash]);
  useEffect(() => {
    if (componenteSeleccionado !== undefined) motor.current?.seleccionar(componenteSeleccionado);
  }, [escena, componenteSeleccionado]);
  useEffect(() => {
    if (vistaAplicada.current === vista) return;
    vistaAplicada.current = vista;
    motor.current?.vista(vista);
  }, [escena, vista]);
  useEffect(() => {
    if (pi4) motor.current?.despiece({ solo, tipo, ocultas, separacion: separacion / 100, corte: corte / 100, mostrarFuera: verFuera });
  }, [escena, pi4, solo, tipo, ocultas, separacion, corte, verFuera]);

  if (!webgl) return <p className="pq-empty" role="alert">Este navegador no ofrece WebGL: usa la vista 2D.</p>;

  const cambiarVista = (v: Vista) => {
    setVistaLocal({ cara, vista: v });
    vistaAplicada.current = v;
    motor.current?.vista(v);
  };
  const cargarModelos = async (archivo: File | null) => {
    const actual = motor.current;
    if (!actual) return;
    setCargandoModelos(true);
    setErrorModelos('');
    try {
      const resultado = await actual.modelos(archivo);
      if (motor.current === actual) setBiblioteca(resultado);
    } catch (error) {
      if (motor.current === actual) setErrorModelos(error instanceof Error ? error.message : String(error));
    } finally {
      if (motor.current === actual) setCargandoModelos(false);
    }
  };
  const tieneModelo = elegido && biblioteca?.ids.has(elegido.id);
  const elegirPieza = (id: string) => {
    const pieza = escena.componentes.find((c) => c.id === id) ?? null;
    setElegidoLocal(pieza);
    if (!pieza || ocultas.has(pieza.id)) setAislar(false);
    motor.current?.seleccionar(pieza?.id ?? null);
    onComponente?.(pieza?.id ?? null);
  };
  const sinUbicar = pi4 ? escena.componentes.filter((c) => fueraDelContorno(c, escena.bbox)).length : 0;
  const lista = escena.componentes.filter((c) => (!tipo || tipoPieza(c) === tipo) && (verFuera || !fueraDelContorno(c, escena.bbox)))
    .sort((a, b) => a.ref.localeCompare(b.ref, undefined, { numeric: true }));
  const piezaOculta = elegido ? ocultas.has(elegido.id) : false;
  return (
    <div className={pi4 ? estilos.despiece : estilos.sinDespiece}>
    {pi4 && <div className={estilos.herramientas} role="group" aria-label="Despiece 3D">
      <label>Tipo<select aria-label="Tipo" value={tipo} onChange={(e) => {
        const valor = e.target.value as TipoPieza | '';
        setTipo(valor);
        if (elegido && valor && tipoPieza(elegido) !== valor) elegirPieza('');
      }}>
        <option value="">Todos</option><option value="conectores">Conectores</option><option value="chips">Chips</option>
        <option value="pasivos">Pasivos</option><option value="otros">Otros</option>
      </select></label>
      <label>Pieza<select aria-label="Pieza" value={elegido?.id ?? ''} onChange={(e) => elegirPieza(e.target.value)}>
        <option value="">Elegir pieza</option>
        {lista.map((c) => <option key={c.id} value={c.id}>{c.ref || c.huella}{ocultas.has(c.id) ? ' · oculta' : ''}{fueraDelContorno(c, escena.bbox) ? ' · sin ubicar' : ''}</option>)}
      </select></label>
      <button type="button" aria-pressed={!!solo} disabled={!elegido || piezaOculta} onClick={() => setAislar(!solo)}>Aislar</button>
      <button type="button" disabled={!elegido} onClick={() => {
        if (!elegido) return;
        const nuevas = new Set(ocultas);
        if (piezaOculta) nuevas.delete(elegido.id);
        else { nuevas.add(elegido.id); setAislar(false); }
        setOcultas(nuevas);
      }}>{piezaOculta ? 'Mostrar pieza' : 'Ocultar pieza'}</button>
      <label>Separación<input type="range" min={0} max={100} value={separacion} aria-valuetext={`${separacion} %`} onChange={(e) => setSeparacion(e.target.valueAsNumber)} /></label>
      <label>Corte<input type="range" min={0} max={100} value={corte} aria-valuetext={`${corte} %`} onChange={(e) => setCorte(e.target.valueAsNumber)} /></label>
      {sinUbicar > 0 && <label><input type="checkbox" checked={verFuera} onChange={(e) => {
        setMostrarFuera(e.target.checked);
        if (!e.target.checked && elegidaFuera) elegirPieza('');
      }} /> Sin ubicación en placa ({sinUbicar})</label>}
      <button type="button" onClick={() => {
        setAislar(false); setOcultas(new Set()); setTipo(''); setSeparacion(0); setCorte(0); setMostrarFuera(false); elegirPieza('');
      }}>Restablecer despiece</button>
    </div>}
    <div className={`board-viewer board-viewer--3d ${estilos.visor}`}>
      <div className="board-controls" aria-label="Controles de vista 3D">
        {(['iso', 'arriba', 'abajo'] as const).map((v) => (
          <button key={v} type="button" aria-pressed={vista === v} className={vista === v ? 'is-active' : undefined} onClick={() => cambiarVista(v)}>
            {v === 'iso' ? '3/4' : v === 'arriba' ? 'Superior' : 'Inferior'}
          </button>
        ))}
      </div>
      <div className="board-layers" aria-label="Apariencia 3D">
        <label title="Reflejos y desgaste superficial simulado">
          <input type="checkbox" checked={realista} onChange={(evento) => {
            setAcabadoElegido(evento.target.checked);
            motor.current?.acabado(evento.target.checked);
          }} />
          <span>Acabado realista</span>
        </label>
        <label><input type="checkbox" checked={mascara} onChange={() => { setMascara(!mascara); motor.current?.mascara(!mascara); }} /><span>Máscara y serigrafía</span></label>
        <label><input type="checkbox" checked={componentes} onChange={() => { setComponentes(!componentes); motor.current?.componentes(!componentes); }} /><span>Componentes</span></label>
      </div>
      <div ref={caja} className="board-3d" role="img" aria-label={`Vista 3D de ${escena.nombre}: ${escena.componentes.length} componentes. Arrastra para girar, rueda para acercar, clic en un componente para ver su ficha.`} />
      {elegido && (
        <div className={`board-3d__ficha ${estilos.pieza}`} aria-live="polite">
          <strong className="mono" data-componente-id={elegido.id}>{elegido.ref || elegido.huella}</strong>
          <span className="mono">{elegido.huella.split(':').pop()}</span>
          <span>Cara {elegido.lado === 'F' ? 'superior' : 'inferior'}</span>
          {pi4 && elegidaFuera && <span>Huella fuera del contorno de referencia.</span>}
          {biblioteca?.estimados.has(elegido.id) ? <span>Modelo de referencia · Innerscene</span>
            : tieneModelo ? <span>Modelo GLB · {biblioteca?.fuente}</span>
            : <span>Geometría estimada · {elegido.w.toFixed(1)} × {elegido.h.toFixed(1)} × {elegido.alto} mm</span>}
          {elegido.modelo && <span>Modelo declarado <span className="mono">{elegido.modelo}</span></span>}
        </div>
      )}
      {componenteSeleccionado && !elegido && (
        <p className="board-3d__ficha" role="status">La pieza seleccionada no tiene geometría 3D en esta revisión.</p>
      )}
      <details className={`board-3d__ficha ${estilos.biblioteca}`}>
        <summary>{cargandoModelos ? 'Cargando bibliotecas KiCad…' : biblioteca ? `Biblioteca KiCad · ${biblioteca.ids.size}/${escena.componentes.length} modelos` : 'Modelos 3D · geometría estimada'}</summary>
        <label>
          Modelos GLB de KiCad{' '}
          <input type="file" accept=".glb,model/gltf-binary" disabled={cargandoModelos} onChange={(event) => {
            const archivo = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (archivo) void cargarModelos(archivo);
          }} />
        </label>
        <div role="status">
          {cargandoModelos ? 'Cargando modelos…' : biblioteca
            ? `${biblioteca.ids.size} de ${escena.componentes.length} piezas con GLB · ${biblioteca.fuente}`
            : 'Geometría estimada por huella'}
        </div>
        {biblioteca && <button type="button" disabled={cargandoModelos} onClick={() => void cargarModelos(null)}>Quitar modelos GLB</button>}
        {errorModelos && <p role="alert">{errorModelos}</p>}
        {escena.avisos.length > 0 && <span>{escena.avisos.join(' ')}</span>}
      </details>
    </div>
    </div>
  );
}
