'use client';

import { useEffect, useRef, useState } from 'react';
import { construirEscena, type Componente, type Escena3D } from '../../../../plataforma/src/kicad/escena3d';
import { montarMotor, type Biblioteca, type Motor, type Vista } from './motor';
import estilos from './VisorPlaca3D.module.css';

/** Una placa del repositorio por nombre, o cualquier .kicad_pcb que el usuario abra (se convierte en el navegador). */
export type FuentePlaca = { ref: string; archivo?: undefined } | { archivo: File; ref?: undefined };
type Estado = { fuente: File | string; tipo: 'error'; mensaje: string } | { fuente: File | string; tipo: 'lista'; escena: Escena3D };

async function cargarEscena(fuente: FuentePlaca): Promise<Escena3D> {
  if (fuente.archivo) return construirEscena(await fuente.archivo.text(), fuente.archivo.name);
  const res = await fetch(`/pcbqa/escena3d?ref=${encodeURIComponent(fuente.ref)}`, { cache: 'no-store' });
  const body = await res.json().catch(() => null) as { escena?: Escena3D; error?: string } | null;
  if (!res.ok || !body?.escena) throw new Error(body?.error ?? `No se pudo cargar la escena (${res.status}).`);
  return body.escena;
}

export function VisorPlaca3D({ fuente }: { fuente: FuentePlaca }) {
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
  return <Lienzo3D escena={estado.escena} />;
}

function Lienzo3D({ escena }: { escena: Escena3D }) {
  const caja = useRef<HTMLDivElement>(null);
  const motor = useRef<Motor | null>(null);
  const [mascara, setMascara] = useState(true);
  const [componentes, setComponentes] = useState(true);
  const [vista, setVista] = useState<Vista>('iso');
  const [elegido, setElegido] = useState<Componente | null>(null);
  const [biblioteca, setBiblioteca] = useState<Biblioteca | null>(null);
  const [cargandoModelos, setCargandoModelos] = useState(false);
  const [errorModelos, setErrorModelos] = useState('');
  // Este componente solo se carga en el cliente (dynamic con ssr: false).
  const [webgl] = useState(() => {
    const contexto = document.createElement('canvas').getContext('webgl2');
    contexto?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!contexto;
  });

  // three.js es un sistema externo: se monta una vez por escena y se libera al salir.
  useEffect(() => {
    if (!caja.current || !webgl) return;
    motor.current = montarMotor(caja.current, escena, setElegido);
    return () => { motor.current?.destruir(); motor.current = null; };
  }, [escena, webgl]);

  if (!webgl) return <p className="pq-empty" role="alert">Este navegador no ofrece WebGL: usa la vista 2D.</p>;

  const cambiarVista = (v: Vista) => { setVista(v); motor.current?.vista(v); };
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
  return (
    <div className={`board-viewer board-viewer--3d ${estilos.visor}`}>
      <div className="board-controls" aria-label="Controles de vista 3D">
        {(['iso', 'arriba', 'abajo'] as const).map((v) => (
          <button key={v} type="button" aria-pressed={vista === v} className={vista === v ? 'is-active' : undefined} onClick={() => cambiarVista(v)}>
            {v === 'iso' ? '3/4' : v === 'arriba' ? 'Superior' : 'Inferior'}
          </button>
        ))}
      </div>
      <div className="board-layers" aria-label="Capas visibles">
        <label><input type="checkbox" checked={mascara} onChange={() => { setMascara(!mascara); motor.current?.mascara(!mascara); }} /><span>Máscara y serigrafía</span></label>
        <label><input type="checkbox" checked={componentes} onChange={() => { setComponentes(!componentes); motor.current?.componentes(!componentes); }} /><span>Componentes</span></label>
      </div>
      <div ref={caja} className="board-3d" role="img" aria-label={`Vista 3D de ${escena.nombre}: ${escena.componentes.length} componentes. Arrastra para girar, rueda para acercar, clic en un componente para ver su ficha.`} />
      {elegido && (
        <div className={`board-3d__ficha ${estilos.pieza}`} aria-live="polite">
          <strong className="mono" data-componente-id={elegido.id}>{elegido.ref || elegido.huella}</strong>
          <span className="mono">{elegido.huella.split(':').pop()}</span>
          <span>Cara {elegido.lado === 'F' ? 'superior' : 'inferior'}</span>
          {tieneModelo ? <span>Modelo GLB · {biblioteca?.fuente}</span>
            : <span>Geometría estimada · {elegido.w.toFixed(1)} × {elegido.h.toFixed(1)} × {elegido.alto} mm</span>}
          {elegido.modelo && <span>Modelo declarado <span className="mono">{elegido.modelo}</span></span>}
        </div>
      )}
      <details className={`board-3d__ficha ${estilos.biblioteca}`}>
        <summary>{biblioteca ? `Modelos GLB (${biblioteca.ids.size})` : 'Modelos GLB'}</summary>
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
  );
}
