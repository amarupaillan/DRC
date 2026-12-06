'use client';

import { useEffect, useRef, useState } from 'react';
import { construirEscena, type Componente, type Escena3D } from '../../../../plataforma/src/kicad/escena3d';
import { montarMotor, type Motor, type Vista } from './motor';

/** Una placa del repositorio por nombre, o cualquier .kicad_pcb que el usuario abra (se convierte en el navegador). */
export type FuentePlaca = { ref: string; archivo?: undefined } | { archivo: File; ref?: undefined };
type Estado = { tipo: 'cargando' } | { tipo: 'error'; mensaje: string } | { tipo: 'lista'; escena: Escena3D };

async function cargarEscena(fuente: FuentePlaca): Promise<Escena3D> {
  if (fuente.archivo) return construirEscena(await fuente.archivo.text(), fuente.archivo.name);
  const res = await fetch(`/pcbqa/escena3d?ref=${encodeURIComponent(fuente.ref)}`, { cache: 'no-store' });
  const body = await res.json().catch(() => null) as { escena?: Escena3D; error?: string } | null;
  if (!res.ok || !body?.escena) throw new Error(body?.error ?? `No se pudo cargar la escena (${res.status}).`);
  return body.escena;
}

export function VisorPlaca3D({ fuente }: { fuente: FuentePlaca }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const { ref, archivo } = fuente;
  useEffect(() => {
    let vigente = true;
    cargarEscena(archivo ? { archivo } : { ref: ref ?? '' })
      .then((escena) => vigente && setEstado({ tipo: 'lista', escena }))
      .catch((error: unknown) => vigente && setEstado({ tipo: 'error', mensaje: error instanceof Error ? error.message : String(error) }));
    return () => { vigente = false; };
  }, [ref, archivo]);

  if (estado.tipo === 'cargando') return <p className="pq-empty" aria-busy="true">Preparando la vista 3D…</p>;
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
  // Este componente solo se carga en el cliente (dynamic con ssr: false).
  const [webgl] = useState(() => !!document.createElement('canvas').getContext('webgl2'));

  // three.js es un sistema externo: se monta una vez por escena y se libera al salir.
  useEffect(() => {
    if (!caja.current || !webgl) return;
    motor.current = montarMotor(caja.current, escena, setElegido);
    return () => { motor.current?.destruir(); motor.current = null; };
  }, [escena, webgl]);

  if (!webgl) return <p className="pq-empty" role="alert">Este navegador no ofrece WebGL: usa la vista 2D.</p>;

  const cambiarVista = (v: Vista) => { setVista(v); motor.current?.vista(v); };
  return (
    <div className="board-viewer board-viewer--3d">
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
        <div className="board-3d__ficha" aria-live="polite">
          <strong className="mono">{elegido.ref}</strong>
          <span className="mono">{elegido.huella.split(':').pop()}</span>
          <span>Caja {elegido.w.toFixed(1)} × {elegido.h.toFixed(1)} mm · alto estimado {elegido.alto} mm · cara {elegido.lado === 'F' ? 'superior' : 'inferior'}</span>
          <span>Modelo declarado <span className="mono">{elegido.modelo || '—'}</span> · aún sin GLB en la biblioteca</span>
        </div>
      )}
    </div>
  );
}
