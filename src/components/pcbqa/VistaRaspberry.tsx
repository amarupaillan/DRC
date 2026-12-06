'use client';

import { useEffect, useState } from 'react';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import { VisorPlaca } from './VisorPlaca';
import { Visor3D } from './placa3d/Visor3D';

type Estado = { tipo: 'cargando' } | { tipo: 'error'; mensaje: string } | { tipo: 'lista'; board: Board };

export function VistaRaspberry() {
  const [modelo, setModelo] = useState('pi4');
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
  const [modo, setModo] = useState<'2d' | '3d'>('2d');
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
    <div className="visual-panel__head"><div><span className="eyebrow">Referencia pública del repositorio · solo visualización</span><h2 id="rpi-title">{titulo}</h2></div><div className="view-switch" aria-label="Modo de vista">{(['2d', '3d'] as const).map((m) => <button key={m} type="button" className={modo === m ? 'is-active' : undefined} aria-pressed={modo === m} onClick={() => setModo(m)}>{m.toUpperCase()}</button>)}</div></div>
    <div className="board-stage">{modo === '2d' ? <VisorPlaca board={board} findings={[]} selectedId={null} onSelect={() => {}} /> : <Visor3D fuente={{ ref: modelo }} />}</div>
    <div className="visual-caption"><span>{modelo === 'pi4' && modo === '3d' && 'Contorno aproximado de 85 x 56 mm. '}{modo === '2d' ? 'Geometría leída del archivo KiCad de referencia; no se ejecutó ningún test.' : 'Caras pintadas desde el archivo KiCad. Componentes como cajas con alto estimado por tipo: faltan sus modelos 3D.'}</span><span className="mono">{board.copperLayers.length} capas · {board.footprints} huellas · {board.tracks.length} segmentos</span></div>
    <div className="raspberry-preview__note"><span className="status-mark status-mark--idle"><i />Sin corrida asociada</span><span>No se muestran errores DRC de otra placa ni se afirma un resultado del motor.</span></div>
  </section>;
}
