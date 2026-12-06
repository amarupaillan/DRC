# Cámara, Wi-Fi y sensores Bluetooth sobre PCB circular

Investigación del 6 de diciembre de 2026, sobre `origin/main efbf65e`. Estado: arquitectura candidata y dependencias de construcción, **sin mediciones físicas ni autorización de fabricación**. El usuario fijó PCB circular y conexión a sensores Bluetooth; delegó las demás decisiones de diseño. El diámetro, el sensor BLE y sus características siguen sin un dato de origen. La demostración puede adoptar un diámetro propuesto explícitamente, sin presentarlo como una restricción del usuario.

## Elección para esta iteración

Reutilizar el circuito de **Seeed XIAO ESP32-S3 Sense v1.51** y su expansión Sense comercial, conservando radio, memorias, alimentación y buses; producir la revisión circular como una hija con su propio hash y medirla. Esto ofrece un caso concreto con cámara y comunicaciones sin diseñar de memoria el sensor desnudo. La revisión de CAD, la licencia aplicable a los archivos y el contenido exacto del ZIP oficial se comprueban en la evidencia de construcción; este documento no los da por aceptados.

La iteración creó una candidata de **60 mm de diámetro propuesto**, hash `d63d9319261eadd1eebc725a0404499494975e8aaf71cc225356e091dadd401c`. Conserva el núcleo original agrupado junto al USB; no es una distribución radial optimizada. Se adaptaron cuatro planos GND al círculo y se verificó un margen de relleno mínimo de 0,5000215 mm al releer el archivo. ERC/DRC todavía registran hallazgos y no se ejecutó firmware ni banco. La [revisión independiente](CAMARA-WIFI-BLE-REVISION.md) precisa qué conserva el CAD, qué se midió y qué falta; la expansión de cámara continúa siendo externa por J3.

