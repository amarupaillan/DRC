# Movimiento

Todo comportamiento se activa con un atributo. `site.js` lo lee al cargar. Con `prefers-reduced-motion` el contenido aparece sin animación.

| Atributo | Efecto | Úsalo en |
|---|---|---|
| `data-reveal="up"` (`fade`, `scale`, `blur`) | Aparece al entrar en pantalla. `style="--i:N"` lo retrasa N×70 ms. | Bloques, tarjetas, bajadas. |
| `data-stagger` (en el padre) | Asigna `--i` a cada hijo `[data-reveal]` para escalonar. | Grillas y bento. |
| `data-split` | El titular sube palabra por palabra desde una máscara. | Un titular por sección como máximo. |
| `data-manifesto` | Las palabras se encienden según el scroll. | Una frase grande en `.section--inverse`. |
| `data-magnetic="0.25"` | El botón sigue levemente al puntero. | CTA principales. Solo en puntero fino. |
| `data-spotlight` | Luz y borde que siguen al puntero dentro de un `.glass`. | Tarjetas de vidrio. |
| `data-tilt="4"` | Inclinación 3D según el puntero, en grados. | Una sola pieza visual grande por página. |
| `data-parallax="0.1"` | Se desplaza más lento que el scroll. | Elementos decorativos. |
| `data-cycle="2000"` + `data-cycle-item` | Recorre los hijos marcando `.is-active`. | Chips de estado del héroe. |
| `data-terminal` + `<template>` | Escribe los comandos y muestra la salida al entrar. | Ejemplos de CLI. Línea con `class="c"` = comando. |
| `data-form` (+ `data-endpoint`) | Envía por `fetch`. Sin endpoint, avisa que el formulario aún no está conectado. | Formulario de acceso. |
| `data-live-gradient` | Monta el fondo cartográfico WebGL. `data-intensity` (0 a 1,5) da el brillo de las líneas, `data-pixel` el tamaño del píxel en px CSS (1 liso, 2 por defecto, 3 o más retro) `data-contours` la densidad de curvas (16 por defecto) y `data-radius` el radio de repulsión del puntero en px CSS (70 por defecto). | Una vez por página, en `.live-bg`. |

## Fondo cartográfico

Curvas de nivel de un relieve fbm que fluye, con una curva maestra cada cinco. El mapa solo se desplaza con el scroll. El puntero no mueve el entorno:

- repele las líneas dentro de un radio pequeño (`data-radius`, 70 px por defecto) y abre paso para que el cursor pase;
- las líneas desplazadas quedan apretadas en el borde del radio, más brillantes y con el acento iridiscente;
- una estela corta y más lenta deja que las líneas vuelvan a su lugar de forma continua, sin arrastrarlas;
- al salir el puntero de la página, la deformación se desvanece.

Con reduced-motion queda un cuadro fijo. El acento se lee de `--accent-1` y `--accent-3`.

## Botones

| Clase | Movimiento |
|---|---|
| `.btn--primary` | Brillo que cruza en hover, sombra blanca, flecha que avanza y escala 0,96 al presionar. |
| `.btn--glass` | Borde cónico que gira en hover sobre vidrio. |
| `.btn--ghost` | Subrayado que crece desde la izquierda. |
| `.btn-icon` | Gira 90° con rebote. |

## Duraciones

`--d-1` 120 ms (presión, foco) · `--d-2` 240 ms (hover) · `--d-3` 480 ms (paneles) · `--d-4` 800 ms (revelados) · `--d-5` 1400 ms (titulares y trazos).

## Límites

- Un `data-split` y un `data-tilt` por pantalla. Si todo se mueve, nada destaca.
- No animes `width`, `height`, `top`, `left` ni `box-shadow` en bucles.
- Los bucles infinitos (`.pulse`, `.aurora`, `.grain`, marquee) se pausan con reduced-motion. El WebGL se pausa cuando la pestaña no está visible.
