# Revisión independiente de la candidata circular

6 de diciembre de 2026. Base del código: `origin/main efbf65e`. Revisión de ingeniería, no autorización de fabricación.

## Primera candidata: `d864da95a328…`

La PCB derivada de Seeed XIAO ESP32-S3 Sense v1.51 tiene un **círculo nativo de 60 mm**, con centro KiCad `(148,5011; 122,8646)` y radio `30 mm`. KiCad 10.0.8 obtiene un contorno cerrado único. La caja del polígono aproximado mide ligeramente menos: no debe confundirse con el diámetro definido por la primitiva nativa.

Una comparación independiente por objetos de texto comprobó que **2.270 objetos que no son Edge.Cuts coinciden byte a byte**, en el mismo orden, con la fuente. Coinciden además los hashes de los cuatro esquemas y del `.kicad_pro`. Esto es una comprobación más amplia que comparar sólo centros y cantidades: incluye los campos, el ruteo, zonas, rellenos y reglas guardados. Se retiraron 66 objetos Edge.Cuts y se añadió un círculo. El hash de la PCB fuente sigue siendo `d20724aa7198…`; el de esta candidata es `d864da95a328f4ecaa7579983a47b67ab946b0f9d035853976e36ac607972bc8`.

La lectura independiente con pcbnew confirma 71 huellas, 313 pads, 1.398 objetos de pistas/vías, 16 zonas y cuatro capas de cobre. **Huellas no significa 71 componentes a comprar:** el conteo incluye pads de montaje, logotipos, puntos de prueba y la huella de terminales de la propia XIAO.

| Pieza comprobada en el CAD | Alcance que acredita |
| --- | --- |
| U1 ESP32-S3R8 + U5 GD25Q64ENIGR | Procesador, PSRAM integrada y flash externa del circuito fuente conservados |
| U3 SGM6029CYG/TR | Regulación del circuito fuente conservada; no es un regulador rediseñado ni un presupuesto de potencia cerrado |
| U4 SGM40567-4.2XG/TR + BAT0/VBAT | El cargador y la entrada de batería ya existían; no se añadió ni conectó una batería nueva |
| USB0 UBF31-0171 | Entrada VBUS, CC1/CC2, D+/D− y masas conservadas |
| J3 DF40C-30DP-0.4V(51) | Conector host de expansión con DVP/SCCB y alimentación; **la PCB de cámara y el sensor no están recreados en esta candidata** |
| ANT1 U.FL-R-SMT-1 | Conector y redes de antena externa conservados; no demuestra adaptación RF ni alcance tras cambiar el sustrato |

## Contraejemplos y límites observados

1. **No es una distribución circular optimizada.** El núcleo original queda agrupado en el extremo norte para conservar acceso USB y ruteo. El sector sur tiene gran área libre. Se modeló una forma circular conservando electrónica existente; no se diseñó toda la electrónica desde cero ni se minimizó diámetro.
2. **Conservar el cobre guardado no sustituye rellenar las zonas con el contorno nuevo.** Se encontraron 16 vértices de cuatro contornos editables GND fuera del círculo, hasta 1,9222 mm. Sin embargo, los 19.793 vértices del relleno *guardado* están dentro, con margen mínimo de 0,672826 mm. Ambos hechos son compatibles: el contorno de zona y su relleno son objetos distintos. El DRC posterior de Motores usa `--refill-zones`; su evidencia debe prevalecer sobre el margen del relleno guardado.
3. **El USB requiere una comprobación mecánica.** La boca se colocó tangente al norte. Dos esquinas de la caja geométrica del cuerpo sobresalen radialmente unos 0,3938 mm; el cobre y pads permanecen dentro. Ese saliente puede ser necesario para insertar el cable y no se interpreta como una infracción de cobre. La caja CAD no demuestra espacio para el sobremolde de un conector real ni para su inserción en la carcasa.
4. **Radio y función siguen abiertas.** Conservar redes y tramos RF no conserva automáticamente el comportamiento electromagnético al agregar sustrato y cambiar el entorno. No se midieron imagen, BLE/GATT de un sensor concreto, Wi-Fi concurrente, corriente pico ni temperatura. La expansión de cámara requiere identificar el lote exacto.
5. **Hay anotaciones de fabricación en la fuente fuera del contorno.** El gráfico nativo las conserva. La vista de entrega puede omitirlas sólo visualmente; esto no limpia el CAD, no elimina hallazgos ni cambia las salidas de fabricación.

