'use client';

import { useEffect, useRef, useState } from 'react';
import { etiquetasComponentesPCB } from './etiquetas-componentes';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import type { InventarioPlaca } from '../../../plataforma/src/kicad/inventario';
import type { PcbQaFinding } from '@/contracts/pcbqa';
import type { GraficaProducto } from '@/huecos/contexto/inspeccion-producto';

const COLOR_CAPA: Record<string, string> = {
  'F.Cu': 'var(--cu-f)', 'B.Cu': 'var(--cu-b)',
  'In1.Cu': 'var(--cu-in1)', 'In2.Cu': 'var(--cu-in2)',
  'In3.Cu': 'var(--cu-in3)', 'In4.Cu': 'var(--cu-in4)',
};

export function VisorPlaca({
  board, findings, selectedId, onSelect, nivelesCapas, componentesInventario, componenteSeleccionado, onComponente,
  selectedNet = null, showReferences = true, grafica, focusPoint,
}: {
  board: Board | null;
  findings: PcbQaFinding[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  nivelesCapas?: Readonly<Record<string, number>>;
  componentesInventario?: InventarioPlaca['componentes'];
  componenteSeleccionado?: string | null;
  onComponente?: (id: string) => void;
  selectedNet?: string | null;
  showReferences?: boolean;
  grafica?: GraficaProducto | null;
  focusPoint?: { id: string; x: number; y: number; label: string } | null;
}) {
  const [opcionReferencias, setOpcionReferencias] = useState<boolean | null>(null);
  const mostrarReferencias = opcionReferencias ?? showReferences;
  const [mostrarValores, setMostrarValores] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pantalla, setPantalla] = useState({ ancho: 800, alto: 500 });
  useEffect(() => {
    const svg = svgRef.current; if (!svg) return;
    const observer = new ResizeObserver(([entry]) => { const { width, height } = entry.contentRect; if (width > 0 && height > 0) setPantalla({ ancho: width, alto: height }); });
    observer.observe(svg); return () => observer.disconnect();
  }, [board]);
  const [capasVisibles, setCapasVisibles] = useState<string[] | null>(null);
  // El zoom vuelve a su valor inicial cuando cambia el hallazgo elegido (patrón de prop previa, sin efecto).
  const ZOOM_HALLAZGO = 2.5;
  const focoId = componenteSeleccionado ?? selectedId ?? focusPoint?.id ?? null;
  const zoomInicial = focoId ? ZOOM_HALLAZGO : 1;
  const [zoomPor, setZoomPor] = useState({ id: focoId, z: zoomInicial });
  const zoom = zoomPor.id === focoId ? zoomPor.z : zoomInicial;
  const setZoom = (f: number | ((z: number) => number)) => setZoomPor({ id: focoId, z: typeof f === 'function' ? f(zoom) : f });
  if (!board) return (
    <div className="workbench__no-board">
      <span className="workbench__no-board-mark" aria-hidden="true">PCB</span>
      <strong>Vista 2D no conectada para esta corrida</strong>
      <span>La corrida no expone la geometría de su archivo KiCad. No se dibuja una placa estimada.</span>
    </div>
  );

  const [x0, y0, x1, y1] = board.bbox;
  const pad = Math.max((x1 - x0) * 0.07, (y1 - y0) * 0.07, 2);
  const fullW = Math.max(x1 - x0, 1) + pad * 2;
  const fullH = Math.max(y1 - y0, 1) + pad * 2;
  const selected = componentesInventario?.find((componente) => componente.id === componenteSeleccionado)
    ?? findings.find((f) => f.findingId === selectedId && f.location)?.location ?? focusPoint;
  const centerX = selected?.x ?? (x0 + x1) / 2;
  const centerY = selected?.y ?? (y0 + y1) / 2;
  const viewW = fullW / zoom, viewH = fullH / zoom;
  const viewBox = `${centerX - viewW / 2} ${centerY - viewH / 2} ${viewW} ${viewH}`;
  const marker = Math.max(Math.min(x1 - x0, y1 - y0) * 0.017, 0.7);
  const at = findings.filter((f) => f.location);
  const visible = new Set(capasVisibles ?? board.copperLayers);
  const nivel = (capa: string) => nivelesCapas ? nivelesCapas[capa] ?? 1 : Number(visible.has(capa));
  const nivelMulticapa = (nombres: string[]) => nombres.reduce((maximo, capa) => Math.max(maximo, nivel(capa)), 0);
  const huellasVisibles = componentesInventario?.filter(({ capa }) => !capa || nivel(capa) > 0) ?? [];
  const etiquetas = etiquetasComponentesPCB(board, componentesInventario, grafica).filter(e => !e.capa || nivel(e.capa) > 0);
  const tamanoTexto = 12 * Math.max(viewW / pantalla.ancho, viewH / pantalla.alto);
  const etiquetaSeleccionada = etiquetas.find(e => e.id === componenteSeleccionado);
  const huellaEnTeclado = huellasVisibles.find(({ id }) => id === componenteSeleccionado) ?? huellasVisibles[0];
  const netSelected = (net: string) => selectedNet !== null && net.replace(/^\//, '') === selectedNet.replace(/^\//, '');
  const toggleLayer = (layer: string) => setCapasVisibles((current) => {
    const next = new Set(current ?? board.copperLayers);
    if (next.has(layer)) next.delete(layer); else next.add(layer);
    return board.copperLayers.filter((name) => next.has(name));
  });

  return (
    <div className="board-viewer">
      <div className="board-controls" aria-label="Controles de vista 2D">
        <button type="button" onClick={() => setZoom((z) => Math.min(z * 1.5, 12))} aria-label="Acercar">+</button>
        <button type="button" onClick={() => setZoom((z) => Math.max(z / 1.5, 1))} aria-label="Alejar">−</button>
        <button type="button" onClick={() => setZoom(1)}>Encuadrar</button>
        <span className="mono">{Math.round(zoom * 100)}%</span>
        <label><input type="checkbox" checked={mostrarReferencias} onChange={e => setOpcionReferencias(e.target.checked)} /> Referencias</label>
        <label><input type="checkbox" checked={mostrarValores} onChange={e => setMostrarValores(e.target.checked)} /> Valores</label>
      </div>
      {!nivelesCapas && <div className="board-layers" aria-label="Capas de cobre">
        {board.copperLayers.map((layer) => <label key={layer}>
          <input type="checkbox" checked={visible.has(layer)} onChange={() => toggleLayer(layer)} />
          <i style={{ background: COLOR_CAPA[layer] ?? 'var(--cu-in1)' }} />
          <span className="mono">{layer}</span>
        </label>)}
      </div>}
    <svg ref={svgRef} className="board-svg" viewBox={viewBox} role={onComponente ? 'group' : 'img'} aria-label={`Geometría 2D de la placa ${board.file}. ${at.length} hallazgos con coordenadas.`}>
      <g className="board-copper">
        {board.zones.map((z, i) => nivel(z.layer) > 0 && <polygon key={i} points={z.pts.map((p) => `${p.x},${p.y}`).join(' ')} fillRule="evenodd" fill={COLOR_CAPA[z.layer] ?? 'var(--cu-in1)'} opacity={.13 * nivel(z.layer)} />)}
        {board.tracks.map((t, i) => nivel(t.layer) > 0 && <line key={i} x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} stroke={COLOR_CAPA[t.layer] ?? 'var(--cu-in1)'} strokeWidth={Math.max(t.width, .06)} strokeLinecap="round" opacity={nivel(t.layer)} />)}
        {board.pads.map((p, i) => {
          const opacity = nivelMulticapa(p.layers);
          if (!opacity) return null;
          return p.shape.pts.length === 1
            ? <circle key={i} cx={p.shape.pts[0].x} cy={p.shape.pts[0].y} r={Math.max(p.shape.r, .12)} fill="var(--cu-pad)" opacity={opacity} />
            : <polygon key={i} points={p.shape.pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="var(--cu-pad)" opacity={opacity} />;
        })}
        {board.vias.map((v, i) => {
          const opacity = nivelMulticapa(v.layers);
          return opacity > 0 && <circle key={i} cx={v.at.x} cy={v.at.y} r={v.size / 2} fill="var(--cu-via)" stroke="var(--s0)" strokeWidth={Math.max(v.drill, .08)} opacity={opacity} />;
        })}
      </g>
      {grafica&&<g aria-label="Cuerpos y serigrafía extraídos del archivo KiCad" fill="none" stroke="var(--t2)" strokeWidth=".12">
        {grafica.trazos.map((t, i) => <line key={i} x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y}
          opacity={(nivelesCapas?.[t.capa] ?? 1) * (t.capa.endsWith('Fab') ? .6 : 1)} />)}
      </g>}
      {selectedNet && <g aria-label={`Red seleccionada ${selectedNet}`}>
        {board.tracks.filter((t) => nivel(t.layer) > 0 && netSelected(t.net)).map((t, i) => <line key={`nt${i}`} x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} stroke="var(--accent)" strokeWidth={t.width + .15} />)}
        {board.pads.filter((p) => nivelMulticapa(p.layers) > 0 && netSelected(p.net)).map((p, i) => <circle key={`np${i}`} cx={p.at.x} cy={p.at.y} r={Math.max(p.w, p.h) / 2 + .3} fill="none" stroke="var(--accent)" strokeWidth=".15" />)}
      </g>}
      {mostrarReferencias && <g fill="var(--t1)" stroke="var(--s0)" strokeWidth={tamanoTexto * .24} paintOrder="stroke" strokeLinejoin="round" fontFamily="var(--f-mono)" fontSize={tamanoTexto} fontWeight="500" textAnchor="middle" pointerEvents="none" aria-label="Referencias de componentes declaradas en el CAD">
        {etiquetas.map(p => <text key={p.id} x={p.x} y={p.y - tamanoTexto * .75}>{p.referencia}{mostrarValores && p.valor && <tspan x={p.x} dy={tamanoTexto * 1.2}>{p.valor}</tspan>}</text>)}
      </g>}
      <g className="board-edge" opacity={nivelesCapas?.['Edge.Cuts'] ?? 1}>
        {board.edges.map(([a, b], i) => <line key={`e${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />)}
      </g>
      {onComponente && <g aria-label="Componentes de la placa">
        {huellasVisibles.map(({ id, x, y, capa, referencia, valor, huella }) => {
          const elegido = id === componenteSeleccionado;
          const etiqueta = referencia || huella || 'Huella sin referencia';
          return <g key={id} className="board-huella" role="button" tabIndex={huellaEnTeclado.id === id ? 0 : -1}
            aria-label={`Componente ${etiqueta}${valor ? ` · ${valor}` : ''}`} aria-pressed={elegido}
            onClick={() => onComponente(id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onComponente(id); }
              const { nextElementSibling, previousElementSibling } = e.currentTarget;
              const siguiente = e.key === 'ArrowRight' ? nextElementSibling : e.key === 'ArrowLeft' ? previousElementSibling : null;
              if (siguiente instanceof SVGElement) { e.preventDefault(); siguiente.focus(); }
            }}>
            <title>{etiqueta}</title>
            <circle cx={x} cy={y} r={marker * .95} fill="transparent" />
            <circle className="board-huella__punto" cx={x} cy={y} r={marker * (elegido ? .75 : .28)}
              fill={elegido ? 'var(--t1)' : 'var(--t2)'} fillOpacity={elegido ? 1 : .65 * (capa ? nivel(capa) : 1)}
              stroke="var(--s0)" strokeWidth={marker * .13} />
            {elegido && <circle cx={x} cy={y} r={marker * 1.4} fill="none" stroke="var(--t1)" strokeWidth={marker * .14} />}
          </g>;
        })}
      </g>}
      <g className="board-markers">
        {focusPoint&&!selectedId&&<g aria-label={focusPoint.label}><circle cx={focusPoint.x} cy={focusPoint.y} r={marker*2} fill="none" stroke="var(--warn)" strokeWidth=".2"/><title>{focusPoint.label}</title></g>}
        {findings.filter(f=>f.findingId===selectedId&&f.section==='unconnected_items'&&f.items.length>=2&&f.items[0].position&&f.items[1].position).map(f=><line key={`connection-${f.findingId}`} x1={f.items[0].position!.x} y1={f.items[0].position!.y} x2={f.items[1].position!.x} y2={f.items[1].position!.y} stroke="var(--bad)" strokeWidth=".2" strokeDasharray=".6 .4"><title>Dos extremos de la conexión pendiente informada por KiCad; no es una pista.</title></line>)}
        {at.map((f) => {
          const x = f.location!.x, y = f.location!.y;
          const selected = f.findingId === selectedId;
          const tone = f.severity === 'error' ? 'var(--bad)' : 'var(--warn)';
          return (
            <g key={f.findingId} className={`board-marker${selected ? ' is-selected' : ''}`} role="button" tabIndex={0}
              aria-label={`${f.severity === 'error' ? 'Error' : 'Aviso'} ${f.ruleCode}: ${f.message}`} aria-pressed={selected}
              onClick={() => onSelect(f.findingId)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(f.findingId))}>
              <circle cx={x} cy={y} r={marker * 2.1} fill={tone} opacity=".15" />
              {f.severity === 'error'
                ? <polygon points={`${x},${y-marker} ${x+marker},${y} ${x},${y+marker} ${x-marker},${y}`} fill="var(--s0)" stroke={tone} strokeWidth={marker * .2} />
                : <polygon points={`${x},${y-marker} ${x+marker},${y+marker*.8} ${x-marker},${y+marker*.8}`} fill="var(--s0)" stroke={tone} strokeWidth={marker * .2} />}
              {selected && <circle cx={x} cy={y} r={marker * 1.6} fill="none" stroke="var(--t1)" strokeWidth={marker * .1} />}
            </g>
          );
        })}
      </g>
    </svg>
    {etiquetaSeleccionada && <p className="mono" aria-live="polite"><b>{etiquetaSeleccionada.referencia}</b> · Valor: {etiquetaSeleccionada.valor ?? 'no declarado'} · Huella: {etiquetaSeleccionada.huella ?? 'no declarada'}. Campos del archivo KiCad.</p>}
    <details className="board-component-legend"><summary>Componentes y valores del CAD ({etiquetas.length})</summary>
      <div className="lab-table-wrap"><table><thead><tr><th>Referencia</th><th>Valor</th><th>Huella declarada</th></tr></thead><tbody>{etiquetas.map(e => <tr key={e.id}><td>{onComponente && e.fuente === 'inventario_cad' ? <button type="button" className="mono" onClick={() => onComponente(e.id)}>{e.referencia}</button> : <code>{e.referencia}</code>}</td><td><code>{e.valor ?? 'no declarado'}</code></td><td><code>{e.huella ?? 'no declarada'}</code></td></tr>)}</tbody></table></div>
      {!etiquetas.length && <p>El archivo disponible no declara referencias de componentes para dibujar.</p>}
    </details>
    </div>
  );
}
