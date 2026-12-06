# Apilados con impedancia controlada

El ancho y la separación de un par dependen del apilado: espesor del dieléctrico, material y peso del cobre. Por eso no se fijan en la ficha de interfaz: salen de la tabla del fabricante elegido.

## Procedimiento

1. Elegir fabricante y apilado de impedancia controlada (4 y 6 capas). Copiar su tabla con fecha y enlace.
2. Para cada impedancia que piden las fichas (90 Ω y 100 Ω diferencial; 50 Ω simple), obtener ancho y separación en la capa externa y en la interna. Usar la calculadora del fabricante; contrastar con la calculadora de KiCad.
3. Registrar los valores en la tabla de abajo y en la configuración de clases de red del proyecto (`.kicad_pro`).
4. Extraer también el apilado de la CM4 IO (prueba `IFZ-LINEA`) como referencia de un diseño que funciona.

## Valores

Vacío a propósito: ningún valor entra sin la tabla del fabricante.

| Fabricante y apilado | Capas | Impedancia | Capa | Ancho (mm) | Separación (mm) | Fuente y fecha |
| -------------------- | ----- | ---------- | ---- | ---------- | --------------- | -------------- |
| Por elegir | 4 | 90 Ω diferencial | Externa | — | — | — |
| Por elegir | 4 | 100 Ω diferencial | Externa | — | — | — |
| Por elegir | 4 | 50 Ω simple | Externa | — | — | — |
| CM4 IO (extraído) | — | — | — | — | — | Prueba IFZ-LINEA |
