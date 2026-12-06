/* ==========================================================================
   DRC · Interacción y movimiento
   Un solo archivo, sin dependencias. Cada módulo se activa por atributo:
   data-reveal, data-split, data-magnetic, data-spotlight, data-tilt,
   data-parallax, data-cycle, data-manifesto, data-terminal, data-form.
   ========================================================================== */
(() => {
  const root = document.documentElement;
  root.classList.add("js");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));

  /* ---- Navegación: se oculta al bajar, vuelve al subir; menú móvil ------- */
  const nav = document.querySelector(".nav");
  if (nav) {
    let last = scrollY;
    addEventListener("scroll", () => {
      const y = scrollY;
      const open = nav.classList.contains("is-open");
      nav.classList.toggle("is-hidden", !open && y > 160 && y > last + 4);
      if (y < last - 4 || y < 160) nav.classList.remove("is-hidden");
      last = y;
    }, { passive: true });
    const toggle = nav.querySelector(".nav__toggle");
    toggle?.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    addEventListener("keydown", (e) => {
      if (e.key === "Escape" && nav.classList.contains("is-open")) {
        nav.classList.remove("is-open");
        toggle?.setAttribute("aria-expanded", "false");
        toggle?.focus();
      }
    });
  }

  /* ---- Progreso de lectura --------------------------------------------- */
  const bar = document.querySelector(".progress");
  if (bar) {
    const upd = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.setProperty("--progress", max > 0 ? (scrollY / max).toFixed(4) : 0);
    };
    addEventListener("scroll", upd, { passive: true });
    upd();
  }

  /* ---- Titulares por palabra ------------------------------------------- */
  // Lee palabras conservando la clase de su elemento (p. ej. <span class="accent-text">)
  const tokens = (el) => {
    const out = [];
    el.childNodes.forEach((n) => {
      const cls = n.nodeType === 1 ? n.className : "";
      (n.textContent || "").split(/\s+/).filter(Boolean).forEach((w) => out.push({ w, cls }));
    });
    return out;
  };
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  $$("[data-split]").forEach((el) => {
    el.setAttribute("aria-label", el.textContent.trim().replace(/\s+/g, " "));
    el.innerHTML = tokens(el)
      .map(({ w, cls }, i) => `<span class="split-w" aria-hidden="true"><span class="split-i ${cls}" style="--wi:${i}">${esc(w)}</span></span>`)
      .join(" ");
  });

  /* ---- Revelado al entrar en pantalla ---------------------------------- */
  const targets = $$("[data-reveal], [data-split], .step");
  if ("IntersectionObserver" in window && !reduce) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    targets.forEach((t) => io.observe(t));
  } else {
    targets.forEach((t) => t.classList.add("is-in"));
  }
  // Escalonado automático para hijos de [data-stagger]
  $$("[data-stagger]").forEach((g) => $$("[data-reveal]", g).forEach((c, i) => c.style.setProperty("--i", i)));

  /* ---- Manifiesto: las palabras se encienden con el scroll ------------- */
  $$("[data-manifesto]").forEach((el) => {
    el.setAttribute("aria-label", el.textContent.trim().replace(/\s+/g, " "));
    el.innerHTML = tokens(el).map(({ w, cls }) => `<span class="w ${cls}" aria-hidden="true">${esc(w)}</span>`).join(" ");
    const words = $$(".w", el);
    if (reduce) { words.forEach((w) => w.classList.add("is-lit")); return; }
    const upd = () => {
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35)));
      const n = Math.round(p * words.length);
      words.forEach((w, i) => w.classList.toggle("is-lit", i < n));
    };
    addEventListener("scroll", upd, { passive: true });
    upd();
  });

  if (!reduce) {
    /* ---- Botones magnéticos --------------------------------------------- */
    if (fine) $$("[data-magnetic]").forEach((b) => {
      const k = parseFloat(b.dataset.magnetic || "0.25");
      b.addEventListener("pointermove", (e) => {
        const r = b.getBoundingClientRect();
        b.style.setProperty("--mx", `${(e.clientX - r.left - r.width / 2) * k}px`);
        b.style.setProperty("--my", `${(e.clientY - r.top - r.height / 2) * k}px`);
      });
      b.addEventListener("pointerleave", () => { b.style.setProperty("--mx", "0px"); b.style.setProperty("--my", "0px"); });
    });

    /* ---- Luz que sigue al puntero en superficies de vidrio -------------- */
    if (fine) $$("[data-spotlight]").forEach((c) => {
      c.addEventListener("pointermove", (e) => {
        const r = c.getBoundingClientRect();
        c.style.setProperty("--sx", `${e.clientX - r.left}px`);
        c.style.setProperty("--sy", `${e.clientY - r.top}px`);
        c.style.setProperty("--so", "1");
      });
      c.addEventListener("pointerleave", () => c.style.setProperty("--so", "0"));
    });

    /* ---- Inclinación 3D ------------------------------------------------- */
    if (fine) $$("[data-tilt]").forEach((c) => {
      const max = parseFloat(c.dataset.tilt || "4");
      c.addEventListener("pointermove", (e) => {
        const r = c.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        c.style.setProperty("--ry", `${x * max}deg`);
        c.style.setProperty("--rx", `${-y * max}deg`);
      });
      c.addEventListener("pointerleave", () => { c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); });
    });

    /* ---- Paralaje -------------------------------------------------------- */
    const par = $$("[data-parallax]");
    if (par.length) {
      let ticking = false;
      const upd = () => {
        par.forEach((el) => {
          const r = el.getBoundingClientRect();
          const mid = r.top + r.height / 2 - innerHeight / 2;
          el.style.setProperty("--py", `${(-mid * parseFloat(el.dataset.parallax || "0.1")).toFixed(1)}px`);
        });
        ticking = false;
      };
      addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(upd); } }, { passive: true });
      upd();
    }
  }

  /* ---- Ciclo de estados (chips del héroe) ------------------------------ */
  $$("[data-cycle]").forEach((g) => {
    const items = $$("[data-cycle-item]", g);
    if (!items.length) return;
    let i = 0;
    items[0].classList.add("is-active");
    if (reduce) return;
    setInterval(() => {
      items[i].classList.remove("is-active");
      i = (i + 1) % items.length;
      items[i].classList.add("is-active");
    }, parseInt(g.dataset.cycle || "2200", 10));
  });

  /* ---- Terminal que escribe sola --------------------------------------- */
  $$("[data-terminal]").forEach((term) => {
    const tpl = term.querySelector("template");
    const body = term.querySelector(".terminal__body");
    if (!tpl || !body) return;
    const lines = tpl.innerHTML.trim().split("\n");
    if (reduce) { body.innerHTML = lines.join("\n"); return; }
    const run = async () => {
      body.innerHTML = "";
      for (const line of lines) {
        const isCmd = line.includes('class="c"');
        const row = document.createElement("div");
        body.appendChild(row);
        if (isCmd) {
          const tmp = document.createElement("div");
          tmp.innerHTML = line;
          const cmd = tmp.querySelector(".c")?.textContent || "";
          for (let k = 1; k <= cmd.length; k++) {
            row.innerHTML = `<span class="p">$</span> <span class="c"></span><span class="terminal__caret"></span>`;
            row.querySelector(".c").textContent = cmd.slice(0, k);
            await new Promise((r) => setTimeout(r, 22));
          }
          row.innerHTML = line;
          await new Promise((r) => setTimeout(r, 380));
        } else {
          row.innerHTML = line || "&nbsp;";
          await new Promise((r) => setTimeout(r, 140));
        }
      }
      const caret = document.createElement("span");
      caret.className = "terminal__caret";
      body.appendChild(caret);
    };
    const io = new IntersectionObserver((es) => {
      if (es[0].isIntersecting) { run(); io.disconnect(); }
    }, { threshold: 0.35 });
    io.observe(term);
  });

  /* ---- Formulario de acceso -------------------------------------------- */
  $$("[data-form]").forEach((form) => {
    const note = form.querySelector(".form__note");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const endpoint = form.dataset.endpoint;
      const btn = form.querySelector('[type="submit"]');
      if (!endpoint) {
        note.textContent = "Todavía no conectamos este formulario. Muy pronto podrás dejar tus datos aquí.";
        return;
      }
      btn.disabled = true;
      note.textContent = "Enviando…";
      try {
        const res = await fetch(endpoint, { method: "POST", headers: { Accept: "application/json" }, body: new FormData(form) });
        if (!res.ok) throw new Error(String(res.status));
        form.reset();
        note.textContent = "Listo. Te escribimos pronto.";
      } catch {
        note.textContent = "No se pudo enviar. Inténtalo de nuevo en un momento.";
      } finally {
        btn.disabled = false;
      }
    });
  });

  /* ---- Año del pie ----------------------------------------------------- */
  $$("[data-year]").forEach((el) => { el.textContent = new Date().getFullYear(); });
})();
