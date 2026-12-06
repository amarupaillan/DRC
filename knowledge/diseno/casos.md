# Casos resueltos

Creado el 2026-12-06. Cada caso se reproduce con los comandos indicados y sus números deben salir iguales; si no, algo cambió en el extractor o el compositor.

## Caso 1 · Ida y vuelta de la CM4 IO

`pcb disenar knowledge/diseno/fichas/cm4io-ida.json DIR` y luego `pcb evaluar-diseno cm4io DIR/cm4io-ida.kicad_pcb`.

| Medida | Resultado |
| ------ | --------- |
| Tiempo de composición | 0,4 s |
| Redes con los mismos pads que la original | 247 de 247 |
| Huellas en la misma posición y giro | 151 de 151 |
| Pistas y vías conservadas | 6.436 de 6.436 (5.655 pistas, 781 vías) |
| Zonas, dibujos y textos de placa | 27 zonas, 21 líneas y arcos, 4 polígonos y 59 textos: igual que la original |
| Contorno y agujeros | 160 × 90 mm, 8 agujeros |
| Redes unidas por cobre | 201 de 204; 2 dependen de zonas y 1 (`/PCIe-connector/+3.3v`) aparece partida también en la original |

**Qué prueba.** Extraer en bloques y volver a componer no pierde nada. La red del PCIe se confirma con el DRC en el PC de ejecución.

## Caso 2 · Placa base más chica con bloques de la CM4 IO

`pcb disenar knowledge/diseno/fichas/cm4-mini.json DIR`: 140 × 90 mm, radio 3 mm, 4 agujeros M2.5, 12 bloques (módulo, Ethernet, HDMI ×2, hub USB, entrada de 12 V al borde este, microSD al borde este, fuente de 5 V, GPIO).

| Medida | Resultado |
| ------ | --------- |
| Tiempo | 0,5 s |
| Huellas | 92 de 151 (incluye los 4 agujeros) |
| Bloques en su borde | Ethernet, HDMI y hub USB en el sur (como en la original); entrada de 12 V y microSD giradas 90° al este |
| Bloques interiores movidos | fuente y sus pasivos a 14 mm de su lugar; interruptor de la microSD a 2,8 mm |
| Conexiones | 205 redes con los mismos pads que la original (de las piezas presentes) |
| Pistas | 4.552 conservadas; 454 descartadas por quedar entre bloques movidos o hacia bloques ausentes |
| Ruteo | 109 de 126 redes completas; 14 por rutear (señales de la microSD, `+5v`, ID_SC/ID_SD); 3 dependen de planos |
| Verificadores | Sin hallazgos en V-VIAS, V-CURVA, V-STUB ni V-REF; **V-COSTURA**: un par USB 2 queda sin vía de tierra a menos de 5,08 mm, porque las vías de costura estaban en un bloque que no se incluyó |

**Qué prueba.** La placa nueva conserva el ruteo probado de las interfaces rápidas (los pares HDMI, Ethernet, USB y MIPI siguen unidos) y el sistema dice exactamente qué falta: 14 redes para Freerouting y una vía de costura.

**Primer intento fallido, y por qué sirvió.** Con 120 mm de ancho el compositor respondió «No cabe el bloque usb-hub en el borde S (U4 choca con microsd)». El borde sur necesita 43 + 19 + 35 mm para HDMI, Ethernet y hub, más los agujeros. Se pasó la entrada de 12 V y la microSD al borde este y se agrandó a 140 mm.

## Caso 3 · Calibración de los verificadores

`pcb verificar-diseno` sobre las dos placas probadas. Regla de [verificadores.md](../interfaces/verificadores.md): si marca fallas en un diseño probado, se corrige el verificador antes de juzgar placas nuevas.

| Placa | Pares | Resultado final |
| ----- | ----- | --------------- |
| CM4 IO (zonas rellenas) | 38 pares, 76 redes | 0 hallazgos en V-VIAS, V-COSTURA, V-CURVA, V-STUB, V-REF |
| CM5 IO (zonas rellenas) | 32 pares, 64 redes | 0 hallazgos en los mismos verificadores |

Lo que cambió al calibrar:

| Hallazgo falso | Causa | Corrección |
| -------------- | ----- | ---------- |
| V-CURVA de 6° y 135° en la CM4 IO | Tramos de 0,01–0,03 mm, restos de edición | Se ignoran tramos de menos de 0,05 mm |
| V-CURVA de 135° exacto | Una curva de 45° deja 135° interiores, y TI la acepta | Criterio ≥ 135° |
| V-CURVA de 90° en la CM5 IO | Rutea con arcos y se medía la cuerda | Se usa la tangente del arco |
| V-CURVA de 0° en la CM5 IO | Dos tramos superpuestos | Ángulos menores a 1° son cobre duplicado |
| V-STUB en USB 2 de la CM5 IO | El USB-C lleva D+ en las dos caras: la rama es obligatoria | Se acepta la rama si un conector tiene dos pads de la misma red |
| V-REF en 57 redes de la CM4 IO | Despeje del plano alrededor de vías y pads pasantes | No se exige plano a menos de r + 0,5 mm de una vía ni a r + 1 mm de un pad pasante |
| V-REF en DSI0 y CAM0 | Cruzan huecos reales de 0,5 mm bajo el módulo | Se exige plano en cruces de 1 mm o más; los menores se informan en la nota |
| V-ESD en USB-A y HDMI | La CM4 IO no lleva ESD ahí | La ausencia se informa como `no_ejecutado`; si hay ESD, debe ser lo primero desde el conector |

**Datos de diseño que salieron de la calibración** (también en [ubicacion.md](ubicacion.md)): la CM4 IO pone la TPD4EUSB30 a 3 mm del MagJack pero a 20 mm del micro-USB, y no lleva ESD en USB-A ni en HDMI.
