# BRIEF de diseño — DRC · banco de reglas

Elegido sin entrevista, por plazo de hackatón. Si el equipo quiere otra dirección, se cambia acá primero.

```
POSTURA: denso de datos
POR QUÉ: herramienta de verificación para ingenieros; la placa y la tabla de
         hallazgos son el contenido, no hay nada que vender
EXCLUYE: hero, espacio decorativo, imágenes, color no semántico, sombras
TOKENS:  src/styles/tokens.css (derivado de C:\Claude\_design\tokens\denso-de-datos.json)
```

- **Tipografía:** IBM Plex Sans Condensed (encabezados de área y de columna) + IBM Plex Sans (texto) + IBM Plex Mono (toda cifra, capa y red). Superfamilia: las tres comparten métricas y se mezclan dentro de una fila de tabla. Base 13 px, escala 1.125.
- **Color:** cada color significa algo. Verde pasa, rojo falla, ámbar falta interpretar, gris omitida, azul selección y acción primaria. Las capas de cobre van en croma bajo y nunca en rojo, para que un fallo no se confunda con una pista.
- **Estado = forma + color:** ícono distinto por estado; en la placa, rombo para error y triángulo para aviso.
- **Elevación:** por luminosidad de superficie y borde de 1 px. Sin sombras.
- **Radio:** 4 px contenedores, 3 px controles, 2 px marcas. Las etiquetas de estado son rectangulares.
- **Movimiento:** solo uno con significado: al elegir un hallazgo la vista de la placa viaja hasta él (180 ms, se anula con `prefers-reduced-motion`).
- **Voz:** técnica y literal. La interfaz dice qué midió, qué no pudo evaluar y qué no está conectado.
