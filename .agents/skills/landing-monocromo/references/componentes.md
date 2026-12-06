# Componentes

Marcado mínimo. El catálogo vivo está en `landing/recursos.html`.

## Acento

```html
<h1 class="display" data-split>Diseña hardware <span class="accent-text">con IA.</span></h1>
```

`data-split` y `data-manifesto` conservan la clase palabra por palabra. En `.section--inverse` usa automáticamente `--accent-deep`. Una palabra con acento por pantalla.

## Botones

```html
<a class="btn btn--primary btn--lg" href="/empezar" data-magnetic>
  <span class="btn__label">Pedir acceso</span>
  <svg class="btn__icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
</a>
<a class="btn btn--glass" href="/como-funciona" data-magnetic><span class="btn__label">Ver cómo funciona</span></a>
<a class="btn btn--ghost" href="/confianza"><span class="btn__label">Lo que medimos</span>…icono…</a>
```

Tamaños: `btn--sm` (40 px, navegación), base (48 px) y `btn--lg` (56 px, héroe y CTA). Un solo `btn--primary` por pantalla.

## Cabecera de sección (suiza)

```html
<div class="section-head">
  <span class="eyebrow" data-reveal="fade">Etiqueta</span>
  <div class="section-head__body">
    <h2 data-split>Titular de 3 a 7 palabras.</h2>
    <p class="lead" data-reveal="up" style="--i:3">Una bajada corta.</p>
  </div>
</div>
```

`section-head--center` la centra (para cierres y bandas).

## Héroe de subpágina

```html
<section class="hero hero--page section--flush">
  <div class="container"><div class="hero__inner">
    <span class="eyebrow" data-reveal="fade">Cómo funciona</span>
    <h1 class="display" data-split>Titular.</h1>
    <p class="lead" data-reveal="up" style="--i:3">Bajada.</p>
  </div></div>
</section>
```

## Vidrio

```html
<article class="glass card" data-reveal="up" data-spotlight>
  <span class="card__index">01</span>
  <h3 class="card__title">Título</h3>
  <p class="card__text">Una frase.</p>
  <div class="card__foot">…chips o botón…</div>
</article>
```

`.glass--strong` añade más opacidad y blur (paneles sobre contenido). `.device` + `.device__screen` enmarcan una ilustración de producto.

## Chips de estado

`.chip` con `.chip__dot--full` (comprobado), `--half` (parcial o pre-compliance), `--empty` (pendiente o laboratorio) y `--live` (en curso).

## Patrones de sección

| Clase | Para |
|---|---|
| `.bento` + `bento--wide`/`--narrow`/`--full`/`--tall` | Capacidades en grilla 6 columnas. |
| `.steps` > `.step` (`__num`, `__title`, `__text`) | Procesos numerados. El título se enciende al entrar. |
| `.manifesto[data-manifesto]` en `.section--inverse` | Una frase principio. |
| `.compare` > `.compare__col` / `.compare__col--on` | Antes y después. |
| `.matrix` dentro de `.matrix-wrap` | Tablas de pruebas. |
| `.terminal[data-terminal]` con `<template>` | Ejemplo de CLI. |
| `.faq` > `details` > `summary` + `.faq__body` | Preguntas. |
| `.cta-band.glass` + `.aurora` | Cierre con una acción. |
| `.marquee` > `.marquee__track` | Franja de herramientas. Duplica los ítems con `aria-hidden`. |
| `.form` + `.field` + `.input` + `.segmented` | Formularios. |

## Terminal

```html
<div class="terminal glass" data-terminal>
  <div class="terminal__bar" aria-hidden="true"><i></i><i></i><i></i><span>zsh</span></div>
  <div class="terminal__body" role="img" aria-label="Ejemplo de comando y salida"></div>
  <template>
<span class="p">$</span> <span class="c">./pcbqa/pcb verificar placa.kicad_pro evidencia-01</span>
<span class="ok">✓</span> DRC  …
  </template>
</div>
```
