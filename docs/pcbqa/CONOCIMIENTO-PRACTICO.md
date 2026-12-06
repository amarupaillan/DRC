# Conocimiento práctico para diseñar y modificar PCB

Estado: **borrador**, actualizado el 2026-12-06.

**Para qué sirve.** Una persona sin formación técnica le dice a su agente «quiero hacer un termostato» o «quiero una cámara con IA en unos lentes». El orquestador define primero las dimensiones y después la PCB, los conectores, el procesador y la memoria. Este documento es lo que ese agente necesita saber para crear una placa desde cero o modificar una existente.

**Fases.** Fase 1: PCB y conectores, fabricados, probados en su primer encendido y corregidos en la revisión siguiente. Fase 2: el resto del hardware (carcasa, sistema completo, certificación). Este documento cubre la fase 1.

| Parte | Contenido |
| ----- | --------- |
| [A · De una idea a una PCB](#parte-a--de-una-idea-a-una-pcb) | Flujo del orquestador, bloques que todo producto repite, procesador, conectores, ejemplos, perfil de fabricante, ficha de producto |
| [B · Reglas prácticas](#parte-b--reglas-prácticas) | Reglas de ingenieros por tema, con fuente y si se pueden revisar automáticamente |
| [C · Modificar una placa](#parte-c--modificar-una-placa) | Qué puede cambiar el agente solo, qué hay que volver a probar, ejemplo real |
| [D · Aprender de diseños abiertos](#parte-d--aprender-de-diseños-abiertos) | Cómo convertir un diseño publicado en conocimiento, y qué diseños estudiar |

## Cómo leer este documento

| Marca | Significado | Qué puede hacer el agente |
| ----- | ----------- | ------------------------- |
| `V` | Leída en el texto de la fuente | Citarla |
| `R` | Viene de un resumen de la página | Verificarla antes de usarla como regla |
| **Revisado** | Se abrió el repositorio o el archivo y se comprobó lo que dice la línea | Citarlo con fecha |
| **Extraída** | Valor leído de un archivo de diseño publicado | Usarlo como punto de partida, nunca como prueba de que funciona |
| **Según la página** | Resumen de búsqueda | Abrir la fuente antes de usarlo |
| `Supuesta` | Conocimiento general sin fuente verificada | Orientar preguntas. Nunca decidir un resultado |

Lo que no lleva marca en la parte A es `Supuesta`. Los valores de un componente salen siempre de su hoja de datos.

Una regla práctica no es una norma. Sirve para diseñar, revisar y preguntar, no para declarar que una placa cumple. El motor decide el resultado ([RU-1](handoff/01-reglas-universales.md)).

## Parte A · De una idea a una PCB

### A1. Flujo del orquestador

| # | Paso | Qué decide | Qué pregunta o calcula | Sale |
| - | ---- | ---------- | ---------------------- | ---- |
| 0 | Entrevista | El producto en palabras del usuario | Qué hace, dónde se usa, cómo se alimenta, cómo se conecta, cuántas unidades, presupuesto, dónde se vende | [Ficha de producto](#a9-plantilla-ficha-de-producto) |
| 1 | **Envolvente** | Tamaño, forma y peso máximos | Dónde va cada cosa que el usuario toca o ve: conectores, botones, pantalla, sensores, cámara, antena | Contorno de la PCB, alturas máximas, zonas prohibidas, posición fija de conectores |
| 2 | Energía | De dónde sale la energía y cuánto dura | Consumo por modo (activo, espera, apagado) × tiempo | Fuente (batería, USB-C, red, 24 VAC), capacidad de batería, rieles |
| 3 | Funciones | Qué tiene que sentir, procesar, actuar, comunicar y mostrar | Cada función a un [bloque](#a2-bloques-que-casi-todo-producto-necesita) | Lista de bloques |
| 4 | Procesador y memoria | Qué chip o módulo hace el trabajo | Carga de cómputo, IA local o remota, radio, pines | [Elección](#a3-procesador-y-memoria-según-la-tarea) |
| 5 | Módulo o chip | Comprar un módulo certificado o diseñar el circuito | Volumen, tamaño, radio, riesgo | Regla: radio y procesadores con DDR empiezan en módulo |
| 6 | Conectores | Cómo entra y sale cada señal y la energía | Corriente, ciclos de conexión, espacio, cable | [Tabla de conectores](#a4-conectores) |
| 7 | Esquema | Circuito de cada bloque | Bloques reutilizados del catálogo, hojas de datos | Esquema y ERC limpio |
| 8 | Placa | Capas, ubicación y ruteo | Perfil del fabricante, envolvente del paso 1 | Placa, DRC limpio, BOM, posiciones |
| 9 | Pedido | Fabricar y ensamblar | Costo y plazo reales | Pedido **aprobado por una persona** |
| 10 | Primer encendido | Si cada bloque funciona | Pruebas de la columna «Primer encendido» | Registro y lista de cambios para la revisión 2 |

**Regla:** las dimensiones van primero porque restringen todo lo demás: número de capas, tamaño de batería, conectores posibles, disipación y antena. Si el usuario no las sabe, el orquestador propone una envolvente con un objeto de referencia («del tamaño de una caja de fósforos») y la confirma.

**Cuándo detenerse:** si la envolvente, la energía y el cómputo no cierran juntos (por ejemplo, IA local con cámara durante 8 horas en el peso de unos lentes), el orquestador lo dice y ofrece concesiones antes de diseñar.

### A2. Bloques que casi todo producto necesita

Este es el núcleo replicable. Cada producto es una combinación de estos bloques.

| Bloque | Cuándo | Opciones típicas | Reglas clave | Primer encendido |
| ------ | ------ | ---------------- | ------------ | ---------------- |
| Entrada USB-C (solo energía) | Casi siempre | Receptáculo de 16 o 24 pines | Una resistencia Rd de 5,1 kΩ **por cada** pin CC; sin ellas un cargador USB-C no entrega energía ([kernel.org](https://people.kernel.org/bleung/how-to-design-a-proper-usb-c-power-sink-hint-not-the-way-raspberry-pi-4)) | Carga con cable C a C y A a C |
| Batería | Portátil | Li-ion o Li-Po de 1 celda, cargador, protección, medición de carga | Protección de sobrecarga, descarga y corto; termistor; conector polarizado | Carga, corte por descarga, temperatura |
| Entrada de red o de campo | Fijo en pared o industria | Módulo AC/DC certificado; 24 VAC rectificado con buck; 12 a 24 VDC | No diseñar la etapa de red en la fase 1; separación y fusible | Rango de tensión, consumo en reposo |
| Protección | Siempre | Polaridad inversa, fusible o PTC, TVS, ESD en conectores externos | Cada conector que toca el exterior lleva ESD | Polaridad invertida con fuente limitada |
| Regulación | Siempre | LDO (bajo ruido, poca diferencia) o buck (eficiencia) | Árbol de potencia por riel; corriente máxima con margen; layout del lazo de conmutación | Tensión y ondulación por riel |
| Procesador mínimo | Siempre | MCU o SoC | Desacoplo por pin, cristal con sus capacitores de carga, reset, pines de arranque, flash | Corre un programa simple |
| Programación y depuración | Siempre | USB, SWD/JTAG, UART, botón de arranque | Accesible con la placa montada | Programar y leer |
| Memoria | Según tarea | QSPI flash, PSRAM; DDR solo con SoC Linux | DDR exige reglas de longitud e impedancia del fabricante | Prueba de lectura y escritura |
| Radio | Conectividad | Módulo certificado con antena; o chip con antena de diseño propio | Zona sin cobre bajo la antena; antena en el borde | RSSI y alcance |
| Sensores | Sentir | I2C, SPI, analógico | Pull-ups de I2C; direcciones sin choque; lejos de fuentes de calor | Lectura contra una referencia |
| Interfaz de usuario | Casi siempre | LED, botones, pantalla, buzzer, vibrador | Antirrebote; corriente de LED | Cada elemento responde |
| Actuación | Mover o conmutar | Relé con diodo de rueda libre, MOSFET, driver de motor, SSR o triac | Separación si conmuta tensiones peligrosas; corriente de contactos | Conmuta con carga real |
| Cámara | Ver | Módulo con FPC por MIPI CSI o DVP | Rieles específicos del sensor, reloj, FPC corto, pares diferenciales | Captura una imagen |
| Audio | Oír o hablar | Micrófono PDM o I2S, amplificador clase D | Micrófono lejos de ruido de conmutación | Graba y reproduce |
| Diseño para prueba | Siempre | Puntos de prueba, ID de revisión, LED de energía | Un punto de prueba por riel y por bus | Se miden todos |
| Mecánica de la placa | Siempre | Contorno, agujeros de montaje, fiduciales | Del paso 1; componentes altos fuera de zonas prohibidas | Encaja en la maqueta o la carcasa impresa |

**Reglas de la parte B que aplican a cada bloque:**

| Bloque | Reglas |
| ------ | ------ |
| Entrada USB-C, protección | 1.12, 1.14, 4.9, 6.5 a 6.7 |
| Regulación | 3.1 a 3.10, 5.1 a 5.8 |
| Procesador mínimo | 1.2, 1.6, 1.11, 1.16, 2.4, 2.12 |
| Programación y depuración | 1.4, 9.1, 9.7, 10.10 |
| Sensores y buses | 1.3, 1.5, 7.1 |
| Radio | 2.6, 2.15, 6.4 |
| Señales rápidas (cámara, memoria) | 1.7, 2.1 a 2.3, 2.7, 6.1, 6.2 |
| Diseño para prueba | 1.15, 9.1 a 9.7 |
| Fabricación de todos | 8.1 a 8.10 |
| Primer encendido de todos | 10.1 a 10.12 |

### A3. Procesador y memoria según la tarea

| Tarea | Familia típica | Memoria | Energía | Observación |
| ----- | -------------- | ------- | ------- | ----------- |
| Leer sensores y controlar | MCU (ARM Cortex-M, RISC-V, ESP32) | Interna, más flash | Muy baja | Termostato, sensores, controladores |
| Lo anterior con Wi-Fi o Bluetooth | MCU con radio (ESP32-C/S, nRF52/54) en módulo | Flash, a veces PSRAM | Baja | [Guía de hardware ESP32-S3](https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/index.html): unos 20 componentes pasivos, un cristal y una flash (según la página) |
| Audio o visión de baja resolución, IA pequeña | MCU con aceleración vectorial o NPU | PSRAM | Media | IA en el dispositivo con modelos muy chicos |
| Linux, cámara de buena calidad, IA mediana | SoC con NPU, preferentemente en módulo (SoM) | DDR o LPDDR | Alta | Exige DDR, más capas y disipación |
| IA grande | Teléfono o nube | — | Depende de la radio | El dispositivo captura y envía |

La pregunta que más cambia el diseño: **¿la IA corre en el dispositivo o en otro lado?** Decide procesador, memoria, batería, calor y tamaño.

### A4. Conectores

| Función | Familias comunes | Qué mirar |
| ------- | ---------------- | --------- |
| Energía y datos al usuario | USB-C | Rd por pin CC; ESD; anclaje mecánico al chasis |
| Batería interna | JST PH (2,0 mm), JST SH (1,0 mm), Molex PicoBlade (1,25 mm) | Polaridad: no hay estándar entre fabricantes de baterías; corriente por pin |
| Cable interno de señal | JST SH, GH, PH, XH | Retención, ciclos de conexión, corriente |
| Sensores modulares | Qwiic / STEMMA QT (JST SH de 4 pines, I2C) | Compatibilidad con un ecosistema de módulos |
| Pantallas y cámaras | FPC/FFC de 0,3 a 0,5 mm | Contactos arriba o abajo, orientación, largo del cable |
| Placa a placa | Mezzanine, board-to-board, pines de 2,54 o 1,27 mm | Altura apilada, tolerancias, ciclos |
| Cables de campo (HVAC, industria) | Borneras de tornillo o de resorte | Calibre de cable, tensión y corriente nominales |
| Antena externa | U.FL / IPEX, SMA | Impedancia de 50 Ω, ciclos (U.FL tiene muy pocos) |
| Programación | Tag-Connect, 2×5 de 1,27 mm (Cortex Debug), pads | Que no ocupe la placa final |
| Borde de tarjeta | Edge connector | Biselado y oro duro, que se piden al fabricante |

Criterios para cualquier conector: corriente por pin con margen, tensión, ciclos de conexión, retención, polarización, altura, montaje SMD o pasante (los que reciben fuerza necesitan anclaje), disponibilidad en el ensamblador, sellado si hay agua o polvo. **Todo número sale de la hoja de datos del conector elegido.**

#### Pruebas de conectores en el primer encendido

| Prueba | Cómo | Falla típica |
| ------ | ---- | ------------ |
| Huella y orientación | Comparar el pin 1 y el plano del conector con la hoja de datos antes de pedir; en la placa, conectar el cable real | Conector espejado o girado 180° (regla 8.7) |
| Continuidad | Multímetro de pin a pin hasta el componente destino | Pin sin soldar, pista abierta |
| Encaje mecánico | Conectar y desconectar el cable real varias veces; tirar con fuerza moderada | Conector que se despega de la placa por falta de anclaje |
| Corriente | Corriente máxima esperada durante varios minutos y medir temperatura | Calentamiento por corriente por pin excedida |
| Alineación con la carcasa | Montar en la maqueta o carcasa impresa | Conector inaccesible o desalineado con la abertura |
| Polaridad de batería | Medir antes de conectar la batería | Batería con polaridad distinta a la del conector |

### A5. Ejemplo: termostato

| Paso | Decisión probable |
| ---- | ----------------- |
| Envolvente | Caja de pared cercana a 80 × 80 × 25 mm (confirmar con el usuario) |
| Energía | 24 VAC del sistema de climatización por el cable común (C), rectificado y buck a 3,3 V. Sin cable C hace falta «robar» energía o usar batería |
| Bloques | Entrada 24 VAC, protección, regulación, MCU con Wi-Fi en módulo, sensor de temperatura y humedad, pantalla, botones, relés para las líneas de calefacción, frío y ventilador, borneras |
| Procesador | MCU con Wi-Fi |
| Conectores | Bornera para cables de pared; USB-C para programar |
| Riesgo principal | **El calor propio de la placa falsea la medición.** El sensor va lejos del regulador y la MCU, con ranuras o una zona aislada |
| Primer encendido | Rango de 24 VAC, conmutación de cada relé con carga, lectura contra un termómetro de referencia, diferencia de temperatura tras una hora encendido |

Diseños abiertos para estudiar: [smeisner/smart-thermostat](https://github.com/smeisner/smart-thermostat) (ESP32, GPL-3.0, revisado), [rrendec/hvac-eda](https://github.com/rrendec/hvac-eda) (KiCad, revisado; sin licencia SPDX declarada), [Hestia32](https://hackaday.io/project/206638-hestia32-open-source-smart-thermostat) (ESP32-C5, cinco relés, aún sin lanzar según la página).

### A6. Ejemplo: cámara con IA en unos lentes

| Paso | Decisión probable |
| ---- | ----------------- |
| Envolvente | El brazo del lente limita todo: placa muy angosta, peso de pocos gramos, contacto con la piel |
| Energía | Li-Po pequeña en el brazo; autonomía corta si la cámara transmite seguido |
| Decisión central | La IA corre en el teléfono o la nube; los lentes capturan, comprimen y envían por Bluetooth o Wi-Fi. IA local exige SoC con NPU y memoria, más batería y más calor del que cabe |
| Bloques | Cámara por FPC, MCU con radio y PSRAM, micrófono, batería con cargador, LED de privacidad, botón, USB-C o contactos de carga |
| Placa | Rígida angosta, o rígido-flexible para seguir la forma del marco |
| Riesgo principal | Temperatura en la piel y autonomía |
| Primer encendido | Imagen capturada, consumo por modo, temperatura de la carcasa con la cámara activa, alcance de radio |

Diseños abiertos para estudiar:
- [OpenGlass](https://github.com/BasedHardware/OpenGlass) (MIT, revisado): **no tiene PCB propia**. Usa un módulo XIAO ESP32-S3 Sense con cámara, sobre un marco impreso. El proyecto pasó a [omiGlass](https://docs.omi.me/doc/hardware/omiGlass).
- [Mentra OpenSourceSmartGlasses](https://github.com/Mentra-Community/OpenSourceSmartGlasses) (revisado): placas KiCad, una rígida principal y otra flexible para micrófonos. Sin licencia declarada: sirve para estudiar, no para reutilizar sin permiso.
- [Lentes con cámara de eventos](https://arxiv.org/html/2606.07431) (arXiv, CC BY 4.0): prototipo abierto en formato tipo Ray-Ban Stories (según la página).

La lección de ambos ejemplos: **el primer prototipo suele hacerse con módulos** y la PCB propia llega en la segunda vuelta, cuando las medidas y el consumo ya se conocen. El orquestador debe ofrecer ese camino.

### A7. Perfil de fabricante por defecto

Para que el DRC tenga números desde el día uno, el sistema necesita un perfil. Valores de la [página de capacidades de JLCPCB](https://jlcpcb.com/capabilities/pcb-capabilities) (según la página):

| Parámetro | 1 y 2 capas | 4 a 6 capas |
| --------- | ----------- | ----------- |
| Ancho y separación mínimos de pista | 0,127 mm | 0,09 mm |
| Perforación mínima de vía | 0,3 mm | 0,2 mm |
| Agujero a agujero (redes distintas) | 0,5 mm | 0,5 mm |
| Pad a pista | 0,2 mm | 0,2 mm |
| Pista al borde | 0,2 mm | 0,2 mm |

El ensamblaje acepta encapsulados desde 0402 (estándar) y 01005 (opción fina). Otra página del mismo sitio indica 0,06 mm de pista mínima: **manda la página de fabricación**. Copiar el perfil con fecha y aprobarlo antes de usarlo como regla.

### A8. Lo que enseña la investigación con agentes

Los sistemas que pasan de requisitos a esquema ([pcbGPT](https://arxiv.org/html/2606.01188), [PCBSchemaGen](https://arxiv.org/html/2602.00510v1), [SchGen](https://arxiv.org/html/2605.30345v1)) comparten tres decisiones:

1. **El circuito se escribe como código** (por ejemplo, [SKiDL](https://github.com/devbisme/skidl), [atopile](https://github.com/atopile/atopile) o [tscircuit](https://github.com/tscircuit/tscircuit), todos MIT) y después se valida.
2. **Componentes y pines se consultan con herramientas**, no de la memoria del modelo.
3. **Un verificador revisa** y el agente corrige en ciclos.

La ubicación y el ruteo con IA todavía fallan en razonamiento espacial ([PCB-Bench, ICLR 2026](https://openreview.net/pdf/a1fc4fe1f92b72225de5f67cf8f373584b589173.pdf)). Para esa etapa hacen falta el motor, un autorruteador y revisión humana. Todo según la página.

### A9. Plantilla: ficha de producto

El orquestador llena esta ficha en la entrevista. Lo que el usuario no sabe queda en `null` y se pregunta o se propone con su motivo.

```yaml
producto:
  nombre: null
  descripcion_del_usuario: null # textual, sin editar
envolvente: # se define primero
  forma: null # caja | brazo_de_lentes | pulsera | panel | libre
  largo_max_mm: null
  ancho_max_mm: null
  alto_max_mm: null
  peso_max_g: null
  montaje: null # pared | mano | cuerpo | mesa | rack
  posiciones_fijas: [] # { elemento: usb_c | boton | camara | antena | pantalla, ubicacion }
  objeto_de_referencia: null # «del tamaño de…», cuando no hay medidas
uso:
  interior_exterior: null
  temperatura_min_c: null
  temperatura_max_c: null
  agua_y_polvo: null
  contacto_con_piel: null
energia:
  fuente: null # usb_c | bateria | red_ac | 24vac | 12_24vdc
  autonomia_h: null
  modos: [] # { nombre, duracion_relativa }
funciones: [] # { verbo: sentir | procesar | actuar | comunicar | mostrar, que, requisito_medible }
procesamiento:
  ia: null # ninguna | local | telefono | nube
  carga: null # p. ej. «detectar objetos 1 vez por segundo»
conectividad: [] # wifi | bluetooth | celular | cable
usuario:
  interfaz: [] # botones | pantalla | led | voz | app
negocio:
  unidades: null
  costo_objetivo_unidad: null
  mercados: [] # determina certificaciones de radio y seguridad
derivado: # lo llena el orquestador; cada valor con su motivo
  pcb: { contorno: null, capas: null, rigida_o_flexible: null }
  bloques: []
  procesador: { opcion: null, motivo: null }
  memoria: { opcion: null, motivo: null }
  conectores: [] # { funcion, familia, motivo }
  modulo_o_chip: { decision: null, motivo: null }
  riesgos: []
```

### A10. Qué falta para que esto funcione de punta a punta

1. **Catálogo de bloques como código:** cada bloque de A2 escrito en SKiDL o atopile, con su hoja de datos, su prueba de primer encendido y un diseño abierto de referencia.
2. **Búsqueda de componentes con disponibilidad:** el agente no elige un componente sin consultarlo en un distribuidor (LCSC, DigiKey, Mouser o Nexar, con fecha de consulta).
3. **Perfil de fabricante aprobado** (A7) como reglas de KiCad.
4. **KiCad instalado** para verificar con el motor cada esquema y cada placa.
5. **Evaluación del orquestador** con casos de HWE-Bench y con nuestras propias fichas (termostato, lentes, sensor con batería).
6. **Registro del primer encendido** de cada placa fabricada: cada falla vuelve como regla o prueba nueva.
7. **Interfaces rápidas:** fichas con fuente, bloques de referencia, apilado del fabricante, reglas de DRC y verificadores en [`knowledge/interfaces/`](../../knowledge/interfaces/README.md). Los bloques de la CM4 IO y la CM5 IO ya están extraídos ([`knowledge/diseno/`](../../knowledge/diseno/README.md)); faltan los anchos del apilado de JLCPCB.

## Parte B · Reglas prácticas

Recopilación de checklists públicos, foros, LearnEMC y notas de aplicación de fabricantes. Cada regla lleva su **fuente** (lista al final), su **confianza** (`V` o `R`) y si es **Auto**: `sí` = se revisa desde los archivos de KiCad; `parcial` = el sistema marca una sospecha y decide una persona; `no` = requiere medición o criterio humano.

**Reddit no se pudo leer:** bloquea la lectura automática. Para sumarlo hay que copiar a mano los hilos de r/PrintedCircuitBoard y r/AskElectronics.

### B1. Esquema

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 1.1 | Op-amps sin usar: salida unida a la entrada negativa y entrada positiva a tierra. Comparadores sin usar: todos los pines a un nodo común | S1 | V | sí |
| 1.2 | Reset con pull-up o pull-down, filtrado y con su polaridad anotada | S1 | V | parcial |
| 1.3 | I²C es de drenador abierto: SDA y SCL necesitan pull-up. Cálculo en TI slva689 | S1 | V | sí |
| 1.4 | JTAG/SWD: pull-ups y pull-downs según la hoja de datos (suele ser TMS y TDI arriba y TCK abajo, pero cambia por fabricante). Poner resistencias externas aunque existan internas | S1 | V | parcial |
| 1.5 | Toda salida de colector abierto lleva pull-up | S1 | V | sí |
| 1.6 | Pines de configuración (strap) polarizados y, si conviene, con puente | S1 | V | parcial |
| 1.7 | Resistencias en serie en señales digitales rápidas de un solo extremo | S1 | V | parcial |
| 1.8 | Ferritas: revisar el margen de corriente DC; su impedancia cae mucho cerca de la corriente nominal (ADI AN-1368) | S1 | V | parcial |
| 1.9 | Huella para filtro de modo común en pares diferenciales que salen de la placa (USB 3.0, DisplayPort, HDMI), para montarlo si falla EMC | S1 | V | parcial |
| 1.10 | Filtro a la entrada de op-amps: la EMI de alta frecuencia se rectifica y produce error DC (ADI MT-096) | S1 | V | parcial |
| 1.11 | Secuencia de encendido según la hoja de datos de FPGAs e ICs complejos | S1 | V | no |
| 1.12 | Fusibles dimensionados y suficientemente rápidos. Potencia y señal no comparten conector | S1 | V | parcial |
| 1.13 | Tantalio: una fuente de baja impedancia puede hacerlo fallar antes de tiempo. Limitar la corriente de encendido | S1 | V | parcial |
| 1.14 | Componentes polarizados protegidos contra tensión inversa | S1 | V | parcial |
| 1.15 | Revisión de la placa legible por software (GPIO a tierra o alimentación, o un divisor leído por ADC) | S1 | V | sí |
| 1.16 | Revisar las erratas de cada componente | S1 | V | no |
| 1.17 | Estilo: sin puntos decimales en valores (se pierden al fotocopiar), sin uniones de cuatro vías, sin símbolos de tierra hacia arriba, marcar componentes no montados | S1 | V | sí |

### B2. Disposición y ruteo

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 2.1 | Señales rápidas no cruzan huecos del plano de referencia | S1, S10 | V | sí |
| 2.2 | En un cambio de capa, poner una vía de retorno cerca de la vía de señal; si no, el retorno da un rodeo y forma un lazo grande | S10 | V | sí |
| 2.3 | Minimizar stubs y terminar las líneas de transmisión | S1 | V | parcial |
| 2.4 | Cristal: conexiones cortas y anillo de guarda | S1 | V | parcial |
| 2.5 | Sin pistas bajo componentes sensibles o ruidosos. Sin vías bajo resistencias de película metálica | S1 | V | sí |
| 2.6 | Cerco de vías en RF: separación menor a λ/20 | S1 | V | sí |
| 2.7 | Pistas con impedancia controlada: esquinas a 45° o curvas con radio mayor a 3 veces el ancho | S1 | V | sí |
| 2.8 | Unión pista-pad a 90° o más (ángulo obtuso) | S1 | V | sí |
| 2.9 | Sin vertido de cobre entre pines adyacentes de un IC: en la inspección parece un corto | S1 | V | sí |
| 2.10 | Resistencias de filtro cerca de la fuente; terminación cerca del destino; drivers y receptores cerca del conector | S1 | V | parcial |
| 2.11 | Separación entre pistas según la tensión | S1 | V | sí (con perfil) |
| 2.12 | Pad térmico: verificar a qué red va (no siempre es tierra). Si es el único camino a tierra, el ensamblaje debe soldarlo | S1 | V | sí |
| 2.13 | Huecos de montaje a tierra con vías alrededor. Compensar el diámetro por el chapado | S1 | V | parcial |
| 2.14 | Zonas libres para herramientas de extracción, programación, ensamblaje y sondas | S1 | V | parcial |
| 2.15 | Microstrip de RF a 0,25 mm o menos de su plano: no necesita vertido de cobre en la capa superior; un vertido demasiado cerca puede causar problemas de EMC y SI | S4 | V | sí |
| 2.16 | La diafonía se reduce mejor separando las pistas que con un vertido, si el plano está a 0,25 mm o menos | S4 | V | sí |
| 2.17 | Cobre, componentes y pads lejos del borde por el depanelado (sin valor numérico; lo da el fabricante) | S8 | V | sí (con perfil) |

### B3. Alimentación

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 3.1 | Definir el comportamiento al encender y al apagar; decidir qué subsistemas arrancan apagados | S1 | V | no |
| 3.2 | Presupuesto de tensión, corriente y potencia por subsistema; verificar que la fuente compartida alcanza | S1 | V | parcial |
| 3.3 | Decidir si hace falta protección contra subtensión y sobretensión | S1 | V | no |
| 3.4 | Conmutadas: lazo caliente (condensador de entrada, MOSFETs, tierra de potencia) de mínimo perímetro, con pistas cortas y anchas | S11, S12 | V | parcial |
| 3.5 | Condensador de entrada: negativo cerca del source del MOSFET bajo, positivo cerca del drain del MOSFET alto | S11 | V | parcial |
| 3.6 | Nodo de conmutación (SW): corto y ancho hasta la inductancia, con área total mínima para bajar la EMI radiada | S11 | V | parcial |
| 3.7 | Dejar huella para un snubber; montarlo si el ringing medido en SW es excesivo | S1, S11 | V | parcial |
| 3.8 | La capa 2 como plano de tierra reduce el área y la inductancia del lazo de entrada | S11 | V | sí |
| 3.9 | El pin FB es de alta impedancia: la pista de realimentación no pasa cerca del nodo SW | S12 | V | sí |
| 3.10 | Sincronizar conmutadas que comparten fuente para evitar batidos (TI Power Tip 73) | S1 | V | no |

### B4. Tierra y camino de retorno

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 4.1 | Separar los conceptos de «referencia» y «retorno de corriente». Las referencias nunca se aíslan por EMC o integridad de señal | S4 | V | no |
| 4.2 | Aislar tierras analógica y digital ya no es necesario en general. Era importante en placas de 1–2 capas con señales de kilohertz | S4 | V | no |
| 4.3 | Prueba para decidir si aislar: resistencia DC del retorno compartido (peor caso) × corriente máxima de baja frecuencia del circuito fuente. Si esa tensión perturba al circuito víctima y el filtrado no alcanza, hay que aislar | S4 | V | parcial |
| 4.4 | Si hay que aislar un retorno analógico, rutear los retornos en capas distintas, con uno solo como plano | S4 | V | parcial |
| 4.5 | Todo pin de tierra de un componente va directo al plano. Con plano de tierra, no hay pistas de tierra | S4, S5 | V | sí |
| 4.6 | Pistas de tierra perimetrales no bajan las emisiones radiadas en promedio; solo mueven el campo. Usarlas solo con un objetivo concreto (unión a carcasa metálica, ESD en carcasa plástica) | S4 | V | parcial |
| 4.7 | Para la radiación de borde de la cavidad entre planos, coser los planos en muchos puntos de toda la placa, no solo en el perímetro | S4 | V | parcial |
| 4.8 | En el laboratorio, verificar que el 0 V de la placa llegue de verdad al chasis o a la tierra de prueba. Un caso: la carcasa estaba a tierra, pero el 0 V de la placa quedaba flotando | S10 | V | no |
| 4.9 | En un conector que se enchufa en caliente, la tierra conecta primero | S1 | V | parcial |

### B5. Desacoplo

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 5.1 | No hay una regla única. Cerca del pin, repartidos, bajo ESR, 0,1 µF o valores por décadas pueden ser correctos o incorrectos según la placa | S5 | V | no |
| 5.2 | Con planos de alimentación y tierra muy próximos, la impedancia es poco sensible a la posición del condensador | S5, S13 | V | parcial |
| 5.3 | No compartir vías del condensador con las del dispositivo: agrega inductancia. «Nunca» es lo óptimo | S4 | V | sí |
| 5.4 | Cada condensador con su propia vía al plano | S4, S13 | V | sí |
| 5.5 | En BGA, durante los primeros 100 ps de un pico de demanda, ningún condensador compite con la capacidad de los planos | S5 | V | no |
| 5.6 | A 100 GHz o más ningún condensador SMD individual importa; «a menos de 3 mm del pin» no es una regla válida ahí | S5 | V | no |
| 5.7 | Objetivos de impedancia en miliohms requieren simulación, no reglas prácticas | S5 | V | no |
| 5.8 | Electrolíticos y de volumen: desacoplo global de baja frecuencia. Cerámicos pequeños: alta frecuencia | S5 | V | parcial |

### B6. EMC y ESD

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 6.1 | El retorno sigue el camino de menor inductancia; en alta frecuencia va justo debajo de la señal | S10 | V | parcial |
| 6.2 | Una ranura en el plano de referencia, o una señal rápida que la cruza, se vuelve antena. Un caso midió 17 dB menos de emisión al puentear la ranura con cinta de cobre | S10 | V | sí |
| 6.3 | Pre-compliance con sondas de campo cercano durante el prototipo. Un cambio medido no prueba mejora si también cambió el entorno de medición | S10 | V | no |
| 6.4 | Definir los requisitos de EMC: frecuencias emitidas (relojes, conmutadas), frecuencias susceptibles, ruido de dispositivos conectados, países y normas. Los límites industriales y automotrices difieren de los de consumo | S1 | V | no |
| 6.5 | ESD: identificar qué entradas necesitan protección. Solución típica: resistencia limitadora y diodos de recorte | S1 | V | parcial |
| 6.6 | Protección ESD de líneas rápidas (USB 3.x): exigir baja capacidad; se negocia contra la integridad de señal | S14 | V | parcial |
| 6.7 | USB Type-C: pines de datos rápidos junto a pines de potencia en el receptáculo; afecta la disposición de la protección | S14 | V | parcial |
| 6.8 | Simular ESD pronto: la protección depende de los parásitos del conector, el cable y la placa | S14 | V | no |
| 6.9 | Señalización diferencial donde se pueda: más inmunidad y menos emisión | S1 | V | parcial |

### B7. Térmica

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 7.1 | Componentes sensibles a la temperatura lejos de los que calientan | S1 | V | parcial |
| 7.2 | Vías térmicas en los pads térmicos; espacio para disipadores | S1 | V | sí |
| 7.3 | Derating por temperatura, tensión y corriente | S1 | V | parcial (con hoja de datos) |
| 7.4 | Conectores, interruptores, shunts y FETs con capacidad para la corriente y la temperatura ambiente. Muchas fallas ocurren en componentes y conectores antes que en pistas | S15 | V | parcial |
| 7.5 | Via-in-pad mal soldada puede romper el plano de tierra | S16 | V | parcial |

### B8. Fabricación y ensamblaje

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 8.1 | Stackup, acabado y su espesor, vías ciegas o enterradas declaradas; tolerancias del fabricante respetadas en máscara, serigrafía, pistas y perforaciones | S1 | V | sí (con perfil) |
| 8.2 | Fiduciales; orden de montaje; componentes que tapan a otros | S1 | V | parcial |
| 8.3 | Pin 1 marcado igual en todas las huellas; polaridad marcada en componentes polarizados y conectores con llave | S1, S17 | V | sí |
| 8.4 | Huella comparada con el patrón recomendado por el fabricante; revisar si la hoja de datos dibuja la vista superior o inferior | S1 | V | parcial |
| 8.5 | Aperturas del esténcil iguales al pad: más chicas dan uniones débiles; más grandes, puentes | S8 | V | sí |
| 8.6 | En el pedido de ensamblaje: si el componente del BOM no coincide con la huella, no se monta (términos de JLCPCB) | S17 | V | sí |
| 8.7 | Rotación en el archivo de posiciones: comparar el informe DFM del ensamblador con la vista previa; hay casos de conector USB girado 180° | S17 | V | parcial |
| 8.8 | El origen de la huella debe coincidir con la hoja de datos: es el punto de destino de la máquina | S17 | V | sí |
| 8.9 | Los archivos de producción coinciden con el diseño y son la última versión («sí, esto pasa») | S1 | V | sí |
| 8.10 | Stock con margen por defectos y por pérdidas en la máquina de colocación | S1 | V | parcial |

### B9. Puntos de prueba y diseño para prueba

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 9.1 | Puntos de prueba en redes críticas; pads para flying probe, cama de clavos o pogo | S1, S8 | V | sí |
| 9.2 | Decidir qué señales interesan antes de rutear; con muchas E/S, los puntos de prueba ocupan mucha placa | S18 | V | parcial |
| 9.3 | Pad de prueba: 0,89 mm nominal (rango 0,38 a 1,02 mm); separación mínima de 1,27 mm, preferida 2,54 mm. Valores de un fabricante de fixtures, no de norma | S19 | V | sí (con perfil) |
| 9.4 | Usar los huecos de montaje como referencia de alineación del fixture; el largo del pogo depende del espesor de la placa y de la compresión | S20 | V | parcial |
| 9.5 | Puntos de tierra cerca de los puntos de prueba analógicos | S1 | V | sí |
| 9.6 | Serigrafía con puntos de prueba, LEDs, botones, conectores y puentes rotulados | S1 | V | sí |
| 9.7 | Resistencias de 0 Ω o puentes para aislar circuitos durante la depuración | S21 | V | parcial |

### B10. Puesta en marcha (primer encendido)

| # | Paso | Fuente | Conf. | Auto |
| - | ---- | ------ | ----- | ---- |
| 10.1 | Inspección con lupa o microscopio: puentes de soldadura, piezas faltantes o invertidas, condensadores rotos, pads levantados | S2 | R | no |
| 10.2 | Medir la resistencia de cada riel a tierra antes de alimentar. Pull-ups, pull-downs y divisores bajan la lectura | S9 | V | no |
| 10.3 | 0 Ω es corto: no alimentar. Menos de 10 Ω: investigar. Tántalos, MOSFETs, bancos de condensadores y cadenas de LEDs pueden leer bajo | S2 | R | no |
| 10.4 | Fuente con límite de corriente. Fijarlo cerca de 30 % sobre el consumo estimado, contando los LEDs. Un MCU sin programar puede encender todos los LEDs; 50–100 mA es un inicio seguro según el esquema | S9 | V | no |
| 10.5 | Si la fuente limita y la tensión queda cerca de 0, hay un corto. Si queda cerca del valor fijado, el límite es un poco bajo | S9 | V | no |
| 10.6 | Encender un riel a la vez si hay habilitaciones independientes; medir la tensión en los pines del IC, no a la salida del regulador | S2 | R | no |
| 10.7 | Cámara térmica para encontrar el componente que consume; se ve una subida de menos de 1 °C | S9 | V | no |
| 10.8 | Dejar los módulos caros (Arduino, Raspberry Pi) desconectados en el primer encendido | S21 | V | no |
| 10.9 | Reloj: un oscilador que no arranca es de las fallas más comunes. En cristales: condensadores de carga, pista larga, humedad o pieza defectuosa | S2 | R | no |
| 10.10 | Si el programador no ve el chip, revisar alimentación y reset antes que el cableado | S2 | R | no |
| 10.11 | Prueba funcional mínima: GPIO, ADC con tensión conocida, memoria escrita y leída, salidas, lazos | S2 | R | no |
| 10.12 | Registrar fecha, placa, tensiones, consumos, reloj, capturas y fotos. La lista de cambios de la revisión 2 empieza durante la puesta en marcha | S2 | R | no |

### B11. Componentes y segunda fuente

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 11.1 | Un componente de fuente única es un punto único de falla | S3 | R | sí (con datos de suministro) |
| 11.2 | «Compatible pin a pin» no es «eléctricamente idéntico». Comparar también comportamientos de borde: tiempo de reset al encender y umbrales de brown-out | S3, S22 | V | no |
| 11.3 | Calificar un alternativo: análisis de la hoja de datos completa (máximos absolutos incluidos), SPICE donde haya modelo, prueba del prototipo en todo el rango, documentación | S3 | R | no |
| 11.4 | La calificación vence: un cambio de proceso o de die puede cambiar al alternativo | S3 | R | no |
| 11.5 | Fuente única aceptable: capacidad única (FPGA, sensor especial), prototipos, MLCC estándar, piezas genéricas muy disponibles. Un regulador central sí exige segunda fuente | S3, S22 | V | parcial |
| 11.6 | Huellas múltiples para montar un alternativo sin rehacer la placa | S23 | V | sí |
| 11.7 | En fin de vida, el componente suele quedar disponible solo en volúmenes bajos y a mayor costo | S24 | V | parcial |
| 11.8 | El BOM guarda, por cada línea: parte principal y alternativas, ajustes de diseño necesarios y estado de calificación (probado, solo papel o teórico) | S3 | R | sí |
| 11.9 | Conectores, cristales y pasivos de valores raros pueden ser tan críticos como los semiconductores | S3 | R | parcial |

### B12. Del prototipo a la producción

| # | Lección | Fuente | Conf. | Auto |
| - | ------- | ------ | ----- | ---- |
| 12.1 | Una unidad funcionando no es miles: el suministro y la logística crecen mucho más rápido que el diseño. Hacer un «prototipo de cadena de suministro» con el BOM | S25 | V | no |
| 12.2 | Diseñar la carcasa pensando en el moldeo desde el inicio | S25 | V | no |
| 12.3 | El costo del BOM en prototipo es provisorio hasta tener cotizaciones del fabricante | S25 | V | no |
| 12.4 | Los fabricantes suelen pedir un anticipo grande; una fuente cita 50 % | S25 | V | no |
| 12.5 | Una fuente estima 18 meses de prototipo a producción como normal | S25 | V | no |
| 12.6 | Corridas piloto pequeñas antes de una grande: una corrida grande deja los errores en inventario | S25 | V | no |
| 12.7 | EVT, DVT y PVT validan; no deben usarse para corregir errores que se podían evitar antes | S25 | V | no |
| 12.8 | El primer prototipo rara vez sale perfecto; planificar al menos una revisión | S26 | V | no |
| 12.9 | Pasar ERC y DRC es necesario pero no garantiza una placa que funcione | S15 | V | no |

### B13. Contradicciones entre fuentes

| Tema | Postura A | Postura B | Cómo decidir |
| ---- | --------- | --------- | ------------ |
| Anillo de tierra en el borde | S1: evita pistas en el borde y da «algo mejor» de EMI | S4: no baja las emisiones en promedio; solo con un objetivo concreto | Registrar el objetivo (unión a carcasa, ESD). Sin objetivo, no se recomienda |
| Tierras analógica y digital separadas | S1 pregunta si conviene separarlas y unirlas en un punto | S4: casi nunca hace falta | Aplicar la prueba de 4.3 |
| Posición del desacoplo | Varias guías: lo más cerca del pin | S5, S13: depende de los planos, el encapsulado y el objetivo | Regla de partida; simular si el objetivo es de miliohms |

### B14. Qué puede revisar el sistema hoy y qué no

- **Automatizable desde KiCad** (columna Auto = sí): unas 40 reglas, sobre todo de disposición, desacoplo, fabricación y puntos de prueba. Muchas necesitan un perfil (valores del fabricante o de la norma) para tener un número contra el cual comparar.
- **Parcial**: el sistema puede marcar una sospecha, pero decide una persona (por ejemplo, si una ferrita tiene margen de corriente).
- **No automatizable**: puesta en marcha, EMC real, calificación de alternativos y lecciones de producción. Entran a la base como conocimiento para explicar y para preguntar, no como pruebas.

Siguiente paso propuesto: convertir las reglas `Auto = sí` en pruebas del catálogo ([reglas por prueba](handoff/02-reglas-por-prueba.md)), cada una con su fuente.

## Parte C · Modificar una placa

### C1. Bucle

1. Partir de un requisito o de un hallazgo del motor.
2. Clasificar el cambio (C2) y leer qué hay que repetir (C3).
3. Aplicar el cambio **en una copia**. El original no cambia ([RU-4, RU-6](handoff/01-reglas-universales.md)).
4. Volver a correr ERC y DRC con las **mismas reglas**. Relajar o excluir una regla no es una corrección.
5. Comparar hallazgos y métricas con la revisión de origen.
6. Una persona aprueba. Lo que no se puede simular queda como prueba pendiente del primer encendido.

### C2. Autonomía del agente por tipo de cambio

| Nivel | Cambios | El agente |
| ----- | ------- | --------- |
| A · Aplica en copia y verifica | Mover o ensanchar pistas de redes lentas, valores de pasivos equivalentes, serigrafía, puntos de prueba, agujeros de montaje dentro del contorno | Entrega la copia verificada con el motor |
| B · Propone y una persona revisa | Conectores, sensores y buses lentos, reguladores secundarios, contorno, reubicación de bloques | Entrega propuesta, análisis y pruebas a repetir |
| C · Solo asiste | Radio y antena, memoria DDR, pares diferenciales rápidos, regulador principal, número de capas, cualquier cosa conectada a la red eléctrica | Prepara datos, lista riesgos y pruebas |

Un tipo de cambio sube de nivel solo cuando las evaluaciones del agente lo demuestran ([IA-TESTS.md](IA-TESTS.md)).

Las interfaces rápidas (USB, HDMI, Ethernet, PCIe, MIPI, SDIO y RF) tienen fichas, bloques, reglas y criterios para pasar de C a B en [`knowledge/interfaces/`](../../knowledge/interfaces/README.md).

### C3. Qué repetir después de cada cambio

Todo cambio repite ERC, DRC, paridad esquema-placa y revisión del BOM. Además:

| Cambio | Repetir |
| ------ | ------- |
| Geometría de pistas o vías en redes lentas | Ninguna prueba extra |
| Pasivo equivalente | Derating, disponibilidad |
| Pasivo en un regulador o en desacoplo | Estabilidad, ondulación y arranque en el primer encendido |
| Regulador | Árbol de potencia, protección, temperatura, ondulación |
| Conector | Huella contra hoja de datos, orientación respecto de la carcasa, corriente por pin, [pruebas de conectores](#pruebas-de-conectores-en-el-primer-encendido) |
| Sensor o bus lento | Mapa de direcciones, pull-ups, niveles lógicos, firmware |
| Radio o antena | Zona libre de cobre, ajuste de la antena, alcance; certificación de radio si no es un módulo certificado |
| Procesador o memoria | Hoja de datos y errata, pines de arranque, reloj, programación, firmware completo |
| Contorno o alturas | Encaje con la carcasa o maqueta, zonas prohibidas |
| Número de capas o apilado | Impedancias, perfil del fabricante, todo el ruteo rápido |
| Tensión de red o aislamiento | Revisión humana completa; separaciones; laboratorio |

### C4. Ejemplo real: corregir una separación

Placa A de la sonda del repositorio (`pcbqa/examples/kicad-10.0.8-sonda/A`): dos pistas de 0,25 mm de ancho con 0,10 mm de separación, y el DRC exige 0,20 mm.

- Cambio de nivel A: mover la pista SIG_B de y = 60,35 a y = 60,50 mm en una copia.
- Resultado calculado: 0,25 mm de separación. El hash del original no cambió.
- La revisión B del equipo movió la misma pista a y = 61,0 mm.
- **Pendiente:** confirmar con `kicad-cli pcb drc` sobre la copia. El cálculo propio no reemplaza al motor.

## Parte D · Aprender de diseños abiertos

Existen diseños completos publicados con esquema, placa y reglas. El agente puede leerlos y aprender de ellos cómo resolvió otro equipo un bloque.

### D1. Método

1. **Registrar la fuente:** URL, commit, licencia, fecha y si el diseño se verificó con prototipos.
2. **Extraer lo legible por máquina:** apilado (`.kicad_pcb`), clases de red y reglas (`.kicad_pro`, `.kicad_dru`), BOM, posiciones, hojas del esquema y conectores.
3. **Escribir un patrón** por bloque, con la marca **Extraída** y el commit.
4. **Contrastar** con la guía del fabricante del chip. Las diferencias quedan escritas.
5. **Respetar la licencia:** Apache-2.0, MIT y CERN-OHL permiten reutilizar con atribución. Un repositorio sin licencia sirve para estudiar, no para copiar.
6. Usar el patrón como punto de partida, nunca como prueba de que funciona.

### D2. Ejemplo de extracción

De [antmicro/ddr5-tester](https://github.com/antmicro/ddr5-tester) (Apache-2.0, rama `main`, 2026-12-06). Marca: **Extraída**.

- **Apilado:** 12 capas de cobre; núcleo Isola 370HR de 0,10 mm (εr 4,04; tan δ 0,021); prepreg PR1080 de 0,07 mm (εr 3,92); cobre externo de 0,035 mm e interno de 0,018 mm; acabado ENIG.
- **Clases de impedancia:** DQ de DDR a 40 Ω (0,38 mm externa, 0,148 mm interna); DQS a 80 Ω diferencial; PCIe a 85 Ω diferencial (0,22 mm, separación 0,16 mm); 100 Ω diferencial para Ethernet y HDMI. Reglas más estrechas dentro del encapsulado de la FPGA.
- **Asignación:** 154 patrones que asignan redes a clases; mínimos de 0,1 mm de pista y separación.

Lecciones:
- Un diseño abierto trae reglas listas para leer, no solo dibujos.
- Las fuentes no coinciden: este diseño usa 40/80 Ω y la guía de AMD para DDR4 en Versal pide 50/90 Ω. Se guardan ambos valores con su fuente.
- Los anchos están calculados para un apilado concreto. Con otro fabricante o material hay que recalcularlos.

### D3. Qué estudiar

| Para aprender | Fuente | Estado |
| ------------- | ------ | ------ |
| MCU con Wi-Fi: circuito mínimo, checklist de esquema, layout de RF | [Guía de hardware ESP32-S3 de Espressif](https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/index.html) (también [en chino](https://www.espressif.com/sites/default/files/documentation/esp32-s3_hardware_design_guidelines_cn.pdf)) | Según la página |
| Layout de alta velocidad general | [TI SPRAAR7](https://ti.com/lit/spraar7) | Según la página |
| Termostato con ESP32 y 24 VAC | [smeisner/smart-thermostat](https://github.com/smeisner/smart-thermostat) (GPL-3.0) | Revisado |
| Controlador HVAC en KiCad | [rrendec/hvac-eda](https://github.com/rrendec/hvac-eda) (sin licencia SPDX) | Revisado |
| Lentes con placa rígida y flexible en KiCad | [Mentra OpenSourceSmartGlasses](https://github.com/Mentra-Community/OpenSourceSmartGlasses) (sin licencia declarada) | Revisado |
| Lentes con módulo comprado, sin PCB propia | [OpenGlass](https://github.com/BasedHardware/OpenGlass) (MIT), hoy [omiGlass](https://docs.omi.me/doc/hardware/omiGlass) | Revisado |
| Placas portadoras de módulos | [antmicro/jetson-orin-baseboard](https://github.com/antmicro/jetson-orin-baseboard), [antmicro/kria-k26-devboard](https://github.com/antmicro/kria-k26-devboard) (Apache-2.0) | Revisado |
| Memoria DDR4/DDR5 y PCIe | [antmicro/ddr5-tester](https://github.com/antmicro/ddr5-tester), [antmicro/data-center-dram-tester](https://github.com/antmicro/data-center-dram-tester) (Apache-2.0) | Revisado |
| Miles de proyectos de aficionados con EasyEDA | [oshwhub, la plataforma de hardware abierto de LCSC/JLC](https://oshwhub.com/hecz/temperature-and-humidity-detector-7489354a) (licencia por proyecto) | Según la página |

## Fuentes

- **S1** · henrikh, *PCB checklist* (GitHub): [repo](https://github.com/henrikh/pcb-checklist) · [contenido](https://raw.githubusercontent.com/henrikh/pcb-checklist/master/docs/index.html)
- **S2** · Applied EE notebook, *Bring-up checklists*: [enlace](https://applied-ee.github.io/ee-notebook/docs/design-development/prototyping-and-bring-up/bring-up-checklists) (leído por resumen: confianza R)
- **S3** · Applied EE notebook, *Second-source strategies*: [enlace](https://applied-ee.github.io/ee-notebook/docs/design-development/part-selection-and-sourcing/second-source-strategies) (leído por resumen: confianza R)
- **S4** · LearnEMC, *Bad EMC advice recently spotted on the internet*: [enlace](https://learnemc.com/bad-advice)
- **S5** · LearnEMC, *What people (and AI agents) get wrong about PCB decoupling*: [enlace](https://learnemc.com/emc-blog-03)
- **S8** · *Comprehensive review checklist for PCB production files* (DEV Community): [enlace](https://dev.to/yoy/comprehensive-review-checklist-for-pcb-production-files-97p)
- **S9** · Altium, *Expert tips: safely powering your new PCB the first time*: [enlace](https://resources.altium.com/p/expert-tips-safely-powering-your-new-pcb-first-time)
- **S10** · Fuentes de EMC y retorno: [IEEE EMC Top Ten](https://ewh.ieee.org/r6/lac/emc/announcements/EMC_10_Top_Ten_EMC_Problems_with_EMC_Troubleshooting_Ver_5.pdf) · [Altium, por qué falla EMC](https://resources.altium.com/p/why-90-electronics-fail-emc-tests-and-how-fix-it) · [Electronic Design, 7 problemas de EMC](https://www.electronicdesign.com/55407312) · [Interference Technology](https://interferencetechnology.com/understanding-common-mode-current-paths-in-conducted-emissions/)
- **S11** · TI, guía de layout en hojas de datos de convertidores DC/DC: [LMR33630](https://ti.com/document-viewer/LMR33630/datasheet/GUID-EEA0597C-5A09-4B22-9506-6BFB11DCCE13) · [Common mistakes in DC/DC converters (slup384)](https://www.ti.com/seclit/ml/slup384/slup384.pdf)
- **S12** · Analog Devices, *AN-136: PCB layout considerations for non-isolated switching power supplies*: [enlace](https://www.analog.com/en/resources/app-notes/an-136.html)
- **S13** · Desacoplo: [Altium, cuándo importa la posición](https://resources.altium.com/p/when-does-decoupling-capacitor-location-matter-pcb) · [EEVblog, power decoupling myths](https://eevblog.com/forum/projects/power-decoupling-myths/msg3152990) · [Altium, mitos de tierra](https://resources.altium.com/p/emc-expert-debunks-common-pcb-grounding-myths)
- **S14** · ESD en USB: [NSF PAR, paper 10465811](https://par.nsf.gov/servlets/purl/10465811) · [NSF PAR, paper 10393476](https://par.nsf.gov/servlets/purl/10393476) · [patente 11757281](https://patents.justia.com/patent/11757281) · [patente 10978869](https://patents.justia.com/patent/10978869)
- **S15** · *PCB design rules – design review checklist*: [enlace](https://jak-services.github.io/en/pcb-design-rules.html)
- **S16** · element14, *12 biggest PCB mistakes*: [enlace](https://community.element14.com/technologies/embedded/b/blog/posts/12-biggest-pcb-mistakes-from-layout-to-manufacturing)
- **S17** · Ensamblaje JLCPCB: [términos de ensamblaje](https://jlcpcb.com/help/article/terms-and-conditions-of-jlcpcb-assembly-service) · [autoinspección](https://jlcpcb.com/help/article/smt-after-sales-customer-self-inspection-guide) · [EasyEDA, rotación](https://easyeda.com/forum/topic/C10418-rotation-inconsistency-between-preview-and-DFM-analysis-1fd042a8ebde40d7b9e457f2d4660938) · [EEVblog, ensamblaje JLC](https://eevblog.com/forum/manufacture/jlc-pcb-prototype-assembly-incredibly-cheap/msg3101458) · [corrección de orientación (GitHub)](https://www.github.com/JLCPCB/JLCPCB-SMT-Assembly-Components-orientation-fix)
- **S18** · sci.electronics.design, puntos de prueba: [enlace](https://groups.google.com/g/sci.electronics.design/c/tyP2QvN0DpQ)
- **S19** · Promax, *Pogo pin test fixture*: [enlace](https://promaxpogopin.com/blog/test-probe/pogo-pin-test-fixture/)
- **S20** · Jigs con pogo: [gist de snhobbs](https://gist.github.com/snhobbs/55278e0fbc964a325171f287a9374622) · [TinyG test jigs](https://github.com/synthetos/TinyG/wiki/Test-Jigs)
- **S21** · element14, *How do you start up an untested circuit board?*: [hilo](https://community.element14.com/technologies/experts/f/forum/50765/how-do-you-start-up-an-untested-circuit-board/196553) · [respuesta sobre módulos](https://community.element14.com/technologies/experts/f/forum/50765/how-do-you-start-up-an-untested-circuit-board/196539)
- **S22** · Avnet, *Managing component obsolescence and second source risk*: [enlace](https://www.avnet.com/americas/resources/article/managing-component-obsolescence-and-second-source-risk-in-an-ai-era/)
- **S23** · Altium, *Design survival guide in a world of parts shortages*: [enlace](https://resources.altium.com/p/design-survival-guide-world-parts-shortages)
- **S24** · Electronic Design, *Best practices to address supply chain shortages*: [enlace](https://www.electronicdesign.com/markets/automation/article/21236533/intelligent-product-solutions-6-best-practices-in-product-design-to-address-supplychain-shortages)
- **S25** · Del prototipo a producción: [Predictable Designs](https://predictabledesigns.com/13-reasons-why-hardware-startups-fail-and-how-to-make-sure-yours-doesnt/) · [TechCrunch](https://techcrunch.com/2023/04/18/how-to-avoid-hardware-pitfalls) · [Hackaball](https://medium.com/the-many/hackaball-hardware-lessons-a4d14c69670d) · [StartupBlink](https://www.startupblink.com/blog/14-common-mistakes-hardware-startups-avoid/)
- **S26** · Errores de principiante: [DigiKey forum](https://forum.digikey.com/t/common-pcb-design-mistakes-beginners-make-and-how-to-avoid-them/70102) · [JLCPCB](https://jlcpcb.com/blog/pcb-design-mistakes-of-beginners)

**No se pudieron leer:** Reddit (bloqueo de lectura automática) y los ejercicios de revisión de layout y esquema de un convertidor buck del MIT ([layout](https://efi.mit.edu/spring26/ex04/buckboard_layoutreview), [esquema](https://efi.mit.edu/spring26/ex03/buckboard_schematicreview)), que respondieron error 502. Vale la pena reintentar el MIT más tarde.

Fuentes de las partes A, C y D: los enlaces están en cada tabla.
