'use client';

import { useEffect, useRef } from 'react';

/**
 * Fondo vivo monocromo en WebGL. Ruido fbm con deformación de dominio, una malla suiza que
 * aparece cerca del puntero y una onda que responde a los eventos del panel (`pulsar`).
 * Se dibuja a baja resolución, se pausa fuera de foco y queda quieto con reduced-motion.
 * Es decoración: aria-hidden y sin datos.
 */

export type VarianteFondo = 'niebla' | 'malla' | 'pulso';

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
uniform float uTime;
uniform vec2 uMouse;
uniform float uIntensity;
uniform float uGrid;
uniform vec2 uPulsePos;
uniform float uPulseAge;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++){ v += a * noise(p); p = r * p * 2.02; a *= 0.5; }
  return v;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes.xy;
  float s = min(uRes.x, uRes.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes.xy) / s;
  float t = uTime * 0.04;

  vec2 q = vec2(fbm(p * 1.3 + t), fbm(p * 1.3 - t + 3.1));
  vec2 r = vec2(fbm(p * 1.7 + 2.0 * q + vec2(1.7, 9.2) + t * 1.3),
                fbm(p * 1.7 + 2.0 * q + vec2(8.3, 2.8) - t));
  float f = fbm(p * 1.1 + 2.4 * r);

  vec2 m = (uMouse - 0.5) * uRes.xy / s;
  float dm = length(p - m);
  float glow = exp(-3.0 * dm);

  float v = pow(f, 2.5) * 0.5 + glow * 0.08 + pow(r.x, 3.0) * 0.1;
  v *= smoothstep(1.35, 0.1, length((uv - vec2(0.55, 0.6)) * vec2(1.0, 1.25)));

  // Malla suiza: líneas finas cada 48 px de pantalla (21,6 px internos a escala 0,45),
  // visibles solo cerca del puntero.
  vec2 g = abs(fract(gl_FragCoord.xy / 21.6) - 0.5);
  float line = smoothstep(0.43, 0.5, max(g.x, g.y));
  v += line * uGrid * 0.07 * exp(-2.4 * dm);

  // Onda de un evento del panel: un anillo que se abre y se apaga en ~1,6 s.
  vec2 pp = (uPulsePos - 0.5) * uRes.xy / s;
  float dp = length(p - pp);
  float ring = exp(-pow((dp - uPulseAge * 0.9) * 14.0, 2.0)) * exp(-uPulseAge * 2.2);
  v += ring * 0.16;

  v *= uIntensity;
  gl_FragColor = vec4(vec3(v), 1.0);
}`;

export function FondoVivo({ variante = 'malla', intensidad = 1 }: { variante?: VarianteFondo; intensidad?: number }) {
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
    const uRes = u('uRes'), uTime = u('uTime'), uMouse = u('uMouse'), uInt = u('uIntensity');
    const uGrid = u('uGrid'), uPulsePos = u('uPulsePos'), uPulseAge = u('uPulseAge');

    const ESCALA = 0.45;
    const resize = () => {
      const w = Math.max(1, Math.round(innerWidth * ESCALA));
      const h = Math.max(1, Math.round(innerHeight * ESCALA));
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h);
    };
    resize();

    const mouse = { x: 0.62, y: 0.58, tx: 0.62, ty: 0.58 };
    const onMove = (e: PointerEvent) => { mouse.tx = e.clientX / innerWidth; mouse.ty = 1 - e.clientY / innerHeight; };
    const pulse = { x: 0.5, y: 0.5, start: -10 };
    const onPulse = (e: Event) => {
      const d = (e as CustomEvent<{ x: number; y: number }>).detail;
      pulse.x = d?.x ?? 0.5; pulse.y = 1 - (d?.y ?? 0.5); pulse.start = performance.now();
      if (reduce) requestAnimationFrame(frame);
    };
    addEventListener('resize', resize, { passive: true });
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener(EVENTO, onPulse);

    const grid = variante === 'niebla' ? 0 : 1;
    const pulseOn = variante !== 'niebla';
    let running = !document.hidden;
    let raf = 0;
    const start = performance.now();
    function frame(now: number) {
      mouse.x += (mouse.tx - mouse.x) * 0.05;
      mouse.y += (mouse.ty - mouse.y) * 0.05;
      const age = pulseOn ? (now - pulse.start) / 1000 : 10;
      gl!.uniform1f(uTime, reduce ? 12 : (now - start) / 1000);
      gl!.uniform2f(uMouse, mouse.x, mouse.y);
      gl!.uniform1f(uInt, intensidad);
      gl!.uniform1f(uGrid, grid);
      gl!.uniform2f(uPulsePos, pulse.x, pulse.y);
      gl!.uniform1f(uPulseAge, reduce ? 10 : age);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      if (running && !reduce) raf = requestAnimationFrame(frame);
    }
    const onVis = () => {
      running = !document.hidden;
      cancelAnimationFrame(raf);
      if (running && !reduce) raf = requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame((t) => { frame(t); el.classList.add('is-ready'); });

    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      removeEventListener('pointermove', onMove);
      removeEventListener(EVENTO, onPulse);
      document.removeEventListener('visibilitychange', onVis);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      el.classList.remove('is-ready');
    };
  }, [variante, intensidad]);

  return <div ref={host} className="dx-fondo" aria-hidden="true"><span className="dx-fondo__grano" /></div>;
}
