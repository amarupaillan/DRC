# Cámara circular con Wi-Fi y conexión a sensores BLE

Fecha: 2026-12-06. Base del software: `origin/main efbf65e`. El usuario pidió PCB circular y Bluetooth para conectarse a sensores; delegó las restantes decisiones preliminares. Esta ficha describe una candidata CAD real y sus pendientes, sin aprobar fabricación ni funcionamiento.

## Decisión y archivos reales

Se derivó la placa principal **Seeed Studio XIAO ESP32-S3 Sense v1.51** a un contorno circular nativo **de 60 mm de diámetro**. Conserva el circuito ESP32-S3R8, cuatro capas de cobre, USB-C, antena externa U.FL y conector J3 para la expansión Sense. Bluetooth se plantea como cliente BLE/GATT; el circuito de radio ya existe en el procesador y no necesita añadir un detector externo. Faltan los modelos y servicios GATT de los sensores para escribir y comprobar ese firmware.

La cámara queda en la **expansión comercial Sense externa**, conectada a J3. No se dibujó un sensor ficticio en la placa principal. El objetivo preliminar es una expansión con **OV5640 de foco fijo**: Seeed informa una transición de OV3660 a OV5640 y posibles lotes con cualquiera de ellos. Hay que identificar el conjunto comprado y su flexible antes del montaje. La medida publicada del conjunto Sense, 21 × 17,8 × 15 mm, es una referencia comercial; no sustituye medir la envolvente de esta nueva PCB con expansión, cable y antena. [Documentación de Seeed](https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/).

Los entregables locales están en `.pcbqa-state/agentes-unificados-20261206/camara-wifi-ble/`:

- `candidata-circular/cad/`: PCB, proyecto y los cuatro esquemas nativos completos, más atribución.
- `candidata-circular/derivacion.json`: geometría, filiación, hashes, alcance y método de construcción.
- `candidata-circular/bom.tsv` y `conexiones.json`: inventario exportado de la netlist real. Conserva DNP y exclusiones; no es una lista depurada de compra y no inventa MPN ausentes.
- `verificar-sense-v1.51/` y `verificar-circular/`: copias, argumentos, versión KiCad 10.0.8, reportes originales y hashes.
- `suite-circular.json`: recorrido HTTP real de la suite integrada sobre la revisión importada.

Fuente PCB SHA256: `d20724aa7198a897871cc1ce87f1a322d0b9cf77521fd2fc4ccda61bc5e4af6c`.

Candidata circular SHA256: `d864da95a328f4ecaa7579983a47b67ab946b0f9d035853976e36ac607972bc8`.

Importación de la fuente: `run-20261206132807-443984`; importación circular: `run-20261206132817-881f84`. Ambas pertenecen al proyecto real `14d1f938-c36f-4259-938b-026dd144a995`; la candidata no es un dato sembrado de demo (`isSampleData: false`). Es una derivación pendiente de revisión, no una aprobación de plan o de placa.

## Por qué 60 mm y qué se conservó

Se tomaron del CAD las posiciones y cajas de pads, pistas, vías y cuerpos. Se mantuvo el USB en la tangente norte, permitiendo que su boca sobresalga. U9 representa los terminales de la propia placa XIAO; no se trata como un segundo módulo físico. Con un margen geométrico de desarrollo de 0,5 mm, el radio mínimo calculado fue **20,5869805 mm**, restringido por el cuerpo de K1. Se redondeó el diámetro necesario a decenas y se añadió un paso de 10 mm: **60 mm**. El resultado no pretende ser mínimo ni incluye carcasa o autonomía.

La copia sólo retiró 66 objetos de `Edge.Cuts` y añadió un `gr_circle`; no movió piezas. Coinciden las firmas geométricas de **313 pads, 1.398 pistas y vías, 71 huellas y 16 contornos de zona**. El margen mínimo de los pads/pistas/cuerpos comprobados es 0,8684515 mm. El análisis independiente de los rellenos almacenados encontró 19.793 vértices, ninguno fuera del círculo y un margen mínimo distinto de 0,672826 mm. La firma de contornos de zona no es una firma de su cobre rellenado.

KiCad poligoniza las curvas y su caja aproximada subestimaba este círculo en micras. El medidor integrado ahora obtiene centro y radio del único círculo nativo, incluyendo una guarda contra `Edge.Cuts` en huellas. Conserva la cota exterior en la grilla de 1 nm; esta candidata mide **60 × 60 mm**. Un control real rechaza una abertura de 59,999 mm y conserva una abertura exacta de 60 mm como margen cero, sin sustituir alturas o tolerancias desconocidas.

