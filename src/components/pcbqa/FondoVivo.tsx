'use client';

import { useEffect, useRef } from 'react';

/**
 * Fondo vivo tipo blueprint: gris plano con una cuadrícula pareja de líneas de 1 px de
 * pantalla, todas con el mismo contraste. Las líneas se iluminan cerca del
 * puntero y con la onda de los eventos del panel (`pulsar`). Se dibuja a resolución
 * completa y solo cuando algo cambia. Es decoración: aria-hidden y sin datos.
 */

const EVENTO = 'dx:pulso';

/** Dispara una onda en el fondo. `x` e `y` en fracción de la ventana (0–1); sin ellos, el centro. */
export function pulsar(x = 0.5, y = 0.5) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: { x, y } }));
}

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';

const FRAG = `
precision mediump float;
uniform vec2 uRes;
uniform float uDpr;
uniform vec2 uMouse;
uniform float uIntensity;
uniform vec2 uPulsePos;
uniform float uPulseAge;

const float CELDA = 24.0;   // px CSS entre líneas

void main(){
  vec2 frag = gl_FragCoord.xy;
  float s = min(uRes.x, uRes.y);
  vec2 p = (frag - 0.5 * uRes) / s;

  // Líneas de 1 px de pantalla: el píxel cuyo inicio cae en la grilla.
  vec2 g = mod(frag, CELDA * uDpr);
  float linea = (g.x < 1.0 || g.y < 1.0) ? 1.0 : 0.0;

  vec2 m = (uMouse - 0.5) * uRes / s;
  float cerca = exp(-3.2 * length(p - m));

  vec2 pp = (uPulsePos - 0.5) * uRes / s;
  float dp = length(p - pp);
  float onda = exp(-pow((dp - uPulseAge * 0.9) * 12.0, 2.0)) * exp(-uPulseAge * 2.0);

  float fondo = 0.118 + cerca * 0.018;
  float vig = smoothstep(1.4, 0.2, length(p * vec2(0.8, 1.0)));
  fondo *= mix(0.82, 1.0, vig);

  float brillo = 1.0 + cerca * 1.4 + onda * 4.0;
  float v = fondo;
  v += linea * 0.045 * brillo * uIntensity;
  v += onda * 0.012;
  gl_FragColor = vec4(vec3(min(v, 1.0)), 1.0);
}`;

export function FondoVivo({ intensidad = 1 }: { intensidad?: number }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    el.appendChild(canvas);
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) { canvas.remove(); return; }

    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) { canvas.remove(); return; }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.remove(); return; }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const u = (n: string) => gl.getUniformLocation(prog, n);
    const uRes = u('uRes'), uDpr = u('uDpr'), uMouse = u('uMouse'), uInt = u('uIntensity');
    const uPulsePos = u('uPulsePos'), uPulseAge = u('uPulseAge');

    // Resolución completa: las líneas son de 1 px de pantalla y no admiten escalado.
    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(innerWidth * dpr));
      const h = Math.max(1, Math.round(innerHeight * dpr));
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h);
      gl.uniform1f(uDpr, dpr);
      pedir();
    };

    const mouse = { x: 0.62, y: 0.58, tx: 0.62, ty: 0.58 };
    const pulse = { x: 0.5, y: 0.5, start: -1e5 };
    let raf = 0;
    const pedir = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); };
    const onMove = (e: PointerEvent) => { mouse.tx = e.clientX / innerWidth; mouse.ty = 1 - e.clientY / innerHeight; if (reduce) { mouse.x = mouse.tx; mouse.y = mouse.ty; } pedir(); };
    const onPulse = (e: Event) => {
      if (reduce) return;
      const d = (e as CustomEvent<{ x: number; y: number }>).detail;
      pulse.x = d?.x ?? 0.5; pulse.y = 1 - (d?.y ?? 0.5); pulse.start = performance.now();
      pedir();
    };

    // Dibuja solo mientras el puntero se acomoda o la onda sigue viva; después queda quieto.
    function frame(now: number) {
      raf = 0;
      mouse.x += (mouse.tx - mouse.x) * 0.12;
      mouse.y += (mouse.ty - mouse.y) * 0.12;
      const age = (now - pulse.start) / 1000;
      gl!.uniform2f(uMouse, mouse.x, mouse.y);
      gl!.uniform1f(uInt, intensidad);
      gl!.uniform2f(uPulsePos, pulse.x, pulse.y);
      gl!.uniform1f(uPulseAge, Math.min(age, 10));
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      const moviendo = Math.abs(mouse.tx - mouse.x) + Math.abs(mouse.ty - mouse.y) > 0.0005;
      if (moviendo || age < 2.2) pedir();
    }

    addEventListener('resize', resize, { passive: true });
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener(EVENTO, onPulse);
    document.addEventListener('visibilitychange', pedir);
    resize();
    requestAnimationFrame(() => el.classList.add('is-ready'));

    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      removeEventListener('pointermove', onMove);
      removeEventListener(EVENTO, onPulse);
      document.removeEventListener('visibilitychange', pedir);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      el.classList.remove('is-ready');
    };
  }, [intensidad]);

  return <div ref={host} className="dx-fondo" aria-hidden="true" />;
}
