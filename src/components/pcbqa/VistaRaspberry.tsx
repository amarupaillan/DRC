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

export function VistaRaspberry({ referencia = 'cm4io', revision, nivelesCapas, componentesInventario, ...seleccion }: Seleccion3D & {
  referencia?: 'pi4' | 'cm4io';
  /** sha256 de una copia de demo de la Pi 4, creada por /pcbqa/demo-pi4. */
  revision?: string;
  nivelesCapas?: Readonly<Record<string, number>>;
  componentesInventario?: InventarioPlaca['componentes'];
}) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const esPi4 = referencia === 'pi4';
  const [modo, setModo] = useState<'2d' | '3d'>(esPi4 ? '3d' : '2d');
  useEffect(() => {
    let vigente = true;
    fetch(`/pcbqa/board?model=${referencia}${revision ? `&revision=${revision}` : ''}`, { cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => null) as { board?: Board; grafica?: GraficaProducto; error?: string } | null;
        if (!res.ok || !body?.board) throw new Error(body?.error ?? `No se pudo cargar el diseño (${res.status}).`);
        if (vigente) setEstado({ tipo: 'lista', board: body.board, grafica: body.grafica ?? null });
      })
      .catch((error: unknown) => vigente && setEstado({ tipo: 'error', mensaje: error instanceof Error ? error.message : String(error) }));
    return () => { vigente = false; };
  }, [referencia, revision]);

  if (estado.tipo === 'cargando') return <section className="raspberry-preview"><p className="pq-empty" aria-busy="true">Leyendo diseño de referencia…</p></section>;
  if (estado.tipo === 'error') return <section className="raspberry-preview" role="alert"><p className="pq-empty">No se pudo abrir el diseño de Raspberry Pi. {estado.mensaje}</p></section>;

  const { board } = estado;
  return <section className="raspberry-preview" aria-labelledby="rpi-title">
    <div className="visual-panel__head"><div><span className="eyebrow">{esPi4 ? 'Reconstrucción pública de dpetzel' : 'Referencia pública del repositorio'}</span><h2 id="rpi-title">{esPi4 ? 'Raspberry Pi 4 Model B · rev. 1.4' : 'Raspberry Pi Compute Module 4 IO'}</h2>{revision && <span>Copia de demo <span className="mono">{revision.slice(0, 8)}</span> · DRC no ejecutado · <a href="/pcbqa?placa=pi4">Ver original</a></span>}</div><div className="view-switch" aria-label="Modo de vista">{(['2d', '3d'] as const).map((m) => <button key={m} type="button" className={modo === m ? 'is-active' : undefined} aria-pressed={modo === m} onClick={() => setModo(m)}>{m.toUpperCase()}</button>)}</div></div>
    <div className="board-stage">{modo === '2d'
      ? <VisorPlaca board={board} grafica={estado.grafica} findings={[]} selectedId={null} onSelect={() => {}}
          nivelesCapas={nivelesCapas} componentesInventario={componentesInventario}
          componenteSeleccionado={seleccion.componenteSeleccionado} onComponente={seleccion.onComponente} />
      : <Visor3D fuente={{ ref: revision ? `pi4-${revision}` : referencia }} {...seleccion} />}</div>
    <div className="visual-caption"><span>{esPi4 ? 'Contorno aproximado de 85 × 56 mm.' : modo === '3d' ? 'Texturas KiCad. La ficha indica la fuente de cada forma 3D.' : 'Geometría del archivo de referencia.'}</span><span className="mono">{board.copperLayers.length} capas · {board.footprints} huellas · {board.tracks.length} segmentos</span></div>
    <div className="raspberry-preview__note"><span className="status-mark status-mark--idle"><i />Sin corrida asociada</span><span>No se muestran errores DRC de otra placa ni se afirma un resultado del motor.</span></div>
  </section>;
}