## Motores y alcance de aceptación

Los reportes de Motores sobre copias del proyecto completo registran KiCad 10.0.8, ERC y DRC con relleno y paridad. La primera candidata registra 200 entradas en `violations`, 74 en `schematic_parity` y ninguna en `unconnected_items`; el ERC conserva 589 entradas. Entre los códigos DRC hay `shorting_items`, `clearance`, `starved_thermal`, `hole_to_hole` y avisos de biblioteca/serigrafía. El reporte también conserva comprobaciones ignoradas del proyecto fuente. **Cero conexiones pendientes no es cero hallazgos ni funcionamiento demostrado.**

La diferencia numérica frente a la fuente no se declara mejora. La forma cambió, hay comprobaciones ignoradas y el diseño conserva problemas heredados. Se requiere revisar qué corresponde al circuito real y qué a representaciones de la referencia, con evidencia y sin excluir reglas para que desaparezcan.

Esta entrega puede aceptarse como **candidata CAD revisable** con funciones previstas y límites visibles. No satisface todavía un criterio de PCB lista para fabricar o de cámara + sensores funcionando. La revisión de zonas descrita a continuación conserva la primera, recibe otro hash y usa los mismos datos de entrada; no se le atribuye la firma de conservación byte a byte de esta primera derivación.

## Representación intermedia rechazada: `c8d5fad10d6f…`

Motores produjo una hija distinta, `c8d5fad10d6feb6767c74a5b1fcfca9e813badb55e74a000da91e2c10b62396d`, recortando cuatro contornos GND con una intersección poligonal inscrita y recalculando rellenos. La comparación independiente nativa de KiCad confirma igualdad de las propiedades comprobadas de **71 huellas, 313 pads, 1.398 pistas/vías y 16 zonas**, incluidos taladros, capas, nets, geometría de arcos, bloqueos, alivios térmicos y propiedades de keepout. Sólo los contornos de cuatro zonas GND cambian. No se le atribuye igualdad byte a byte de todo el archivo: la serialización normaliza formato.

**Contraejemplo que impidió aceptar esta representación:** al leerla con KiCad 10.0.8 apareció el aviso de estrategia de relleno heredada y conversión por mejor esfuerzo. Los contornos de zona quedaban a un mínimo de **0,500001835 mm** del círculo, pero el relleno interpretado tenía **21.637 vértices**, de los cuales **369** quedaban a menos de 0,5 mm: mínimo **0,461921337 mm**. No eran los 22.566 vértices y el mínimo 0,5000215 mm del archivo intermedio serializado antes del injerto de zonas. Se rechazó como representación final y se conservó fuera de la carpeta CAD de entrega, como `transporte-legacy-rechazado.kicad_pcb`.

La evidencia de ese rechazo está en `revision-independiente/recorte-semantica-y-geometria.json`. No se ocultó la diferencia entre representaciones ni se modificó CAD desde la revisión independiente.

## Candidata final revisada: `d63d9319261e…`

La representación final usa formato nativo KiCad 10 y conserva el bloque `setup` y el `.kicad_pro` originales. Su hash es **`d63d9319261eadd1eebc725a0404499494975e8aaf71cc225356e091dadd401c`**. La revisión independiente se ejecutó con KiCad 10.0.8 sobre **copias temporales completas** de los dos proyectos, incluyendo PCB, proyecto y esquemas. Los hashes de ambos originales y de las copias cargadas no cambiaron al leerlos.

