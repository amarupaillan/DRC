'use client';

import { useEffect, useState } from 'react';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import { VisorPlaca } from './VisorPlaca';
import { Visor3D } from './placa3d/Visor3D';
import type { InventarioPlaca } from '../../../plataforma/src/kicad/inventario';
import type { Seleccion3D } from './placa3d/Visor3D';
import type { GraficaProducto } from '@/huecos/contexto/inspeccion-producto';

type Estado = { tipo: 'cargando' } | { tipo: 'error'; mensaje: string }
  | { tipo: 'lista'; board: Board; grafica: GraficaProducto | null };

export function VistaRaspberry({ modelo = 'cm4io', nivelesCapas, componentesInventario, ...seleccion }: Seleccion3D & {
  modelo?: 'cm4io' | 'pi4';
  nivelesCapas?: Readonly<Record<string, number>>;
  componentesInventario?: InventarioPlaca['componentes'];
}) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const [modo, setModo] = useState<'2d' | '3d'>('2d');
  useEffect(() => {
    let vigente = true;
    fetch(`/pcbqa/board?model=${modelo}`, { cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => null) as { board?: Board; grafica?: GraficaProducto; error?: string } | null;
        if (!res.ok || !body?.board) throw new Error(body?.error ?? `No se pudo cargar el diseño (${res.status}).`);
        if (vigente) setEstado({ tipo: 'lista', board: body.board, grafica: body.grafica ?? null });
      })
      .catch((error: unknown) => vigente && setEstado({ tipo: 'error', mensaje: error instanceof Error ? error.message : String(error) }));
    return () => { vigente = false; };
  }, [modelo]);

  if (estado.tipo === 'cargando') return <section className="raspberry-preview"><p className="pq-empty" aria-busy="true">Leyendo diseño de referencia CM4 IO…</p></section>;
  if (estado.tipo === 'error') return <section className="raspberry-preview" role="alert"><p className="pq-empty">No se pudo abrir el diseño de Raspberry Pi. {estado.mensaje}</p></section>;

  const { board } = estado;
  return <section className="raspberry-preview" aria-labelledby="rpi-title">
    <div className="visual-panel__head"><div><span className="eyebrow">Referencia pública del repositorio · solo visualización</span><h2 id="rpi-title">{modelo === 'pi4' ? 'Raspberry Pi 4 Model B' : 'Raspberry Pi Compute Module 4 IO'}</h2></div><div className="view-switch" aria-label="Modo de vista">{(['2d', '3d'] as const).map((m) => <button key={m} type="button" className={modo === m ? 'is-active' : undefined} aria-pressed={modo === m} onClick={() => setModo(m)}>{m.toUpperCase()}</button>)}</div></div>
    <div className="board-stage">{modo === '2d'
      ? <VisorPlaca board={board} grafica={estado.grafica} findings={[]} selectedId={null} onSelect={() => {}}
          nivelesCapas={nivelesCapas} componentesInventario={componentesInventario}
          componenteSeleccionado={seleccion.componenteSeleccionado} onComponente={seleccion.onComponente} />
      : <Visor3D fuente={{ ref: modelo }} {...seleccion} />}</div>
    <div className="visual-caption"><span>{modo === '2d' ? 'Geometría leída del archivo KiCad de referencia; no se ejecutó ningún test.' : 'Materiales y texturas desde KiCad. El visor identifica las piezas con geometría estimada y las que usan modelos GLB.'}</span><span className="mono">{board.copperLayers.length} capas · {board.footprints} huellas · {board.tracks.length} segmentos</span></div>
    <div className="raspberry-preview__note"><span className="status-mark status-mark--idle"><i />Sin corrida asociada</span><span>No se muestran errores DRC de otra placa ni se afirma un resultado del motor.</span></div>
  </section>;
}
