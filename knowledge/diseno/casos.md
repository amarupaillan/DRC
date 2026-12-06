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

**Revisión del 2026-12-06 en KiCad 10.0.8.** Esta placa no abría en KiCad: al girar un bloque 90°, el compositor le ponía ángulo a las vías (`(via (at x y 90) …)`) y KiCad la rechaza («Esperando ')'»). Corregido en `sexpr.ts` con su prueba. Ya abierta, se vio además que deja C40, C42 y D4 (entrada de 12 V) bajo el cuerpo de la CM4: el compositor solo reserva el patio de los conectores del módulo (37,7 × 22,8 mm), no la placa de 40 × 55 mm. El caso 4 lo evita.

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

## Caso 4 · Portadora compacta de 117 × 90 mm, ruteada y con DRC

Encargo del 2026-12-06: «optimiza la placa raspberry a un formato más pequeño». Se conserva el contrato funcional de la `cm4-mini` (CM4, Ethernet, HDMI ×2, hub USB, entrada de 12 V, fuente de 5 V, microSD, GPIO de 40 pines) y se reduce el área. No cambia la altura: el módulo (55 mm) más los conectores del borde sur (35 mm) fijan los 90 mm.

**Idea.** Los bloques con pares rápidos (módulo, HDMI, Ethernet, hub USB) no se mueven entre sí: así sus pares siguen ruteados como en la placa probada y Freerouting no los toca. La fuente con sus pasivos, la microSD y su interruptor pasan al rincón noroeste, que estaba vacío (unos 65 × 22 mm sin cobre), y la entrada de 12 V al borde oeste, entre el GPIO y el HDMI. Después toda la placa se corre 4 mm al oeste, con la misma movida para todos los bloques. Ficha: [`fichas/cm4-compacta.json`](fichas/cm4-compacta.json).

```sh
./pcbqa/pcb disenar knowledge/diseno/fichas/cm4-compacta.json DIR
"<python de KiCad>" plataforma/scripts/rutear_freerouting.py DIR/cm4-compacta.kicad_pcb RUTEO \
  --freerouting freerouting-2.6.0.jar --informe DIR/informe.json \
  --rutear /+3.3v --rutear /+12v --ancho /+5v=0.7 --ancho /+12v=0.7 --ancho /+3.3v=0.3 --pasadas 40
cp RUTEO/cm4-compacta-ruteada.kicad_pcb COPIA.kicad_pcb   # y su .kicad_pro / .kicad_dru
"<python de KiCad>" plataforma/scripts/limpiar_colgantes.py COPIA.kicad_pcb
```

| Medida | CM4 IO | `cm4-mini` (caso 2) | `cm4-compacta` |
| ------ | ------ | ------------------- | -------------- |
| Contorno | 160 × 90 mm (14.400 mm²) | 140 × 90 mm (12.600 mm²) | **117 × 90 mm (10.530 mm², −27 % y −16 %)** |
| Abre en KiCad 10.0.8 | sí | no (vías con ángulo; abre con el arreglo) | sí |
| Piezas bajo el cuerpo de la CM4 | R4, R5 (originales) | C40, C42, D4 | ninguna |
| Ruteo | completo | 14 redes por rutear | 33 redes ruteadas por Freerouting (180 s, 40 pasadas), 4.552 pistas heredadas intactas |
| Redes sin unir (DRC con zonas rellenas) | 0 | sin rutear | **0** |
| DRC: separación | 27 | — | 9, todas dentro del MagJack U3 (heredadas, el bloque no se movió) |
| DRC: cortos, agujeros, ancho de pista | 0 | — | 0 |
| DRC: pistas colgantes | 0 | — | 3 (tramos que sí unen redes; quitarlos suelta conexiones) |

Lo demás del DRC (huellas de biblioteca, alivios térmicos, serigrafía al borde, patios solapados de la fuente) existe en la CM4 IO original con cuentas iguales o mayores.

**Fallos del camino, y qué se corrigió en `rutear_freerouting.py`.**

| Intento | Qué pasó | Corrección |
| ------- | -------- | ---------- |
| 1 | Freerouting no terminó en 25 min | El optimizador corría sin fin: queda apagado salvo `--optimizar` |
| 2 | 4.161 segmentos pasaron a 234 | Freerouting 2.6 escribe en la SES solo lo nuevo y `ImportSpecctraSES` reemplaza todo el cobre: se importa en una copia y se suman solo las pistas nuevas |
| 2 | 5 infracciones de margen con los agujeros de fijación de la CM4 | Freerouting ignora el margen propio de un NPTH (1,7 mm): se rodea cada NPTH con un área prohibida antes de exportar |
| 2 | `+3.3v` quedó en 4 islas | El informe la marca «por zona», pero en esta placa ninguna zona la une: `--rutear RED` la devuelve al ruteo |
| 3 | `+5v` y `+3.3v` ruteadas con 0,13 mm (232 y 235 mm de largo) | El proyecto deja los rieles en la clase por defecto: `--ancho RED=MM` les da clase propia en el DSN |
| 4 | Con 1,0 mm quedaron 4 redes sin rutear (no entra a los pines del conector del módulo) | 0,7 mm para `+5v` y `+12v`, 0,3 mm para `+3.3v`: 0 sin rutear |

**Lo que falta antes de fabricar.**

- **Bus de la microSD.** En la CM4 IO mide 67–76 mm y va parejo. Aquí mide 84–104 mm, y `SD_DAT3` llega a 181 mm, 77 mm más que `SD_CLK` (≈ 0,5 ns). Hay que rutearlo a mano con largos iguales antes de usar modos rápidos de la tarjeta.
- **Corriente de `+5v`.** 0,7 mm en cobre de 1 oz lleva unos 2 A con 20 °C de aumento (IPC-2221, cálculo, sin medir). La CM4 más el hub y el HDMI pueden pedir más. Lo seguro es un polígono de `+5v` desde la fuente hasta el módulo.
- **Fijación.** Quedan dos agujeros de placa en el borde oeste. El lado este se sujeta con los cuatro agujeros de la CM4, porque no hay esquina libre: es una decisión mecánica pendiente.
- **Sin esquema.** No hay ERC ni paridad esquema-placa (límite conocido del compositor).
- **Compositor.** Avisa «choca» en bloques fijados a mano que solo repiten la convivencia de la placa probada. Sigue sin reservar el cuerpo de la CM4. Las clases de potencia deberían salir de la ficha y no de la línea de comandos.