La variante comercial es **SKU 113991115**, con 8 MB de PSRAM y 8 MB de flash. El fabricante publica el módulo completo; una publicación de venta no demuestra stock reservado ni una cámara de lote determinada. No se hizo compra. [Producto Seeed](https://www.seeedstudio.com/XIAO-ESP32S3-Sense-p-5639.html).

El ZIP oficial `XIAO_ESP32S3-Sense_V1.51_SCH&PCB_260611.zip` recuperado tiene SHA-256 `fe511942c4654e92dd0b7e8d198f4d5307c87ee843a00bf9dc749c745a92a88a`. Su PCB declara `U1=ESP32-S3R8`, `U5=GD25Q64ENIGR`, `U3=SGM6029CYG/TR`, `U4=SGM40567-4.2XG/TR`, `USB0=UBF31-0171` y `J3=DF40C-30DP-0.4V(51)`. La flash es externa al chip; la PSRAM es la integrada del S3R8. No es una PCB con un WROOM reemplazado. [Archivo de diseño oficial](https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/res/XIAO_ESP32S3-Sense_V1.51_SCH%26PCB_260611.zip). El candidato conserva esos campos; no se asume que un símbolo de biblioteca con nombre antiguo represente otra referencia de compra.

El firmware propuesto captura JPEG, entrega imágenes por Wi-Fi como estación y actúa como **central BLE/cliente GATT** de sensores. Detectar publicidad BLE es sólo descubrimiento; no equivale a conectar ni leer una magnitud. Servicios, características, unidades, formato, seguridad y frecuencia deben venir de la ficha de cada sensor. La API oficial contempla clientes GATT y conexiones múltiples; no se interpreta el número de aplicaciones GATT como número de sensores garantizados. El procesamiento de imagen y la red se ejecutan fuera del callback BLE para evitar bloquear su pila. [GATT Client, ESP-IDF 6.1.1](https://docs.espressif.com/projects/esp-idf/en/v6.1.1/esp32s3/api-reference/bluetooth/esp_gattc.html).

## Cámara: fijar variante antes de cerrar BOM y alturas

La wiki de Seeed, actualizada el 24-11-2026, informa cambio de OV2640 a OV3660 y después a **OV5640 de foco fijo**, con coexistencia comercial de lotes OV3660/OV5640. Por tanto, no se rotula cualquier Sense como OV2640, ni se promete autofoco con el kit actual. Seeed declara para el conjunto Sense 21 × 17,8 × 15 mm y entrada USB-C de 5 V; son datos publicados, no medidas de la revisión hija ni del cable. [Identificación, dimensiones y alimentación](https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/).

Una referencia documentada para el foco fijo es **OV5640-8225N-120**, cuya ficha enlazada por Seeed declara 24 contactos y cuerpo 8,5 × 8,5 × 4,5 mm ±0,1 mm. Sus contactos 23/24 están NC. La cámara AF anterior `MJY5OAF-F3M-V1` usa esos contactos para alimentación/masa de AF y declara otro riel de I/O. No se intercambian sus mapas ni rieles. La ficha nueva resume alimentación 1,7–3 V sin cerrar todos los rieles y tolerancias del sistema: para una integración desde cero hay que resolver ese dato con el fabricante, no aplicar 3,3 V a todos sus pines. [OV5640 nueva](https://files.seeedstudio.com/wiki/xiaos3-sscma/OV5640-8225N-120.pdf), [OV5640 AF anterior](https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/new-res/OV5640_Camera_Module_Specification.pdf).

La ruta de menor incertidumbre conserva **expansión y cámara comerciales completas**. Si el ZIP contiene sólo la base, la expansión sigue siendo un componente externo obligatorio: dibujar el conector B2B no genera una cámara ni acredita el circuito de su expansión. La identificación del sensor por SCCB y la captura son ensayos de banco pendientes.

## Bloques y señales que deben conservarse

| Bloque | Tratamiento en la revisión circular | Comprobación |
| --- | --- | --- |
| ESP32-S3, flash y PSRAM | Copiar referencia exacta y redes; no usar pines de memoria para otra función | Inventario, netlist y paridad por revisión |
| USB-C, regulación y protección | Conservar circuito de la base; entrada candidata USB 5 V, sin red de alta tensión ni batería añadida | Rails, arranque, caída durante emisión/captura y temperatura, pendientes de banco |
| Cámara Sense | Expansión completa, con referencia y sensor identificados | Mapa B2B y DVP, alimentación e imagen; no inferirlos por aspecto del módulo |
| Wi-Fi/BLE | Conservar radio y conector de antena externa de XIAO | Igualdad de cobre del bloque; ensayo RF final pendiente |
| USB y botones | Mantener acceso al conector, arranque y reset | Orientación, salientes, área de inserción y montaje |
| Contorno circular | Sustituir únicamente Edge.Cuts si la geometría lo permite; no deformar/rerutear los bloques | Un contorno cerrado, diámetro real y distancias al cobre con KiCad |

Mapa lógico de la cámara XIAO **Sense**, para contrastar contra el CAD recuperado y la expansión; no es el mapa de la ESP32-S3-EYE ni el del XIAO Plus:

| Señal de cámara | GPIO de ESP32-S3 |
| --- | --- |
| D0/Y2, D1/Y3, D2/Y4, D3/Y5 | 15, 17, 18, 16 |
| D4/Y6, D5/Y7, D6/Y8, D7/Y9 | 14, 12, 11, 48 |
| XCLK, PCLK | 10, 13 |
| VSYNC, HREF | 38, 47 |
| SCCB SDA, SCL | 40, 39 |
| USB D−, D+ | 19, 20; contrastar esquema de la base |

Seeed publica la asignación de cámara y el conector U.FL de antena; el sensor ya ocupa esas señales. No se reutilizan sus GPIO para nuevos sensores cableados. [Mapa Sense](https://wiki.seeedstudio.com/xiao_esp32s3_pin_multiplexing/). El controlador oficial también mantiene un perfil XIAO con la misma asignación DVP. [Perfil de cámara Espressif](https://github.com/espressif/esp32-camera/blob/master/examples/camera_example/main/camera_pinout.h).

La circularidad no valida el volumen montado. Se necesitan posiciones y alturas de cámara, USB, expansión y antena, holguras y tolerancias de la carcasa. La diagonal de un rectángulo nominal 21 × 17,8 mm es aproximadamente 27,53 mm (`sqrt(21²+17,8²)`): sólo es un límite geométrico ideal para contener ese rectángulo centrado, **no un diámetro recomendado**, porque omite conectores salientes, montaje, margen al cobre y cable de antena.

## Potencia y reserva de señales

La hoja de datos del **chip ESP32-S3 v2.2**, tablas 5-7/5-8, publica picos de 340 mA en Wi-Fi 802.11b a 1 Mbps/21 dBm y de 335 mA en BLE a 21 dBm, bajo 3,3 V y 25 °C. Son condiciones de caracterización del chip, no una cota máxima de toda la placa ni una medida de su consumo funcionando con cámara. No se suman como si las dos radios transmitieran simultáneamente: comparten el RF, pero cámara, CPU y memoria sí añaden carga. Los GPIO33–37 quedan ocupados por PSRAM octal del S3R8, y 0/3/45/46 requieren respetar su función de arranque. [ESP32-S3, v2.2, §2.6, §3 y §5.6](https://documentation.espressif.com/esp32_s3_datasheet_en.pdf).

El regulador copiado `SGM6029C` es un buck: su fabricante especifica corriente entre 0,6 y 1 A según entrada y frecuencia, con entrada 1,95–5,5 V. Ese intervalo no autoriza a anunciar «1 A disponible» en cualquier condición. Hay que confrontar el punto 5 V→3,3 V con las curvas y temperatura de la variante C, corriente de saturación del inductor y corriente total medida, incluida la expansión. No se obtiene temperatura de unión desde un DRC. [SGMICRO SGM6029](https://www.sg-micro.com/product/SGM6029).

La entrada de 5 V conservará la identificación CC del circuito de referencia y los límites de la fuente/cable; no se añade consumo ilimitado por seleccionar USB-C. La batería y el cargador existentes en la base quedan identificados, sin conectar una batería ni validar su carga en esta demo. El presupuesto de potencia se cerrará con la expansión exacta: la página actual de Seeed deja consumos de OV5640 como TBD y mezcla ejemplos de otros sensores; no son un máximo garantizado de este candidato.

## Concurrencia y firmware: criterio verificable

ESP32-S3 dispone de una radio de 2,4 GHz compartida por Wi-Fi y BLE mediante turnos. La tabla de Espressif admite Wi-Fi STA conectado y BLE conectado; esto no garantiza el caudal de una aplicación cámara + varios sensores. No se propone transmisión RF simultánea independiente. [Coexistencia, ESP-IDF 6.1.1](https://docs.espressif.com/projects/esp-idf/en/v6.1.1/esp32s3/api-guides/coexist.html).

ESP32-S3 ofrece BLE y **no Bluetooth Classic**. Sensores que requieran SPP/BR/EDR necesitan otra arquitectura o pasarela. [Capacidad Bluetooth de ESP32-S3](https://docs.espressif.com/projects/esp-idf/en/v6.1.1/esp32s3/api-guides/ble/overview.html).

El controlador `espressif/esp32-camera` **2.2.0** admite OV2640 y OV5640. Requiere PSRAM salvo excepciones de JPEG a baja resolución y advierte pérdida de datos al usar RGB/YUV con Wi-Fi. Se propone JPEG y colas acotadas; resolución y frecuencia final se fijan por un ensayo reproducible. La resolución máxima del sensor no es una tasa de vídeo garantizada del producto. [Driver fijable 2.2.0](https://components.espressif.com/components/espressif/esp32-camera/versions/2.2.0/readme).

Objetivos iniciales de banco propuestos por el coordinador, no prestaciones medidas: **JPEG 640 × 480 a 10 fps** por Wi-Fi STA y **dos sensores BLE a 1 lectura/s cada uno**. Son una carga de ensayo razonable para empezar y deben probarse conjuntamente; el tamaño de un JPEG varía con escena y calidad, por lo que no se convierte fps a Mbps sin medir bytes/cuadro. Si el sensor elegido impone otro intervalo o perfil, se revisa el objetivo antes de cerrar firmware.

Como aceptación inicial se propone observar 30 minutos sin brownout, watchdog ni desconexión inesperada; registrar cuántos cuadros llegaron y cuántas muestras válidas de cada sensor se recibieron. El objetivo de 10 fps se evalúa en el receptor y por ventanas temporales, no sólo por promedio de captura. Dos muestras por segundo totales no demuestran que los dos enlaces reciban una cada segundo. Para cualquier fallo se conserva el reporte y se reduce la carga o separan comunicaciones con una concesión explícita. Los 30 minutos son un protocolo propuesto de demo, no una prueba de confiabilidad del producto.

Protocolo de aceptación propuesto, todavía sin ejecutar:

1. Identificar PID del sensor de cámara, versión de placa y firmware; fotografiar la referencia del módulo y registrar BOM real.
2. Conectar primero un sensor BLE de perfil conocido: descubrir el UUID esperado, leer o suscribirse, interpretar unidad y número de secuencia. Repetir con el número final de sensores.
3. Comparar BLE solo, cámara sola y ambos con Wi-Fi activo. Registrar intervalo entre notificaciones, pérdidas por secuencia, latencia p95/p99, desconexiones/reconexiones, RSSI, JPEG/s, bytes/JPEG, errores de captura y memoria mínima libre.
4. Medir 5 V/3,3 V y rieles de cámara durante arranque y carga máxima; corriente pico, ripple, brownouts y temperaturas. La fuente y el regulador se aceptan frente a sus límites reales, no frente al consumo medio publicado de otra cámara.
5. Establecer el umbral del ensayo según el perfil de sensor y uso de imagen; si todavía falta, conservar «criterio pendiente». Los datos de una regresión no sustituyen esta prueba funcional.

## Alternativas y alcance del software

Si el tamaño, sensores o carga de vídeo impiden reutilizar XIAO, el módulo **ESP32-S3-WROOM-1-N8R8** proporciona otra base de 8 MB + 8 MB, alimentación 3,0–3,6 V y cuerpo nominal 18 × 25,5 × 3,1 mm. Sus GPIO35–37 están ocupados por la PSRAM octal; no se asignan a cámara. Esto exige una nueva PCB y bloques de cámara/potencia verificados, no sólo cambiar huellas. [Hoja de datos WROOM, v1.8](https://documentation.espressif.com/esp32-s3-wroom-1_wroom-1u_datasheet_en.pdf).

Para esa alternativa con antena PCB WROOM, Espressif recomienda antena fuera del borde o espacio libre de al menos 15 mm en todas las direcciones si queda dentro. Esa distancia **no se traslada automáticamente** al conector de antena externa XIAO: se conserva su línea RF y se valida el montaje de su antena real. [Guía de layout ESP32-S3](https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/pcb-layout-design.html).

Si el requisito real es vídeo de mayor carga, Linux o visión más compleja, usar una **CM5 con radio** y Camera Module 3 es una alternativa a estudiar: la versión inalámbrica ofrece Wi-Fi de dos bandas y BLE; incorpora interfaces MIPI CSI-2. No todas las CM5 traen radio y la portadora actual del proyecto mantiene hallazgos eléctricos abiertos. Esta ruta requiere mayor presupuesto de potencia y espacio; no se presenta como un sustituto ya verificado. [CM5 product brief, revisión 12](https://pip-assets.raspberrypi.com/categories/944-raspberry-pi-compute-module-5/documents/RP-008181-DS-12-cm5-product-brief.pdf).

En el código vigente, `ConstruccionPCB` sólo genera las recetas `gps-usb`, `temperatura-usb` y referencias CM4/CM5. El bloque XIAO ESP32-C3 existente no puede suplantar una cámara ESP32-S3. La importación de un proyecto completo puede producir un candidato revisable y ejecutar motores; convertirlo en receta conversacional repetible necesita registrar fuente/licencia, mapas, versión, reglas, pruebas y límites nuevos. La circularización aislada prueba geometría y conservación de redes; cámara, GATT, Wi-Fi, potencia y encaje físico siguen pendientes hasta obtener evidencia específica.
