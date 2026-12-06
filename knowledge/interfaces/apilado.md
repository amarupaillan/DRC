# Apilados con impedancia controlada

El ancho y la separación de un par dependen del apilado: espesor del dieléctrico, material y peso del cobre. Por eso no se fijan en la ficha de interfaz: salen de la tabla del fabricante elegido.

## Procedimiento

1. Elegir fabricante y apilado de impedancia controlada (4 y 6 capas). Copiar su tabla con fecha y enlace.
2. Para cada impedancia que piden las fichas (90 Ω y 100 Ω diferencial; 50 Ω simple), obtener ancho y separación en la capa externa y en la interna. Usar la calculadora del fabricante; contrastar con la calculadora de KiCad.
3. Registrar los valores en la tabla de abajo y en la configuración de clases de red del proyecto (`.kicad_pro`).
4. Extraer también el apilado de la CM4 IO (prueba `IFZ-LINEA`) como referencia de un diseño que funciona.

## Valores

Actualizado el 2026-12-06. Los anchos de JLCPCB no están publicados: salen de su calculadora con el apilado elegido. Lo que sí está medido es la CM4 IO, que funciona.

### CM4 IO (extraído de la nota de la placa y de sus clases de red)

| Impedancia | Ancho (mm) | Separación (mm) | Frecuencia de diseño | Clase en el `.kicad_pro` |
| ---------- | ---------- | --------------- | -------------------- | ------------------------- |
| 50 Ω simple | 0,13 | — | 3 GHz | 50R |
| 90 Ω diferencial (USB, PCIe) | 0,147 | 0,253 | 2,5 GHz | 90R |
| 100 Ω diferencial (HDMI, Ethernet, MIPI) | 0,127 | 0,253 | 2 GHz | 100R y HDMI |

4 capas (F, In1, In2, B), 1,56 mm, 1 oz por dentro y por fuera, FR4 con TG ≥ 130. La nota no dice el dieléctrico entre capas: para repetir estos anchos hay que pedir al fabricante un apilado que dé estas impedancias con estas medidas, o recalcular. `pcb disenar` copia estos anchos a las clases USB2, USB3, PCIE, HDMI, ETH y MIPI de la placa nueva.

La CM5 IO usa las mismas medidas (clases 90R, 100R y HDMI de su `.kicad_pro`).

### JLCPCB, 4 capas de 1,6 mm (jlcpcb.com/impedance, consultado el 2026-12-06)

Todos: cobre externo 0,035 mm, interno 0,0152 mm, máscara con Dk 3,8. Tolerancia de impedancia ±10 %.

| Código | Preimpregnado (mm, Dk) | Núcleo (mm, Dk) |
| ------ | ---------------------- | --------------- |
| JLC04161H-7628 | 0,2104, 4,4 | 1,065, 4,6 |
| JLC04161H-3313 | 0,0994, 4,1 | 1,265 |
| JLC04161H-1080 | 0,0764, 3,91 | 1,265 |
| JLC04161H-2116 | 0,1164, 4,16 | 1,265 |

**Para usar un apilado de JLCPCB:** calcular en su calculadora ancho y separación para 90 Ω y 100 Ω diferencial en la capa externa con el preimpregnado elegido, registrar aquí el resultado con fecha, y cambiar las clases del `.kicad_pro`. Los bloques copiados de la CM4 IO conservan sus anchos; con otro apilado hay que revisar sus pares.

| Fabricante y apilado | Impedancia | Capa | Ancho (mm) | Separación (mm) | Fuente y fecha |
| -------------------- | ---------- | ---- | ---------- | --------------- | -------------- |
| JLC04161H-7628 | 90 Ω diferencial | Externa | — | — | Por calcular |
| JLC04161H-7628 | 100 Ω diferencial | Externa | — | — | Por calcular |
| JLC04161H-7628 | 50 Ω simple | Externa | — | — | Por calcular |