La firma semántica comprobada sigue siendo `eb044d8d1a6dbfc94182f5a3397d2b0ce2fafab23515b9d26891854885fdf2a3`: coinciden 71 huellas, 313 pads, 1.398 pistas/vías y las propiedades verificadas de las 16 zonas. Sólo difieren cuatro contornos GND. Éstos se intersectaron con un polígono inscrito de 128 lados y radio nominal 29,5 mm; no se movieron componentes ni se rediseñó el circuito.

Al **releer el archivo final**, se midieron 22.566 vértices de relleno, margen radial mínimo **0,5000215268 mm** y **cero vértices a menos de 0,5 mm** del círculo. El mínimo de los contornos editables de zona es 0,5000018353 mm. La discrepancia de la representación rechazada quedó resuelta en esta lectura. El margen de 0,5 mm es una condición de desarrollo, no una tolerancia ni una aprobación del fabricante.

Motores volvió a ejecutar ERC, DRC con relleno y paridad, y exportación de netlist sobre este hash. Resultado: **200 violaciones DRC + 74 entradas de paridad = 274**, **589 entradas ERC** y cero `unconnected_items`. El `rulesHash` es `b88d1c92d0d00a7eb371b3af43cdc1607cdbd79375c211b55fb70d05dcadf2af`, igual al padre; las comprobaciones ignoradas del proyecto se mantienen visibles. La suite HTTP sobre el proyecto importado reprodujo esos resultados y midió analíticamente **60 × 60 mm**. Estos resultados acreditan geometría y trazabilidad de una candidata con hallazgos; **no acreditan fabricación, alimentación bajo carga, imagen ni conexión BLE/Wi-Fi real**.

## Evidencia reproducible y vista

Carpeta de evidencia: `.pcbqa-state/agentes-unificados-20261206/camara-wifi-ble/`.

- `revision_independiente.mjs` y `revision-independiente.json`: igualdad de objetos no Edge.Cuts, círculo nativo y hashes de proyecto.
- `revisar_circular.py` y `revision-independiente/geometria-y-redes.json`: conteos, piezas clave, redes, cajas y geometría de USB.
- `revision_zonas.py`, `revision_rellenos.py`, `revision-independiente/zonas.json` y `rellenos.json`: distinción entre contornos de zona y relleno guardado.
- `verificar-circular/{verificacion,drc,erc}.json`: resultados de los motores; no se reemplazan por una explicación de IA.
- `revision_semantica.py` y `revision-independiente/recorte-semantica-y-geometria-final.json`: lectura final independiente, firma semántica, margen real de relleno y hashes de originales/copias antes y después.
- `verificar-recorte-nativo-final/{verificacion,drc,erc}.json`, `recorte-validacion-final.json` y `suite-circular-final.json`: motores nativos y suite HTTP del hash final.
- `revision-independiente/circular-60mm-acotada.svg` y `.png`: vista provisional de la primera candidata `d864da95…`, no del hash final. Se revelaron textos y omitieron anotaciones generales únicamente en una copia exclusiva de render; se añadió la leyenda «CANDIDATA CAD · NO FABRICAR». No son archivos de fabricación ni prueba del estado final de las zonas.
- `revision-independiente/circular-final-60mm-acotada.svg` y `.png`: vista final desde una copia del hash `d63d9319…`, con referencias reveladas y diámetro acotado. El SVG incluye SHA-256 completo en sus metadatos y una leyenda abreviada visible. `render_final.py` y `exportacion-final.json` registran exportación KiCad, conversión SVG→PNG e inmutabilidad del proyecto original. El viewport y la omisión de anotaciones de fabricación son sólo del render. Las referencias mantienen las posiciones de la fuente y pueden solaparse en el núcleo denso; no se redistribuyeron huellas ni se presenta como plano de fabricación.
