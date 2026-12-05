import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Finding } from '../lib/engine';
import type { Board } from '../lib/kicad';

export const EXTRA_TOGGLES = ['Pads', 'Vías', 'Zonas', 'Hallazgos'] as const;

export function layerColorVar(board: Board, layer: string): string {
  if (layer === 'F.Cu') return '--cu-f';
  if (layer === 'B.Cu') return '--cu-b';
  return `--cu-in${((board.copperLayers.indexOf(layer) - 1) % 4) + 1}`;
}

interface Props {
  board: Board;
  findings: Finding[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  visible: Record<string, boolean>;
}

interface View {
  k: number;
  ox: number;
  oy: number;
}

export function BoardView({ board, findings, selectedId, onSelect, visible }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ k: 1, ox: 0, oy: 0 });
  const size = useRef({ w: 0, h: 0 });
  const frame = useRef(0);
  const tween = useRef(0);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  // Geometría estática → Path2D una sola vez por placa.
  const paths = useMemo(() => {
    const tracks = new Map<string, Map<number, Path2D>>();
    for (const t of board.tracks) {
      let byWidth = tracks.get(t.layer);
      if (!byWidth) tracks.set(t.layer, (byWidth = new Map()));
      let p = byWidth.get(t.width);
      if (!p) byWidth.set(t.width, (p = new Path2D()));
      p.moveTo(t.a.x, t.a.y);
      p.lineTo(t.b.x, t.b.y);
    }
    const pads = new Map<string, { fill: Path2D; caps: Map<number, Path2D> }>();
    for (const pad of board.pads) {
      for (const layer of pad.layers) {
        let g = pads.get(layer);
        if (!g) pads.set(layer, (g = { fill: new Path2D(), caps: new Map() }));
        const { pts, r } = pad.shape;
        if (pts.length === 1) {
          g.fill.moveTo(pts[0].x + r, pts[0].y);
          g.fill.arc(pts[0].x, pts[0].y, r, 0, Math.PI * 2);
        } else if (pts.length === 2) {
          let c = g.caps.get(r * 2);
          if (!c) g.caps.set(r * 2, (c = new Path2D()));
          c.moveTo(pts[0].x, pts[0].y);
          c.lineTo(pts[1].x, pts[1].y);
        } else {
          g.fill.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) g.fill.lineTo(pts[i].x, pts[i].y);
          g.fill.closePath();
        }
      }
    }
    const holes = new Path2D();
    const vias = new Path2D();
    for (const v of board.vias) {
      vias.moveTo(v.at.x + v.size / 2, v.at.y);
      vias.arc(v.at.x, v.at.y, v.size / 2, 0, Math.PI * 2);
      holes.moveTo(v.at.x + v.drill / 2, v.at.y);
      holes.arc(v.at.x, v.at.y, v.drill / 2, 0, Math.PI * 2);
    }
    const padHoles = new Path2D();
    for (const p of board.pads) {
      if (p.drill <= 0) continue;
      padHoles.moveTo(p.at.x + p.drill / 2, p.at.y);
      padHoles.arc(p.at.x, p.at.y, p.drill / 2, 0, Math.PI * 2);
    }
    const edges = new Path2D();
    for (const [a, b] of board.edges) {
      edges.moveTo(a.x, a.y);
      edges.lineTo(b.x, b.y);
    }
    const zones = new Map<string, Path2D>();
    for (const z of board.zones) {
      let p = zones.get(z.layer);
      if (!p) zones.set(z.layer, (p = new Path2D()));
      z.pts.forEach((q, i) => (i ? p!.lineTo(q.x, q.y) : p!.moveTo(q.x, q.y)));
      p.closePath();
    }
    return { tracks, pads, vias, holes, padHoles, edges, zones };
  }, [board]);

  const draw = useCallback(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const css = getComputedStyle(cv);
    const col = (name: string) => css.getPropertyValue(name).trim();
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = size.current;
    const { k, ox, oy } = view.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(k, k);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const hair = 1 / k;

    ctx.fillStyle = col('--s1');
    ctx.fillRect(board.bbox[0], board.bbox[1], board.bbox[2] - board.bbox[0], board.bbox[3] - board.bbox[1]);

    // De la cara inferior a la superior: F.Cu queda encima, como se mira la placa.
    for (const layer of [...board.copperLayers].reverse()) {
      if (!visible[layer]) continue;
      const c = col(layerColorVar(board, layer));
      const zone = paths.zones.get(layer);
      if (zone && visible['Zonas']) {
        ctx.strokeStyle = c;
        ctx.lineWidth = hair;
        ctx.setLineDash([6 * hair, 4 * hair]);
        ctx.stroke(zone);
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = c;
      for (const [width, path] of paths.tracks.get(layer) ?? []) {
        ctx.lineWidth = Math.max(width, hair);
        ctx.stroke(path);
      }
      const pads = paths.pads.get(layer);
      if (pads && visible['Pads']) {
        ctx.fillStyle = ctx.strokeStyle = col('--cu-pad');
        ctx.globalAlpha = layer === 'F.Cu' ? 1 : 0.55;
        ctx.fill(pads.fill);
        for (const [width, path] of pads.caps) {
          ctx.lineWidth = width;
          ctx.stroke(path);
        }
        ctx.globalAlpha = 1;
      }
    }
    if (visible['Vías']) {
      ctx.fillStyle = col('--cu-via');
      ctx.fill(paths.vias);
      ctx.fillStyle = col('--s0');
      ctx.fill(paths.holes);
    }
    if (visible['Pads']) {
      ctx.fillStyle = col('--s0');
      ctx.fill(paths.padHoles);
    }
    ctx.strokeStyle = col('--t1');
    ctx.lineWidth = 1.5 * hair;
    ctx.stroke(paths.edges);
    ctx.restore();

    if (!visible['Hallazgos']) return;
    // Marcadores en píxeles de pantalla: no cambian de tamaño con el zoom.
    const mark = (f: Finding, selected: boolean) => {
      const x = Math.round(f.at.x * k + ox);
      const y = Math.round(f.at.y * k + oy);
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) return;
      const s = selected ? 9 : 6;
      ctx.lineWidth = selected ? 2 : 1.5;
      ctx.strokeStyle = col(f.severity === 'error' ? '--bad' : '--warn');
      ctx.fillStyle = col('--s0');
      ctx.beginPath();
      if (f.severity === 'error') {
        // error = rombo · advertencia = triángulo
        ctx.moveTo(x, y - s);
        ctx.lineTo(x + s, y);
        ctx.lineTo(x, y + s);
        ctx.lineTo(x - s, y);
      } else {
        ctx.moveTo(x, y - s);
        ctx.lineTo(x + s, y + s * 0.8);
        ctx.lineTo(x - s, y + s * 0.8);
      }
      ctx.closePath();
      ctx.globalAlpha = 0.6;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      if (selected) {
        ctx.strokeStyle = col('--t1');
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          ctx.moveTo(x + dx * 14, y + dy * 14);
          ctx.lineTo(x + dx * 26, y + dy * 26);
        }
        ctx.stroke();
      }
    };
    let sel: Finding | undefined;
    for (const f of findings) {
      if (f.id === selectedId) sel = f;
      else mark(f, false);
    }
    if (sel) mark(sel, true);
  }, [board, paths, findings, selectedId, visible]);

  // `schedule` es estable: si dependiera de `draw`, cada selección re-encuadraría la placa.
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const schedule = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => drawRef.current());
  }, []);

  const fit = useCallback(() => {
    const { w, h } = size.current;
    if (!w || !h) return;
    const bw = board.bbox[2] - board.bbox[0] || 1;
    const bh = board.bbox[3] - board.bbox[1] || 1;
    const k = Math.min(w / bw, h / bh) * 0.9;
    view.current = { k, ox: (w - bw * k) / 2 - board.bbox[0] * k, oy: (h - bh * k) / 2 - board.bbox[1] * k };
    schedule();
  }, [board, schedule]);

  // Tamaño del lienzo
  useEffect(() => {
    const cv = canvas.current!;
    const ro = new ResizeObserver(() => {
      const first = !size.current.w;
      const r = cv.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      size.current = { w: r.width, h: r.height };
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
      if (first) fit();
      else schedule();
    });
    ro.observe(cv);
    return () => ro.disconnect();
  }, [fit, schedule]);

  useEffect(fit, [fit]);
  useEffect(schedule, [draw, schedule]);

  // Al elegir un hallazgo, la vista viaja hasta él: el movimiento explica dónde está.
  useEffect(() => {
    const f = findings.find((x) => x.id === selectedId);
    if (!f) return;
    const { w, h } = size.current;
    const from = { ...view.current };
    const k = Math.max(from.k, Math.min(w, h) / 9);
    const to = { k, ox: w / 2 - f.at.x * k, oy: h / 2 - f.at.y * k };
    cancelAnimationFrame(tween.current);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      view.current = to;
      schedule();
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 180);
      const e = 1 - Math.pow(1 - t, 3);
      view.current = { k: from.k + (to.k - from.k) * e, ox: from.ox + (to.ox - from.ox) * e, oy: from.oy + (to.oy - from.oy) * e };
      drawRef.current();
      if (t < 1) tween.current = requestAnimationFrame(step);
    };
    tween.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(tween.current);
    // Solo al cambiar la selección: redibujar no debe volver a mover la vista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const zoomAt = useCallback(
    (px: number, py: number, factor: number) => {
      const v = view.current;
      const k = Math.min(4000, Math.max(0.5, v.k * factor));
      view.current = { k, ox: px - ((px - v.ox) / v.k) * k, oy: py - ((py - v.oy) / v.k) * k };
      schedule();
    },
    [schedule],
  );

  // Rueda: listener nativo no pasivo para poder frenar el scroll de la página.
  useEffect(() => {
    const cv = canvas.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    };
    cv.addEventListener('wheel', onWheel, { passive: false });
    return () => cv.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const local = (e: RPointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  return (
    <>
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label={`Placa ${board.file}. ${findings.length} hallazgos marcados. Flechas para desplazar, más y menos para zoom, cero para encuadrar.`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { ...local(e), moved: false };
        }}
        onPointerMove={(e) => {
          const p = local(e);
          const v = view.current;
          setCursor({ x: (p.x - v.ox) / v.k, y: (p.y - v.oy) / v.k });
          const d = drag.current;
          if (!d) return;
          if (Math.abs(p.x - d.x) + Math.abs(p.y - d.y) > 3) d.moved = true;
          if (d.moved) {
            view.current = { ...v, ox: v.ox + p.x - d.x, oy: v.oy + p.y - d.y };
            d.x = p.x;
            d.y = p.y;
            schedule();
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d || d.moved || !visible['Hallazgos']) return;
          const p = local(e);
          const v = view.current;
          let best: Finding | null = null;
          let bestD = 14;
          for (const f of findings) {
            const dist = Math.hypot(f.at.x * v.k + v.ox - p.x, f.at.y * v.k + v.oy - p.y);
            if (dist < bestD) {
              bestD = dist;
              best = f;
            }
          }
          onSelect(best ? best.id : null);
        }}
        onPointerLeave={() => setCursor(null)}
        onKeyDown={(e) => {
          const { w, h } = size.current;
          const pan = (dx: number, dy: number) => {
            view.current = { ...view.current, ox: view.current.ox + dx, oy: view.current.oy + dy };
            schedule();
          };
          if (e.key === 'ArrowLeft') pan(48, 0);
          else if (e.key === 'ArrowRight') pan(-48, 0);
          else if (e.key === 'ArrowUp') pan(0, 48);
          else if (e.key === 'ArrowDown') pan(0, -48);
          else if (e.key === '+' || e.key === '=') zoomAt(w / 2, h / 2, 1.3);
          else if (e.key === '-') zoomAt(w / 2, h / 2, 1 / 1.3);
          else if (e.key === '0') fit();
          else return;
          e.preventDefault();
        }}
      />
      <div className="readout mono" aria-hidden="true">
        {cursor ? `x ${cursor.x.toFixed(3)}  y ${cursor.y.toFixed(3)} mm` : 'mm'}
      </div>
      <div className="stage-tools">
        <button type="button" className="btn" onClick={fit}>
          Encuadrar
        </button>
      </div>
    </>
  );
}
