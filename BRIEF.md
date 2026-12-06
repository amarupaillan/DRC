# BRIEF de diseño — DRC · Estudio

Adoptado el 2026-12-06 desde la rama `ux/panel-completo` (issue 14). Reemplaza la postura «denso de datos» que se eligió sin entrevista en el hackatón. Si el equipo quiere otra dirección, se cambia acá primero.

```
POSTURA: Estudio — oscuro monocromo, vidrio sobre fondo vivo, grilla suiza de 12 columnas
POR QUÉ: la placa y sus hallazgos son el contenido. Sobre negro, el estado (ok, aviso,
         fallo) es lo único con color. La grilla ordena vistas cargadas sin encerrarlas en cajas.
EXCLUYE: color no semántico, gradientes de color, sombras de color, emoji como ícono,
         vidrio nuevo fuera de las superficies del sistema
TOKENS:  src/components/pcbqa/estudio.css (dentro de .dx). src/styles/tokens.css queda
         como base del resto de la app.
```

- **Superficies:** el vidrio (`backdrop-filter`) está solo en el carril, la barra superior, las tarjetas `.dx-card`, el chat del dock y los controles flotantes de la placa. Un contenido nuevo se monta en esas superficies.
- **Grilla:** 12 columnas. Cabecera suiza con la etiqueta en 3 columnas y el titular en 9. Una regla de 1 px separa las secciones.
- **Tipografía:** display y texto de sistema (`-apple-system` / SF Pro, Inter de respaldo), que es la decisión de la rama. IBM Plex Mono en toda cifra, hash, código de regla, red y capa, y en los eyebrows en mayúsculas. Los titulares grandes llevan tracking negativo.
- **Color:** escala de grises `--g-0…--g-12`. Solo ok (verde), aviso (ámbar) y fallo (rojo) tienen color. El cobre va en croma bajo y nunca en rojo.
- **Estado = forma + color + texto:** marcas `status-mark`. En la placa, rombo para error y triángulo para aviso.
- **Radios por nivel:** 12 px (controles), 14 px (filas de lista y opciones), 16 px (documentos), 20 px (tarjetas), 28 px (carril y chat) y píldora (botones y chips).
- **Movimiento:** tokens `--d-1…--d-4` con `--ease-out` y `--ease-spring`. Lo resuelven los estados (hover, presionado, seleccionado) antes que las entradas. Las entradas son escalonadas, las cifras cuentan y el fondo responde con una onda (`pulsar`) solo a eventos reales. Todo se anula con `prefers-reduced-motion`.
- **Chat:** el sistema habla en `.msg--sistema`, con una regla a la izquierda, y la persona en la burbuja blanca `.msg--persona`. Un hallazgo o una ficha es un `.doc` con acciones. La entrevista de contexto (vista 01) usa el mismo lenguaje.
- **Voz:** técnica y literal. La interfaz dice qué midió, qué no pudo evaluar y qué no está conectado. El chat dice cuándo no llama a un modelo.