La expansión, los salientes del USB, el coaxial, la antena y los sensores externos no están contenidos por el simple diámetro. Se necesita una ficha mecánica con sus cotas y fuentes para comprobar el producto montado.

## Ensayos y hallazgos abiertos

La referencia oficial y la candidata se comprobaron con la misma versión y reglas; sus `rulesHash` coinciden. La CLI externa usó DRC con `--refill-zones` y `--schematic-parity`: fuente 320 entradas totales y candidata 274. Ambas tienen ERC con 589 entradas y netlist exportada. La diferencia no demuestra mejora funcional ni autoriza retirar reglas.

La suite HTTP `b8b60aa7-9de4-4f96-80b9-057af88a6ad2` ejecutó sobre la candidata importada **DRC, ERC, paridad, exportación de netlist y medición CAD**. Registró 200 entradas DRC más 74 de paridad, y 589 ERC. Su DRC usa el vector fijo de la app, **sin** `--refill-zones`; la CLI externa y la suite son evidencias de alcance diferente. Permanecen, entre otros, cortos/separaciones en polígonos de USB0 y diferencias heredadas de bibliotecas/esquema. No hay una placa sin hallazgos.

La inspección estática GPS/TMP36 no corresponde a esta familia y aparece no ejecutada, con su motivo. Encaje no se ejecuta sin ficha de esta revisión. SPICE y Monte Carlo requieren modelos de fuente/cargas/circuito y perfiles declarados aplicables; no se atribuyen a esta placa los resultados de un divisor de ejemplo. Banco y laboratorio permanecen pendientes.

Se conservó además `candidata-circular-rellena/`, una nueva copia con `ZONE_FILLER` de KiCad. Su hash es `451f7e2f38ae5402ef76401f7463522c002d10df7f541e5b32b50fd1162c3338`. Conserva piezas, pads, pistas, vías y contornos de zona, pero recalcula el relleno: 22.631 vértices, ninguno fuera y margen mínimo 0,0055088 mm. **No se incorporó como mejora**: estar dentro del círculo no satisface por sí solo el margen preliminar de 0,5 mm, ni demuestra continuidad. El diseño de zonas y su margen de fabricación requieren revisión antes de fabricar.

### Única iteración acotada de planos GND

Por indicación del coordinador se recortaron únicamente las cuatro zonas GND afectadas mediante intersección nativa con un polígono regular inscrito de 128 lados y radio 29,499998 mm. Su sagita máxima es 0,00888485 mm. Se recalcularon sus rellenos manteniendo pistas, vías, pads, huellas, redes y propiedades de zona. No se relajó ninguna regla ni se añadieron exclusiones.

La representación final está en **`candidata-circular-zonas-recortadas/cad/`**, PCB SHA256 **`d63d9319261eadd1eebc725a0404499494975e8aaf71cc225356e091dadd401c`**. La medición nativa encontró **22.566 vértices de relleno**, ninguno con margen inferior a 0,5 mm; el margen mínimo es **0,5000215268 mm**. El contorno sigue siendo el mismo círculo nativo de 60 mm. El recorte modifica el plano de retorno; no prueba integridad de señal ni radio.

Se rechazaron dos representaciones técnicas del mismo recorte: `c132…` normalizaba el `setup` y autoguardaba el `.pro` al serializar; `c8d5…` injertaba zonas de KiCad 10 bajo un encabezado antiguo y su reinterpretación de rellenos reducía el margen a 0,4619 mm. Se conservaron fuera de `cad/` como evidencia. La versión final usa representación nativa KiCad 10, con el bloque `setup` y el proyecto originales restaurados byte a byte; no se afirma igualdad textual de los demás objetos reserializados, sino preservación semántica medida.

KiCad 10.0.8 comprobó la versión final con los mismos argumentos de la CLI: **274 entradas DRC totales, 74 de paridad, cero `unconnected_items` y 589 entradas ERC**. `rulesHash` vuelve a coincidir exactamente con la base: `b88d1c92d0d00a7eb371b3af43cdc1607cdbd79375c211b55fb70d05dcadf2af`. Se conservaron intactos los seis archivos CAD de la fuente oficial. `recorte-validacion-final.json` y `verificar-recorte-nativo-final/` contienen la comprobación. Este cierre acepta la condición geométrica del recorte para revisar la candidata; siguen abiertos todos los hallazgos eléctricos y de fabricación.

