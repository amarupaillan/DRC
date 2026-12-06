'use client';

import { useEffect, useState } from 'react';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import { VisorPlaca } from './VisorPlaca';

type Estado = { tipo: 'cargando' } | { tipo: 'error'; mensaje: string } | { tipo: 'lista'; board: Board };

export function VistaRaspberry() {
  const [modelo, setModelo] = useState('cm4io');
  return <section className="raspberry-preview">
    <label className="run-picker"><span>Modelo de referencia</span>
      <select className="pq-input mono" value={modelo} onChange={(event) => setModelo(event.target.value)}>
        <option value="cm4io">Raspberry Pi CM4 IO</option>
        <option value="pi4">Raspberry Pi 4 Model B · rev. 1.4</option>
      </select>
    </label>
    <VistaModelo key={modelo} modelo={modelo} />
  </section>;
}

function VistaModelo({ modelo }: { modelo: string }) {
  const titulo = modelo === 'pi4' ? 'Raspberry Pi 4 Model B · rev. 1.4' : 'Raspberry Pi Compute Module 4 IO';
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  useEffect(() => {
    let vigente = true;
    fetch(`/pcbqa/board?model=${modelo}`, { cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => null) as { board?: Board; error?: string } | null;
        if (!res.ok || !body?.board) throw new Error(body?.error ?? `No se pudo cargar el diseño (${res.status}).`);
        if (vigente) setEstado({ tipo: 'lista', board: body.board });
      })
      .catch((error: unknown) => vigente && setEstado({ tipo: 'error', mensaje: error instanceof Error ? error.message : String(error) }));
    return () => { vigente = false; };
  }, [modelo]);

  if (estado.tipo === 'cargando') return <section className="raspberry-preview"><p className="pq-empty" aria-busy="true">Leyendo diseño de referencia…</p></section>;
  if (estado.tipo === 'error') return <section className="raspberry-preview" role="alert"><p className="pq-empty">No se pudo abrir el diseño de Raspberry Pi. {estado.mensaje}</p></section>;

  const { board } = estado;
  return <section className="raspberry-preview" aria-labelledby="rpi-title">
    <div className="visual-panel__head"><div><span className="eyebrow">Referencia pública del repositorio · solo visualización</span><h2 id="rpi-title">{titulo}</h2></div><div className="view-switch" aria-label="Modo de vista"><button type="button" className="is-active" aria-pressed="true">2D</button><button type="button" disabled title="El render 3D aún no está conectado">3D <span>no disponible</span></button></div></div>
    <div className="board-stage"><VisorPlaca board={board} findings={[]} selectedId={null} onSelect={() => {}} /></div>
    <div className="visual-caption"><span>Geometría leída del archivo KiCad de referencia; no se ejecutó ningún test.</span><span className="mono">{board.copperLayers.length} capas · {board.footprints} huellas · {board.tracks.length} segmentos</span></div>
    <div className="raspberry-preview__note"><span className="status-mark status-mark--idle"><i />Sin corrida asociada</span><span>No se muestran errores DRC de otra placa ni se afirma un resultado del motor.</span></div>
  </section>;
}
