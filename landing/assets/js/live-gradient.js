/* ==========================================================================
   DRC · Fondo vivo cartográfico
   Curvas de nivel de un relieve que fluye (ruido fbm con deformación de
   dominio) con un acabado pixelado digital.
   El puntero NO mueve el mapa: solo repele las líneas dentro de un radio
   pequeño. Las curvas se apartan para dejarlo pasar, quedan apretadas en el
   borde y se tiñen con el acento (morado claro → azul eléctrico). Una estela
   corta las deja volver a su lugar de forma continua.
   Se dibuja a baja resolución y se escala con píxeles nítidos (barato en
   GPU). Se pausa fuera de foco y respeta reduced-motion.

   Uso: <div class="live-bg" data-live-gradient
             data-intensity="1"   brillo de las líneas (0 a 1,5)
             data-pixel="2"       tamaño del píxel en px CSS (1 = liso)
             data-contours="16"   cantidad de curvas de nivel
             data-radius="70"></div>  radio de repulsión del puntero, en px CSS
   ========================================================================== */
(() => {
  const host = document.querySelector("[data-live-gradient]");
  if (!host) return;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return; // queda el respaldo CSS de .live-bg

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const intensity = parseFloat(host.dataset.intensity || "1");
  const pixel = Math.max(1, parseFloat(host.dataset.pixel || "2"));
  const contours = parseFloat(host.dataset.contours || "16");
  const radiusPx = parseFloat(host.dataset.radius || "70");
  const hasDeriv = !!gl.getExtension("OES_standard_derivatives");

  // Colores del acento, leídos de tokens.css para que haya una sola fuente
  const css = getComputedStyle(document.documentElement);
  const hex = (v, f) => {
    const m = (css.getPropertyValue(v).trim() || f).replace("#", "");
    return [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255);
  };
  const accentA = hex("--accent-1", "#c4b0ff");
  const accentB = hex("--accent-3", "#3d7dff");

  const vert = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
  const frag = `
    ${hasDeriv ? "#extension GL_OES_standard_derivatives : enable" : ""}
    precision highp float;
    uniform vec2 uRes;
    uniform float uTime;
    uniform vec2 uMouse;     // punta del puntero (0..1), sigue rápido
    uniform vec2 uTrail;     // estela, sigue más lento
    uniform float uPresence; // 0..1, el puntero está sobre la página
    uniform float uRadius;   // radio de repulsión en unidades de p
    uniform float uScroll;
    uniform float uIntensity;
    uniform float uContours;
    uniform vec3 uA;
    uniform vec3 uB;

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
      for (int i = 0; i < 4; i++){ v += a * noise(p); p = r * p * 2.03; a *= 0.5; }
      return v;
    }

    // Grosor de línea de ~1 píxel, con o sin derivadas
    float lineOf(float x, float w){
      ${hasDeriv
        ? "float fw = max(fwidth(x), 1e-4);"
        : "float fw = w;"}
      float d = abs(fract(x - 0.5) - 0.5) / fw;
      return 1.0 - clamp(d - 0.15, 0.0, 1.0);
    }

    // Repulsión radial: el contenido cercano al puntero se empuja hacia afuera
    // y se comprime en el borde del radio. Con k < 1 la deformación no se pliega.
    vec2 repel(vec2 p, vec2 m, float R, float k){
      vec2 d = p - m;
      float x = dot(d, d) / (R * R);
      return m + d * (1.0 - k * exp(-x));
    }

    void main(){
      float s = min(uRes.x, uRes.y);
      vec2 p0 = (gl_FragCoord.xy - 0.5 * uRes.xy) / s;
      vec2 m = (uMouse - 0.5) * uRes.xy / s;
      vec2 tr = (uTrail - 0.5) * uRes.xy / s;
      float t = uTime * 0.035;

      // Solo el entorno del puntero se deforma: punta fuerte + estela suave
      vec2 p = repel(p0, tr, uRadius * 1.35, 0.45 * uPresence);
      p = repel(p, m, uRadius, 0.86 * uPresence);

      // El mapa solo se desplaza con el scroll
      vec2 q = p * 1.35 + vec2(0.0, uScroll * 1.2);

      // Relieve que fluye
      vec2 w = vec2(fbm(q * 0.7 + t), fbm(q * 0.7 - t + 4.3));
      float h = fbm(q + 1.35 * w + vec2(t * 0.6, -t * 0.4));

      float x = h * uContours;
      float minor = lineOf(x, 0.08);
      float major = lineOf(x / 5.0, 0.016);           // curva maestra cada 5

      float lum = minor * 0.12 + major * 0.27;

      // Acento iridiscente solo en el anillo de líneas apretadas
      vec2 dm = p0 - m;
      float rr = length(dm) / uRadius;
      float ring = exp(-pow((rr - 1.0) * 1.6, 2.0)) + 0.35 * exp(-rr * rr * 0.5);
      float tint = clamp(ring * uPresence, 0.0, 1.0);
      float ang = atan(dm.y, dm.x);
      vec3 accent = mix(uA, uB, 0.5 + 0.5 * sin(ang + h * 9.0 + uTime * 0.6));
      lum *= 1.0 + ring * 1.4 * uPresence;            // las líneas apretadas brillan más
      vec3 col = mix(vec3(lum), accent * min(1.0, lum * 2.6), tint);

      // Caída suave hacia los bordes para que el texto mande
      float fall = smoothstep(1.35, 0.2, length(p0 * vec2(0.75, 1.0)));
      col *= mix(0.45, 1.0, fall) * uIntensity;

      gl_FragColor = vec4(col, 1.0);
    }`;

  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(sh)); return null; }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, vert);
  const fs = compile(gl.FRAGMENT_SHADER, frag);
  if (!vs || !fs) return;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const u = (n) => gl.getUniformLocation(prog, n);
  const U = {
    res: u("uRes"), time: u("uTime"), mouse: u("uMouse"), trail: u("uTrail"), presence: u("uPresence"),
    radius: u("uRadius"), scroll: u("uScroll"), int: u("uIntensity"), cont: u("uContours"), a: u("uA"), b: u("uB"),
  };
  gl.uniform3fv(U.a, accentA);
  gl.uniform3fv(U.b, accentB);
  gl.uniform1f(U.cont, contours);

  // Resolución interna = tamaño CSS / píxel → acabado pixelado nítido
  const resize = () => {
    const w = Math.max(1, Math.round(innerWidth / pixel));
    const h = Math.max(1, Math.round(innerHeight / pixel));
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(U.res, w, h);
    gl.uniform1f(U.radius, radiusPx / pixel / Math.min(w, h)); // px CSS → unidades de p
  };
  resize();
  addEventListener("resize", () => { resize(); if (reduce) draw(performance.now()); }, { passive: true });

  // Estado del puntero: punta rápida, estela lenta, presencia que entra y sale
  const S = { tx: 0.5, ty: 0.5, x: 0.5, y: 0.5, lx: 0.5, ly: 0.5, inside: false, presence: 0, seen: false };
  const place = (e) => {
    S.tx = e.clientX / innerWidth;
    S.ty = 1 - e.clientY / innerHeight;
    if (!S.seen) { S.x = S.lx = S.tx; S.y = S.ly = S.ty; S.seen = true; } // sin barrido desde el centro
    S.inside = true;
  };
  addEventListener("pointermove", place, { passive: true });
  addEventListener("pointerdown", place, { passive: true });
  document.addEventListener("pointerleave", () => { S.inside = false; });
  addEventListener("blur", () => { S.inside = false; });
  addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") S.inside = false; }, { passive: true });

  let running = true;
  document.addEventListener("visibilitychange", () => {
    running = !document.hidden;
    if (running && !reduce) { last = performance.now(); requestAnimationFrame(frame); }
  });

  const start = performance.now();
  let last = start;
  let current = intensity;

  function draw(now) {
    const dt = Math.min(0.05, (now - last) / 1000) || 0.016;
    last = now;
    const ease = (k) => Math.min(1, dt * k);
    S.x += (S.tx - S.x) * ease(16);          // la punta sigue casi al instante
    S.y += (S.ty - S.y) * ease(16);
    S.lx += (S.x - S.lx) * ease(4.5);        // la estela se queda atrás y vuelve
    S.ly += (S.y - S.ly) * ease(4.5);
    S.presence += ((S.inside ? 1 : 0) - S.presence) * ease(S.inside ? 5 : 2.5);

    const scroll = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
    current += (intensity * (1 - scroll * 0.3) - current) * 0.05;

    gl.uniform1f(U.time, reduce ? 20.0 : (now - start) / 1000);
    gl.uniform2f(U.mouse, S.x, S.y);
    gl.uniform2f(U.trail, S.lx, S.ly);
    gl.uniform1f(U.presence, reduce ? 0 : S.presence);
    gl.uniform1f(U.scroll, scroll);
    gl.uniform1f(U.int, reduce ? intensity : current);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now) {
    draw(now);
    if (running && !reduce) requestAnimationFrame(frame);
  }
  requestAnimationFrame((t) => { last = t; frame(t); host.classList.add("is-ready"); });
})();
