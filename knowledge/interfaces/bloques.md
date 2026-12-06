# Bloques de referencia para interfaces rápidas

El agente no rutea un par rápido desde cero: inserta un bloque con el esquema y el ruteo de un diseño probado en hardware, y solo rutea la unión con la fuente.

## Fuente: placas de pruebas de Raspberry Pi

Raspberry Pi publica en KiCad las placas de pruebas de sus Compute Module, en su [página de archivos de diseño](https://pip.raspberrypi.com/categories/1098-design-files): CM4 IO, CM4 IO USB3 y CM5 IO. La CM4 IO se diseñó en KiCad 5.99 (dato del pie de sus esquemas). Su hoja de datos lista estas hojas de esquema:

| Hoja | Bloques que contiene |
| ---- | -------------------- |
| `CM4_HighSpeed.kicad_sch` | HDMI0, HDMI1, Ethernet con MagJack, cámaras y pantallas MIPI |
| `USB2-HUB.kicad_sch` | Hub USB 2, conectores USB-A apilados, micro-USB |
| `PCIe.kicad_sch` | Conector PCIe x1 |
| `PSUs.kicad_sch` | Fuentes de alimentación |
| `RTC.kicad_sch` | Reloj de tiempo real |
| `CM4_GPIO.kicad_sch` | Cabezal GPIO |

**Licencia.** Los archivos de la placa IO se publicaron con una licencia BSD modificada según [el anuncio de Raspberry Pi](https://www.raspberrypi.com/news/compute-module-io-board-hardware-designs/). Hay que leer el archivo de licencia del zip antes de copiar bloques a este repositorio. Mientras no se confirme, los bloques se guardan fuera del repo y aquí solo se registran sus metadatos.

## Cómo convertir una hoja en bloque

1. Abrir una copia del proyecto en KiCad 10 y migrarla. Guardar el informe del DRC antes y después de migrar (prueba `IFZ-LINEA`).
2. Seleccionar el esquema y el ruteo de un bloque y guardarlo como **bloque de diseño** de KiCad 10, que conserva el ruteo además del esquema. Según el foro de KiCad no funciona dentro de hojas jerárquicas: hay que insertarlo como grupo ([hilo](https://forum.kicad.info/t/pcb-design-block-usage/64686)).
3. Registrar para cada bloque: hoja de origen, piezas, clase de red de cada par, apilado del diseño original y desfase y vías medidos en el original.
4. Probar la inserción en una placa de prueba: el bloque debe pasar el DRC con la [plantilla de reglas](plantillas/interfaces.kicad_dru) y los [verificadores](verificadores.md).

**Límite.** Un bloque copiado conserva el ruteo para el apilado del diseño original. Si la placa nueva usa otro apilado, hay que recalcular anchos y separaciones ([apilado.md](apilado.md)) y volver a verificar.

## Estado

| Bloque | Origen | Estado |
| ------ | ------ | ------ |
| HDMI | CM4 IO, `CM4_HighSpeed` | Por extraer |
| Ethernet 1000BASE-T con MagJack | CM4 IO, `CM4_HighSpeed` | Por extraer |
| USB 2 con USB-A apilado | CM4 IO, `USB2-HUB` | Por extraer |
| USB 3 | CM4 IO USB3 | Por extraer |
| PCIe x1 | CM4 IO, `PCIe` | Por extraer |
| Cámara y pantalla MIPI | CM4 IO, `CM4_HighSpeed` | Por extraer |
| microSD | CM4 IO | Por extraer |
