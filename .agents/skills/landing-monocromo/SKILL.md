---
name: landing-monocromo
description: Sistema visual y de textos de la landing de DRC. Monocromo con negro dominante y un acento bicolor (morado claro → azul eléctrico), vidrio (glassmorphism), grilla suiza, tipografía y ritmo al estilo Apple, fondo cartográfico vivo en WebGL y botones animados. Úsala para crear o cambiar una página, sección, botón, animación o texto de la web comercial en `landing/`, o para llevar esta estética a otra superficie.
---

# Landing monocromo de DRC

La web vive en `landing/`. HTML estático sin build, una hoja por capa y un JS por función. Se publica tal cual en Vercel (`landing/vercel.json`).

| Archivo | Qué contiene |
|---|---|
| `assets/css/tokens.css` | Color, tipo, espacio, radios, curvas y duraciones. Ningún componente usa valores sueltos. |
| `assets/css/base.css` | Reset, tipografía (`.display`, `h1–h3`, `.lead`, `.eyebrow`), contenedor, grilla de 12 columnas, `.section`, `.section--inverse`, `.section-head`. |
| `assets/css/components.css` | Fondo vivo, navegación, botones, vidrio, héroe, placa SVG, marquee, bento, pasos, manifiesto, comparación, tabla, terminal, FAQ, banda CTA, formulario y pie. |
| `assets/css/motion.css` | Revelados, titulares por palabra, paralaje, inclinación y el apagado por `prefers-reduced-motion`. |
| `assets/js/live-gradient.js` | Fondo cartográfico WebGL: curvas de nivel que fluyen y píxel nítido. Reacciona al puntero y al scroll. |
| `assets/js/site.js` | Activa los comportamientos por atributo `data-*`. |
| `recursos.html` | Catálogo vivo de todo lo anterior. Ábrelo antes de inventar algo nuevo. |

## Reglas

1. **Negro manda.** Escala `--g-0` a `--g-12` para todo. Para ritmo, una sola `.section--inverse` blanca por página como máximo.
2. **Acento escaso.** `--accent` (morado claro → azul eléctrico, iridiscente) solo va en: la palabra clave del titular principal (`<span class="accent-text">`), el remate del manifiesto, y detalles pequeños (punto de la etiqueta, barra de progreso, punto de navegación activa, chip en curso, pulsos de la placa, halo del fondo bajo el puntero). Nunca en texto de lectura, rellenos de botón ni superficies grandes. Una palabra con acento por pantalla.
3. **Vidrio sobre algo vivo.** `.glass` solo funciona si detrás hay movimiento (`.live-bg` o `.aurora`). Sobre negro plano usa una tarjeta sin blur.
4. **Grilla suiza.** Cabecera de sección con etiqueta a la izquierda (3 columnas) y titular a la derecha (9). Números de paso en mono. Reglas de 1 px (`--line`) en lugar de cajas cuando el contenido es una lista.
5. **Apple en el ritmo.** Un mensaje por pantalla. Titulares grandes con tracking negativo y mucho aire (`--section-y`). El producto aparece pronto y grande.
6. **Movimiento con propósito.** Entradas con `--ease-out`, cambios de estado con `--ease-in-out` y rebote (`--ease-spring`) solo en micro interacciones. Se animan `transform`, `opacity` y `filter`. Todo se apaga con reduced-motion.
7. **Accesibilidad.** Contraste AA (`--fg-2` es el gris más oscuro permitido para texto de lectura). Foco visible, `skip-link`, `aria-label` en titulares partidos y objetivos táctiles de 44 px.
8. **Sin cifras sin medir.** El producto no publica tiempos, ahorros ni tasas sin evidencia en `pcbqa/evidence/`. Tampoco certifica ni promete que la placa funcione. Ver [confianza](../../../docs/pcbqa/PRESENTACION.md#5-lo-que-no-prometemos).

## Cómo armar una página

Copia el esqueleto de `index.html`: `<head>` con título, descripción, canonical, OG y JSON-LD, el fondo vivo con grano y progreso, la navegación, `<main id="contenido">` y el pie. Marca el enlace activo con `aria-current="page"`. Después elige secciones del catálogo en este orden de persuasión:

1. **Héroe**: promesa, prueba y acción (`.hero` o `.hero--page` en subpáginas).
2. **Contexto**: el dolor o la pregunta del lector.
3. **Respuesta**: bento, pasos o comparación.
4. **Confianza**: manifiesto, límites o evidencia.
5. **Acción**: `.cta-band` con un solo botón primario.

Registra cada página nueva en `sitemap.xml` y en la navegación o el pie.

## Publicar

El proyecto de Vercel es `drc-landing` (equipo `itsbenjaxs-projects`) y la producción vive en <https://drc-landing-nine.vercel.app>. Desde `landing/` ejecuta `npx vercel@latest deploy --prod --yes`. `.vercelignore` excluye `.env*` y `.vercel`. Antes de publicar un cambio de CSS o JS, actualiza el `?v=` de las referencias a `/assets/` en todos los HTML (por ejemplo, con el hash `cat assets/css/*.css assets/js/*.js | shasum | cut -c1-8`); si no, los navegadores siguen usando la versión anterior. Si cambia el dominio, reemplaza la URL en los canonical, OG, JSON-LD, `sitemap.xml` y `robots.txt`.

## Referencias

- [Componentes y atributos](references/componentes.md): marcado mínimo de cada pieza.
- [Movimiento](references/movimiento.md): qué anima cada atributo y cuándo usarlo.
- [Textos](references/textos.md): menos es más y psicología según el propósito de cada texto.
