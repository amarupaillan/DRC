# Verificadores propios para pares rápidos

El DRC de KiCad revisa separaciones, desfase y número de vías (ver la [plantilla](plantillas/interfaces.kicad_dru)). Estas comprobaciones no las cubre y se implementan como código propio que lee el `.kicad_pcb`, con las zonas ya rellenadas. Prueba del catálogo: `IFZ-GEOM`.

Cada verificador devuelve, por par: `cumple`, `no_cumple` o `no_ejecutado` (con el dato que faltó), y la coordenada del problema para marcarla en la vista 2D/3D.

| ID | Qué comprueba | Criterio | Fuente |
| -- | ------------- | -------- | ------ |
| **V-REF** | Plano de referencia continuo bajo cada segmento del par, en la capa adyacente | Ningún segmento sobre un hueco o una división del plano. Si cruza una división, debe haber un condensador de costura de 1 µF o menos junto al cruce | TI-HS §2.4 |
| **V-COSTURA** | Vías de retorno donde el par cambia de capa | Al menos una vía de tierra a menos de 5,08 mm de las vías de señal, en posición simétrica | TI-HS §2.4 |
| **V-VIAS** | Mismo número de vías en P y en N | Conteo igual por miembro del par | TI-HS §3.9 |
| **V-SERIE** | Componentes en serie sobre el par (acoplo AC, resistencias de 0 Ω) | Tamaño 0603 o menor (preferible 0402) y ubicados a la misma altura en P y N | TI-HS §3.10 |
| **V-ESD** | Protección junto al conector | La ESD es el primer componente del par desde el conector; distancia al conector registrada. El umbral en mm queda **por definir** con la placa de referencia | TI-HS §3.14 |
| **V-STUB** | Ramas y puntos de prueba sobre el par | Ninguna rama ni punto de prueba | TI-HS tabla A-3 |
| **V-CURVA** | Ángulo de cada curva del par | Mayor a 135° | TI-HS §3.11 |
| **V-ACOPLO** | Condensadores de acoplo AC en el lado correcto | En PCIe con CM4: en RX, junto al TX del dispositivo. En USB 3: en TX | CM4-DS §2.3; TI-HS §3.10 |

**Calibración obligatoria.** Antes de usar un verificador en una placa nueva, se corre sobre la CM4 IO (diseño probado en hardware). Si marca fallas en ella, se revisa el verificador antes que la placa.

**Lo que no cubren.** Impedancia real, pérdidas, diafonía y margen en el receptor. Eso requiere simulación del canal o medición, y queda como pendiente en la entrega.
