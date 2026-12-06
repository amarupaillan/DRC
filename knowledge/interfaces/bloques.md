# Bloques de referencia para interfaces rápidas

El agente no rutea un par rápido desde cero: inserta un bloque con las piezas y el ruteo de un diseño probado en hardware, y solo rutea la unión con la fuente.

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

La CM5 IO (KiCad 9) es la segunda fuente: de ella sale el USB 3.

**Licencia.** Resuelta. Raspberry Pi permite usar, copiar, modificar y distribuir estos diseños con cualquier fin, sin garantía («AS IS»), según la sección «Design file licensing» de su sitio de documentación. Los modelos 3D de terceros quedan fuera de ese permiso. El repo guarda los datos extraídos; la geometría se vuelve a leer de `pcbqa/references/` al componer.

## Cómo se obtiene un bloque

Ya no se recorta a mano en KiCad. `pcb extraer-referencia FUENTE DIR` lee la placa probada y la parte sola en bloques:

1. Un bloque reúne piezas de la **misma hoja del esquema**, unidas por **redes de señal** y **cercanas en la placa** (menos de 6 mm entre patios).
2. El desacople y las resistencias de polarización van al bloque de la pieza más cercana con la que comparten red.
3. El ancla es el conector con más pines o, si no hay, el integrado mayor.

El resultado queda en `knowledge/diseno/referencias/<fuente>/bloques.json`, con las piezas y los puertos de cada bloque. `pcb disenar` mueve cada bloque como cuerpo rígido con sus pistas, vías y zonas. El detalle y los casos medidos están en [`../diseno/README.md`](../diseno/README.md) y [`../diseno/casos.md`](../diseno/casos.md).

**Límite.** Un bloque copiado conserva el ruteo para el apilado del diseño original. Si la placa nueva usa otro apilado, hay que recalcular anchos y separaciones ([apilado.md](apilado.md)) y volver a verificar. Mezclar bloques de la CM4 IO y la CM5 IO en una placa exige antes migrar las dos con `kicad-cli pcb upgrade`.

## Estado

Los verificadores propios dan 0 hallazgos sobre la CM4 IO y la CM5 IO originales. Falta el DRC de KiCad 10 de las placas compuestas con estos bloques: se corre en el PC de ejecución ([prompt](../../docs/pcbqa/prompts/PC-EJECUCION-DISENO.md)).

| Bloque | Origen | Estado |
| ------ | ------ | ------ |
| HDMI | CM4 IO, `CM4_HighSpeed` | Extraído (cm4io) |
| Ethernet 1000BASE-T con MagJack | CM4 IO | Extraído (cm4io) |
| USB 2 con USB-A apilado | CM4 IO, `USB2-HUB` | Extraído (cm4io) |
| USB 3 | CM5 IO, `CM5_HighSpeed` | Extraído (cm5io, bloque usb3-a) |
| PCIe x1 | CM4 IO, `PCIe` | Extraído (cm4io) |
| Cámara y pantalla MIPI | CM4 IO, `CM4_HighSpeed` | Extraído (cm4io) |
| microSD | CM4 IO | Extraído (cm4io) |