La candidata final se importó como revisión `60dc45c1-a43a-43bc-8461-f5007cd6599a`, DRC `run-20261206133727-4bcc9f` y ERC `run-20261206133729-d443d5`, con filiación a la primera circular. Su suite HTTP **`631c57c8-b480-42c1-b726-2ce03dcedd0e`** terminó con los mismos 200 hallazgos DRC y 74 de paridad, 589 ERC, netlist exportada y medidas analíticas 60 × 60 mm; conserva los ensayos no aplicables o sin entradas como no ejecutados. La evidencia está en `suite-circular-final.json`. La revisión independiente confirmó propiedades y geometría del circuito, el recorte de sólo cuatro outlines GND y el margen del relleno.

## Pinout, radio y alternativas

La netlist real identifica J3 como `DF40C-30DP-0.4V(51)`. Conserva, entre otras, las redes DVP de reloj/datos y control: J3.6 `IO10/XMCLK`, J3.9 `IO13/DVP_PCLK`, J3.22 `IO47/DVP_HREF`, J3.23 `IO38/DVP_VSYNC`, J3.24 `IO39/CAM_SCL`, J3.25 `IO40/CAM_SDA`; J3.18/19 `VCC_3V3`. La tabla completa queda en `pinout-J3.json`. Es evidencia del host; no demuestra el mapa del flexible ni las alimentaciones internas de cualquier cámara. [Esquema oficial v1.51](https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/new-res/202003753_XIAO%20ESP32S3%20Sense_V1.51_SCH_260611.pdf).

El ESP32-S3 ofrece Wi-Fi 2,4 GHz y Bluetooth LE; no se presupone Bluetooth Classic. La coexistencia comparte una radio y reparte tiempo. Wi-Fi STA conectado con BLE conectado es un escenario soportado; resolución, imágenes por segundo, latencia GATT y pérdida de muestras necesitan medirse conjuntamente. [Coexistencia en ESP-IDF](https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/api-guides/coexist.html).

Este CAD usa antena externa U.FL, no la antena impresa de WROOM-1. La regla de separación de 15 mm de una antena impresa de módulo no se transfiere automáticamente al coaxial y dipolo de XIAO. Para una futura arquitectura distinta se puede catalogar `ESP32-S3-WROOM-1-N8R8` o su variante `1U`, con 8 MB de flash/PSRAM y diferencias de antena y tamaño. Exige nuevo pinout, alimentación, huellas y ruteo; no es un reemplazo directo del circuito Seeed. [Hoja de datos WROOM-1/1U](https://documentation.espressif.com/esp32-s3-wroom-1_wroom-1u_datasheet_en.pdf), [guía de layout](https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/pcb-layout-design.html).

CM4/CM5 sigue disponible para una cámara CSI con Linux y más cómputo. El catálogo local ya conserva CSI CAM0 y Camera Module 3 Standard. Una variante concreta CM5 con radio es `CM5104032` (4 GB, eMMC 32 GB, SC1595); el módulo mide 55 × 40 mm y su antena impresa requiere espacio y corte de plano. El compositor actual sólo entrega envolvente rectangular de al menos 140 × 90 mm, por lo que no se presenta como generador circular compacto disponible. La ruta Seeed permitió generar este círculo sin inventar un nuevo circuito CSI. [Datos oficiales CM5](https://datasheets.raspberrypi.com/cm5/cm5-datasheet.pdf).

## Licencia y siguiente comprobación

El ZIP oficial descargado se identifica por SHA256 `fe511942c4654e92dd0b7e8d198f4d5307c87ee843a00bf9dc749c745a92a88a`. Las hojas del propio CAD y su PDF declaran **CC BY-SA 4.0**. La derivación conserva autor, fuente, licencia y fecha en `ATRIBUCION.txt`; no usa la licencia MIT del repositorio agregador para atribuírsela al ZIP. [Descarga oficial](https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/res/XIAO_ESP32S3-Sense_V1.51_SCH%26PCB_260611.zip), [licencia](https://creativecommons.org/licenses/by-sa/4.0/).

Antes de atribuir funcionamiento faltan: modelo exacto de sensor BLE y sus UUID/GATT, expansión/flexible de cámara identificados, firmware, alimentación USB bajo captura/transmisión y coexistencia, diseño de plano y borde de cobre, alturas y fijaciones, temperatura, pruebas de radio con antena/carcasa final y revisión de todos los hallazgos. Los resultados físicos requieren una placa e instrumentos; la IA no los deduce de DRC.
