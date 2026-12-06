# Conocimiento práctico de diseño de PCB y hardware

Estado: **borrador**, primera carga de la base descrita en [`BASE-CONOCIMIENTO.md`](BASE-CONOCIMIENTO.md). Recopila prácticas de ingenieros: checklists públicos, foros, LearnEMC y notas de aplicación de fabricantes.

Este documento tiene dos partes: las prácticas de ingenieros (secciones 1 a 14) y, a continuación, la [base de conocimiento de diseño de servidores](#base-de-conocimiento-diseño-de-servidores). Las marcas de confianza `V` y `R` valen solo para la primera.

## Cómo leer este documento

**Reddit no se pudo leer.** `www.reddit.com` y `old.reddit.com` bloquean la lectura automática, y el buscador no indexa sus hilos. Este documento usa fuentes equivalentes que sí se pudieron leer. Para sumar Reddit hay que copiar a mano los hilos o la wiki de r/PrintedCircuitBoard y r/AskElectronics.

Cada regla lleva:

- **Fuente**: etiqueta de la lista del final.
- **Confianza**: `V` = leída en el texto de la fuente; `R` = viene de un resumen de la página, hay que verificarla antes de usarla como regla.
- **Auto**: `sí` = se puede revisar desde los archivos de KiCad (placa, esquema o BOM); `parcial` = se puede detectar una señal, pero decide una persona; `no` = requiere medición, laboratorio o criterio humano.

Una regla práctica no es una norma. Sirve para revisar y preguntar, no para declarar que una placa cumple. Donde las fuentes se contradicen, se indica en la sección 13.

## 1. Esquema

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

## 2. Disposición y ruteo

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

## 3. Alimentación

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

## 4. Tierra y camino de retorno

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

## 5. Desacoplo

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

## 6. EMC y ESD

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

## 7. Térmica

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 7.1 | Componentes sensibles a la temperatura lejos de los que calientan | S1 | V | parcial |
| 7.2 | Vías térmicas en los pads térmicos; espacio para disipadores | S1 | V | sí |
| 7.3 | Derating por temperatura, tensión y corriente | S1 | V | parcial (con hoja de datos) |
| 7.4 | Conectores, interruptores, shunts y FETs con capacidad para la corriente y la temperatura ambiente. Muchas fallas ocurren en componentes y conectores antes que en pistas | S15 | V | parcial |
| 7.5 | Via-in-pad mal soldada puede romper el plano de tierra | S16 | V | parcial |

## 8. Fabricación y ensamblaje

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

## 9. Puntos de prueba y diseño para prueba

| # | Regla | Fuente | Conf. | Auto |
| - | ----- | ------ | ----- | ---- |
| 9.1 | Puntos de prueba en redes críticas; pads para flying probe, cama de clavos o pogo | S1, S8 | V | sí |
| 9.2 | Decidir qué señales interesan antes de rutear; con muchas E/S, los puntos de prueba ocupan mucha placa | S18 | V | parcial |
| 9.3 | Pad de prueba: 0,89 mm nominal (rango 0,38 a 1,02 mm); separación mínima de 1,27 mm, preferida 2,54 mm. Valores de un fabricante de fixtures, no de norma | S19 | V | sí (con perfil) |
| 9.4 | Usar los huecos de montaje como referencia de alineación del fixture; el largo del pogo depende del espesor de la placa y de la compresión | S20 | V | parcial |
| 9.5 | Puntos de tierra cerca de los puntos de prueba analógicos | S1 | V | sí |
| 9.6 | Serigrafía con puntos de prueba, LEDs, botones, conectores y puentes rotulados | S1 | V | sí |
| 9.7 | Resistencias de 0 Ω o puentes para aislar circuitos durante la depuración | S21 | V | parcial |

## 10. Puesta en marcha (primer encendido)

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

## 11. Componentes y segunda fuente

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

## 12. Del prototipo a la producción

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

## 13. Contradicciones entre fuentes

| Tema | Postura A | Postura B | Cómo decidir |
| ---- | --------- | --------- | ------------ |
| Anillo de tierra en el borde | S1: evita pistas en el borde y da «algo mejor» de EMI | S4: no baja las emisiones en promedio; solo con un objetivo concreto | Registrar el objetivo (unión a carcasa, ESD). Sin objetivo, no se recomienda |
| Tierras analógica y digital separadas | S1 pregunta si conviene separarlas y unirlas en un punto | S4: casi nunca hace falta | Aplicar la prueba de 4.3 |
| Posición del desacoplo | Varias guías: lo más cerca del pin | S5, S13: depende de los planos, el encapsulado y el objetivo | Regla de partida; simular si el objetivo es de miliohms |

## 14. Qué puede revisar el sistema hoy y qué no

- **Automatizable desde KiCad** (columna Auto = sí): unas 40 reglas, sobre todo de disposición, desacoplo, fabricación y puntos de prueba. Muchas necesitan un perfil (valores del fabricante o de la norma) para tener un número contra el cual comparar.
- **Parcial**: el sistema puede marcar una sospecha, pero decide una persona (por ejemplo, si una ferrita tiene margen de corriente).
- **No automatizable**: puesta en marcha, EMC real, calificación de alternativos y lecciones de producción. Entran a la base como conocimiento para explicar y para preguntar, no como pruebas.

Siguiente paso propuesto: convertir las reglas `Auto = sí` en entradas del catálogo de pruebas ([`CATALOGO-PRUEBAS.md`](CATALOGO-PRUEBAS.md)), cada una con su fuente.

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

---

## Base de conocimiento: diseño de servidores

Conocimiento teórico y técnico para llevar un servidor desde el requisito del cliente hasta el producto, y para que el sistema pueda proponer, probar y modificar placas.

Estado: **versión 0.1, sin verificar contra fuentes primarias** (creada el 2026-12-06).

### Cómo leer la confianza

Marcas definidas en [`BASE-CONOCIMIENTO.md`](BASE-CONOCIMIENTO.md):

| Marca | Significado | Qué puede hacer el sistema |
| ----- | ----------- | -------------------------- |
| **Verificada** | Copiada de la fuente primaria con cláusula o página | Afirmarla citando la fuente |
| **Calculada** | Fórmula con sus entradas a la vista | Usarla si todas las entradas tienen fuente |
| **Supuesta** | No verificada | Orientar preguntas y búsquedas. Nunca decidir un resultado |

**Todo el contenido de esta base es `Supuesta` salvo que una línea diga otra cosa.** Viene del conocimiento general del modelo y de búsquedas web resumidas (listadas en [Fuentes de la base de servidores](#fuentes-de-la-base-de-servidores)). Ningún número sirve como regla de diseño hasta que alguien lo copie de la fuente primaria.

### Índice

| Sección | Contenido |
| ------- | --------- |
| [Ciclo de producto: del requisito a la producción](#ciclo-de-producto-del-requisito-a-la-producción) | Del requisito a la producción: etapas, compuertas y entregables |
| [Fundamentos teóricos](#fundamentos-teóricos) | Teoría: circuitos, electromagnetismo, semiconductores, digital, térmica, mecánica, fiabilidad |
| [Arquitectura de un servidor](#arquitectura-de-un-servidor) | Bloques de un servidor, plataformas, formatos y **barreras de acceso** |
| [Interfaces y protocolos](#interfaces-y-protocolos) | Memoria, PCIe, CXL, red, almacenamiento y buses de gestión |
| [Integridad de señal](#integridad-de-señal) | Canales de alta velocidad, pérdidas, diafonía, simulación |
| [Potencia](#potencia) | Fuentes, distribución, VRM, PDN, secuencia y protección |
| [Térmica y mecánica](#térmica-y-mecánica) | Aire, líquido, entorno, chasis y rack |
| [PCB, fabricación y ensamblaje](#pcb-fabricación-y-ensamblaje) | Stackup, materiales, vías, DFM, ensamblaje e inspección |
| [Firmware y seguridad](#firmware-y-seguridad) | BIOS/UEFI, BMC, CPLD, raíz de confianza |
| [Pruebas y validación](#pruebas-y-validación) | Bring-up, validación, producción y depuración |
| [Normas y certificación](#normas-y-certificación) | Seguridad, EMC, energía, ambiente y mercados |
| [Suministro y manufactura](#suministro-y-manufactura) | Componentes, proveedores, EVT/DVT/PVT, calidad |
| [Herramientas](#herramientas) | EDA, simulación, laboratorio y qué puede automatizarse |
| [Diseño asistido: modificar placas según el objetivo del cliente](#diseño-asistido-modificar-placas-según-el-objetivo-del-cliente) | **Cómo el sistema modifica placas según el objetivo del cliente** |
| [Brechas y plan](#brechas-y-plan) | Qué falta, cuánto cuesta conseguirlo y en qué orden |
| [Plantilla: requisitos del cliente](#plantilla-requisitos-del-cliente) | Entrada que el sistema necesita antes de diseñar |
| [Plantilla: matriz de cambios](#plantilla-matriz-de-cambios) | Qué hay que repetir cuando algo cambia |
| [Plantilla: entrada de conocimiento](#plantilla-entrada-de-conocimiento) | Formato para agregar o verificar conocimiento |

### Reglas para el sistema

1. Sin requisito escrito no hay diseño; sin entrada declarada una prueba queda `not_executed`.
2. El motor o la medición deciden. La IA explica y propone.
3. Un dato `Supuesta` nunca cambia una placa sin revisión humana.
4. La documentación bajo NDA o con licencia restrictiva no entra a esta base ni se envía a un modelo externo sin permiso escrito.

## Ciclo de producto: del requisito a la producción

Confianza: `Supuesta` (práctica habitual de la industria; cada empresa la ajusta).

### Etapas

| # | Etapa | Entrada | Salida | Compuerta para avanzar |
| - | ----- | ------- | ------ | ---------------------- |
| 1 | Requisitos | Carga de trabajo del cliente, presupuesto, entorno, mercados | Especificación de requisitos (PRD) con criterios medibles | Cada requisito tiene valor, unidad y método de verificación |
| 2 | Arquitectura | PRD | Diagrama de bloques, plataforma, presupuesto de potencia, térmico, de líneas PCIe y de costo | Los presupuestos cierran con margen declarado |
| 3 | Selección de componentes | Arquitectura | BOM preliminar, riesgos de suministro, NDA firmados | Componentes críticos disponibles y con documentación |
| 4 | Esquema | BOM, guías de diseño | Esquema, árbol de potencia, árbol de reloj, secuencia, mapa de buses | ERC limpio y revisión humana por bloque |
| 5 | Stackup y floorplan | Esquema, mecánica, fabricante | Apilado, materiales, reglas, ubicación de componentes mayores | Fabricante confirma el apilado; pérdidas estimadas dentro del presupuesto |
| 6 | Layout | Reglas y floorplan | Placa enrutada | DRC limpio y paridad con el esquema |
| 7 | Análisis | Placa, modelos | SI, PI, térmica, mecánica, peor caso, DFM, DFT | Márgenes cumplidos o desviación aprobada |
| 8 | Paquete de fabricación | Placa aprobada | ODB++ o IPC-2581, BOM, posiciones, planos, especificación de pruebas | Revisión DFM del fabricante cerrada |
| 9 | Prototipo (EVT) | Paquete | Primeras placas | Bring-up completo; fallas registradas con causa |
| 10 | Validación de diseño (DVT) | Revisión corregida | Informes eléctricos, térmicos, de sistema; pre-compliance | Todos los requisitos verificados |
| 11 | Certificación | Unidades representativas | Informes de laboratorio acreditado | Certificados de cada mercado |
| 12 | Validación de producción (PVT) | Línea real | Rendimiento de línea, tiempos, fixtures de prueba | Rendimiento sobre el objetivo acordado |
| 13 | Producción masiva | Línea validada | Unidades con trazabilidad por número de serie | Control estadístico estable |
| 14 | Sostenimiento y fin de vida | Datos de campo | Cambios de ingeniería (ECO), avisos de cambio, reemplazos, parches de firmware | Cada cambio re-valida según la [matriz](#plantilla-matriz-de-cambios) |

### Entregables que deben quedar versionados

PRD · diagrama de bloques · presupuestos (potencia, térmico, líneas, costo, error de reloj) · esquema · placa · reglas · apilado · BOM con alternativos · modelos y condiciones de simulación · secuencia de encendido · mapa de GPIO e I2C/I3C · versiones de firmware · plan de pruebas · resultados por número de serie · ECO · certificados.

### Trazabilidad mínima

`requisito → decisión de diseño → prueba → resultado → revisión de placa`. Si un requisito no tiene prueba, no está verificado. Si una prueba no apunta a un requisito, sobra o falta el requisito.

### Roles que el proceso exige

Arquitectura de sistema, hardware digital, potencia, integridad de señal y potencia, layout, mecánica, térmica, firmware (BIOS, BMC, CPLD), validación, cumplimiento, manufactura y calidad, suministro. El sistema puede asistir a todos; las firmas de aprobación son de personas.

## Fundamentos teóricos

Confianza: `Supuesta` hasta citar libro y página. Las fórmulas son `Calculada` cuando todas sus entradas tienen fuente. Bibliografía en [Fuentes de la base de servidores](#fuentes-de-la-base-de-servidores).

### 1. Circuitos

- Leyes de Ohm y Kirchhoff; Thévenin y Norton.
- Potencia: `P = V·I = I²R`. En alterna: potencia activa, reactiva y factor de potencia.
- Transitorios: `τ = RC`, `τ = L/R`; resonancia `f0 = 1/(2π√(LC))`.
- Respuesta en frecuencia, Bode, estabilidad de lazos (margen de fase y de ganancia).
- Conmutación inductiva: `v = L·di/dt`. Corriente en capacitores: `i = C·dv/dt`.
- Ruido: térmico, de conmutación, rebote de tierra.

### 2. Electromagnetismo y líneas de transmisión

- Ecuaciones de Maxwell; campos en dieléctricos y conductores.
- La corriente de retorno de alta frecuencia sigue el camino de menor inductancia: justo bajo la pista, sobre su plano de referencia.
- Una pista es línea de transmisión cuando su retardo es comparable al tiempo de subida.
- Impedancia sin pérdidas: `Z0 = √(L/C)`. Reflexión: `Γ = (ZL − Z0)/(ZL + Z0)`.
- Microstrip (aproximación IPC-2141, con rango de validez limitado): `Z0 ≈ 87/√(εr+1.41) · ln(5.98h/(0.8w+t))`.
- Stripline centrada (aproximación): `Z0 ≈ 60/√εr · ln(4b/(0.67π(0.8w+t)))`.
- Retardo: `tpd = √εr,eff / c` (del orden de 6 a 7 ps/mm en laminados tipo FR-4).
- Efecto pelicular en cobre: `δ = √(ρ/(π·f·μ))`, cerca de 2,1 µm a 1 GHz.
- Pérdidas: de conductor (∝ √f, más rugosidad) y de dieléctrico (∝ f·tan δ).
- Dominio de la frecuencia: parámetros S (inserción, retorno, diafonía), TDR.

Las fórmulas cerradas sirven para estimar. La geometría final se define con un solucionador de campo y la confirmación del fabricante.

### 3. Semiconductores

- Diodos, BJT, MOSFET (RDS(on), carga de compuerta, SOA, diodo de cuerpo), GaN y SiC.
- Pérdidas de conmutación y de conducción.
- E/S: niveles lógicos, diferencial, CML, open-drain, ESD, latch-up.
- Encapsulados: BGA, LGA, QFN; paso, vías de escape, coplanaridad.

### 4. Electrónica digital y arquitectura de computadores

- Lógica síncrona; setup, hold, metaestabilidad, cruce de dominios de reloj.
- Relojes: PLL, jitter (aleatorio y determinista), skew, spread spectrum.
- CPU: núcleos, caché, coherencia, NUMA, interconexión entre sockets.
- Jerarquía de memoria; ancho de banda frente a latencia.
- E/S: MMIO, DMA, interrupciones, IOMMU.
- FPGA y CPLD: HDL, restricciones de tiempo, verificación.

### 5. Señales, control y medición

- Fourier, ancho de banda de un flanco (`BW ≈ 0.35/tr`, 10 % a 90 %).
- Muestreo y cuantización.
- Modulación NRZ y PAM4; ecualización (CTLE, FFE, DFE); BER y diagrama de ojo.
- Control: PID, compensación de convertidores, control de ventiladores.
- Metrología: incertidumbre, carga de la sonda, calibración, de-embedding.

### 6. Termodinámica y fluidos

- Conducción `q = −k∇T`, convección `q = h·A·ΔT`, radiación.
- Red de resistencias térmicas: `Tj = Ta + P·ΣRθ`. `θJA` de la hoja de datos depende de la placa de ensayo y no predice un sistema real.
- Caudal de aire: `V̇ = P/(ρ·cp·ΔT)`. Ejemplo (`Calculada`; ρ = 1,2 kg/m³, cp = 1005 J/kg·K): 1000 W con ΔT = 15 K exigen 0,055 m³/s, cerca de 117 CFM.
- Líquido: `ṁ = P/(cp·ΔT)`. Ejemplo con agua: 1000 W y ΔT = 10 K exigen cerca de 1,4 L/min.
- Leyes de ventiladores: caudal ∝ rpm, presión ∝ rpm², potencia ∝ rpm³.
- Curva del ventilador contra impedancia del chasis; régimen laminar y turbulento.

### 7. Mecánica y materiales

- Tensión, deformación, fatiga; vibración y frecuencias propias; golpe.
- Coeficiente de expansión térmica: fuente de fatiga de soldaduras y grietas en vías.
- Laminados: Tg, Td, Dk, Df, CTE en Z, absorción de humedad.
- Metales, plásticos, interfaces térmicas, corrosión galvánica.

### 8. Fiabilidad y estadística

- Con tasa de falla constante: `R(t) = e^(−λt)`, `MTBF = 1/λ`.
- Tasa anual: `AFR = 1 − e^(−8760/MTBF)`. Con MTBF de 1.000.000 h da cerca de 0,87 % (`Calculada`).
- Curva de bañera, Weibull, aceleración de Arrhenius y Coffin-Manson.
- Predicción: Telcordia SR-332, MIL-HDBK-217F. Son modelos comparativos, no promesas.
- Peor caso, RSS y Monte Carlo; derating.
- FMEA, árbol de fallas, análisis de causa raíz.
- Producción: Cp, Cpk, control estadístico, rendimiento al primer paso.

## Arquitectura de un servidor

Confianza: `Supuesta`; los datos de especificaciones OCP y de acceso vienen de búsqueda web del 2026-12-06 (ver [Fuentes de la base de servidores](#fuentes-de-la-base-de-servidores)).

### 1. Bloques

| Bloque | Qué contiene | Decisiones principales |
| ------ | ------------ | ---------------------- |
| Cómputo | CPU o SoC, uno o dos sockets | Arquitectura (x86, Arm, RISC-V), TDP, canales, líneas |
| Memoria | DIMM o soldada | Canales, DIMM por canal, capacidad, ECC, RAS |
| Expansión | Slots, risers, cables, OCP NIC 3.0 | Reparto de líneas, bifurcación, retimers, switches |
| Aceleradores | GPU o ASIC | Potencia, enfriamiento, topología |
| Almacenamiento | NVMe, SATA, SAS; M.2, U.2, E1.S, E3.S | Backplane, hot-plug |
| Chipset o PCH | E/S de baja velocidad (según plataforma; muchos SoC lo integran) | Puertos |
| Gestión | BMC, su DRAM y flash, red dedicada | Integrado o en módulo DC-SCM |
| Lógica de plataforma | CPLD/FPGA para secuencia, reset, LED | Qué se resuelve en lógica y qué en firmware |
| Relojes | Generadores y buffers | Presupuesto de jitter, SRIS/SRNS |
| Potencia | PSU, distribución, VRM, hot-swap | 12 V o 48 V, redundancia |
| Térmica | Disipadores, ventiladores, placas frías | Aire o líquido |
| Mecánica | Chasis, rieles, carriers, cables | Altura en U, servicio |
| Seguridad | Raíz de confianza, TPM, flash protegida | Cadena de arranque |

### 2. Plataformas y barrera de acceso

**Este es el condicionante principal del proyecto.** Una placa madre de CPU de servidor no se diseña solo con información pública.

| Ruta | Documentación | Dificultad | Observación |
| ---- | ------------- | ---------- | ----------- |
| Intel Xeon | Guías de plataforma bajo NDA corporativo (portal RDC) | Muy alta | Parte del material exige acuerdos más estrictos |
| AMD EPYC | Se presume NDA y relación con AMD; **no confirmado** en la búsqueda | Muy alta | Preguntar a AMD o a un distribuidor |
| Arm de servidor (por ejemplo, Ampere) | Condiciones **por confirmar** | Alta | Consultar al fabricante |
| Módulo COM-HPC Server + placa portadora | Guía de diseño de portadora de PICMG descargable; la especificación completa se necesita junto a ella (confirmar condiciones) | Media | La CPU y la memoria vienen resueltas en el módulo |
| OCP DC-MHS (placa procesadora de terceros + chasis, módulo de gestión, E/S) | Especificaciones públicas | Media a alta | Permite diseñar alrededor de una HPM |
| Placas satélite: risers, backplanes, distribución de potencia, módulo BMC, tarjetas | Specs públicas o por membresía | Baja a media | Buen punto de entrada |

**Recomendación:** avanzar en este orden: placas satélite → módulo BMC o DC-SCM → portadora COM-HPC Server → placa madre completa (con NDA y socio).

### 3. Estándares modulares (OCP)

- **DC-MHS:** familia de placa procesadora modular. M-FLW (ancho completo) y M-DNO (ancho parcial) tienen especificación base; se encontraron v1.2 RC3 de M-FLW (2024) y v1.1 RC2 de M-DNO (2024).
- **DC-SCM:** módulo de control seguro (BMC, raíz de confianza, flash). La revisión más nueva encontrada es 2.2 ver. 1.0 (2025-10-16).
- **OCP NIC 3.0:** formato de tarjeta de red.
- **Open Rack V3:** rack de 21 pulgadas con barra de 48 V.
- **CRPS / M-CRPS:** formato de fuente redundante.
- Otros a revisar: NVIDIA MGX, EDSFF (SNIA SFF-TA), conectores y cables MCIO.

Confirmar siempre la revisión vigente en opencompute.org antes de fijarla en un proyecto.

### 4. Formatos

- Rack de 19 pulgadas (EIA-310); 1U = 44,45 mm. Servidores 1U, 2U, 4U.
- Blades, multinodo, torre, edge de poco fondo, telco (NEBS).
- Factores de placa: ATX, E-ATX, SSI-CEB/EEB, propietarios, DC-MHS.

### 5. Presupuestos que la arquitectura debe cerrar

1. **Líneas de alta velocidad:** cada slot, NVMe y NIC contra las líneas disponibles.
2. **Potencia:** suma de peor caso por riel, pérdidas de conversión, margen y redundancia.
3. **Térmico:** potencia contra caudal y temperatura de entrada máxima.
4. **Ancho de banda:** memoria y E/S contra la carga del cliente.
5. **Pérdidas de canal:** longitud, material, conectores y retimers.
6. **Área y capas:** ¿cabe y se puede escapar el socket?
7. **Costo y plazo:** BOM, NRE, laboratorio y tiempo de entrega.

### 6. RAS (fiabilidad, disponibilidad, servicio)

ECC y corrección avanzada en memoria, PSU y ventiladores N+1, hot-plug, registro de errores (MCA, PCIe AER), watchdog, actualización de firmware con recuperación, LED de falla y reemplazo sin herramientas.

## Interfaces y protocolos

Confianza: `Supuesta`. Cifras de PCIe 7.0 y CXL 4.0 confirmadas solo por búsqueda web.

### 1. PCI Express (PCI-SIG; especificaciones para miembros)

| Gen | GT/s por línea | Codificación | Nyquist | x16 por sentido (aprox.) |
| --- | -------------- | ------------ | ------- | ------------------------ |
| 3.0 | 8 | NRZ 128b/130b | 4 GHz | 16 GB/s |
| 4.0 | 16 | NRZ 128b/130b | 8 GHz | 32 GB/s |
| 5.0 | 32 | NRZ 128b/130b | 16 GHz | 63 GB/s |
| 6.0 | 64 | PAM4, FLIT con FEC | 16 GHz | 128 GB/s (bruto) |
| 7.0 (publicada en 2025) | 128 | PAM4, FLIT | 32 GHz | 256 GB/s (bruto) |

Conocimiento necesario: capas física, de enlace y de transacción; LTSSM y entrenamiento; ecualización; bifurcación; REFCLK común o independiente; PERST#, CLKREQ#, WAKE#; hot-plug; AER; SR-IOV; retimers y redrivers; CEM (formato de tarjeta y potencia por slot); pruebas de conformidad.

### 2. CXL

- Protocolos CXL.io, CXL.cache y CXL.mem sobre la capa física de PCIe. Dispositivos tipo 1, 2 y 3.
- CXL 4.0 (noviembre 2025) usa 128 GT/s.
- **Alerta de licencia:** según el resumen de búsqueda, los términos de la copia de evaluación del sitio de CXL prohíben procesar la especificación con sistemas de IA. Leer los términos antes de cargarla al sistema.

### 3. Memoria (JEDEC; registro o membresía)

- DDR5: VDD 1,1 V; PMIC en el módulo; dos subcanales por DIMM; ODT y entrenamiento; ECC en chip además del ECC de canal.
- Tipos: UDIMM, RDIMM, LRDIMM, MRDIMM; también LPDDR y HBM.
- Ancho de banda teórico por canal: `MT/s × 8 bytes`. A 6400 MT/s: 51,2 GB/s (`Calculada`).
- Diseño: topología por canal, 1 o 2 DIMM por canal (afecta la velocidad), emparejamiento de longitudes incluyendo el encapsulado, referencia continua, retardo de vías, SPD y gestión por I3C.
- Las reglas de enrutamiento válidas son las de la guía de la plataforma.

### 4. Red

- Ethernet IEEE 802.3: 1/10/25/100/200/400/800 GbE; SerDes NRZ y PAM4.
- Módulos SFP, QSFP, QSFP-DD, OSFP; cobre DAC, óptica, backplane.
- InfiniBand para HPC e IA.
- Gestión: puerto dedicado, NC-SI hacia la NIC.

### 5. Almacenamiento

NVMe (sobre PCIe), SATA, SAS; formatos M.2, U.2, U.3, E1.S, E3.S; backplanes con SGPIO, UBM o VPP; presencia, LED y hot-plug.

### 6. Buses de gestión y baja velocidad

| Bus | Uso | Cuidado |
| --- | --- | ------- |
| I2C / SMBus | Sensores, EEPROM FRU, VRM | Direcciones, capacitancia, pull-ups, buses colgados |
| I3C | SPD y sensores en plataformas nuevas | Compatibilidad con I2C |
| PMBus | Telemetría y control de potencia | Formatos de datos, escritura peligrosa |
| SPI / QSPI | Flash de BIOS y BMC | Multiplexado, protección de escritura |
| eSPI / LPC | CPU o PCH con BMC | Según plataforma |
| UART | Consola | Acceso físico y seguridad |
| JTAG / depuración | Boundary scan, CPU, CPLD | Bloquear en producción |
| USB | KVM virtual, panel | ESD y potencia |
| IPMB, MCTP, PLDM, SPDM, NC-SI (DMTF y otros) | Gestión y atestación entre componentes | Versiones soportadas por cada dispositivo |
| PECI, APML/SB-TSI | Telemetría de CPU (Intel y AMD) | Documentación de plataforma |

### 7. Qué registrar por cada interfaz de un diseño

Revisión de la especificación · velocidad · topología · longitud y pérdida máximas · impedancia · niveles y rieles · reloj · reset y secuencia · prueba de conformidad · fuente y licencia.

## Integridad de señal

Confianza: `Supuesta`. Los límites de cada canal salen de la especificación de la interfaz y de la guía de plataforma.

### 1. Presupuesto de canal

`pérdida total = encapsulado TX + escape + pista + vías + conectores + cable + tarjeta + encapsulado RX`

- Órdenes de magnitud a verificar para PCIe, extremo a extremo en Nyquist: Gen4 cerca de 28 dB, Gen5 cerca de 36 dB, Gen6 cerca de 32 dB.
- Si no cierra: material de menor pérdida, ruta más corta, cable sobre la placa (flyover), retimer.

### 2. Mecanismos que degradan

| Mecanismo | Causa | Mitigación |
| --------- | ----- | ---------- |
| Pérdida de inserción | Conductor, dieléctrico, rugosidad | Laminado de bajo Df, cobre liso, pistas más anchas |
| Reflexión | Discontinuidades de impedancia | Antipads ajustados, pads de capacitor con vacío de referencia |
| Stub de vía | Resonancia | Backdrill, vías ciegas o enterradas |
| Diafonía NEXT/FEXT | Acoplamiento | Separación, stripline, vías de tierra, cuidado en BGA y conector |
| Skew intrapar | Longitud y tejido de fibra | Emparejar donde se genera; vidrio esparcido o ruta en ángulo |
| Conversión de modo | Asimetría | Transiciones simétricas con vías de retorno |
| ISI | Canal limitado en banda | Ecualización TX y RX |
| Jitter | Reloj, potencia, diafonía | Presupuesto de jitter y PDN |
| Retorno roto | Cruce de división de plano | No cruzar; vías de costura al cambiar de capa |

### 3. Método

1. Estimar pérdidas y elegir material antes del layout.
2. Solucionador 2D para secciones; solucionador 3D para vías, conectores y escapes.
3. Pre-layout: barrido de topologías. Post-layout: extracción real.
4. Simulación de canal con parámetros S (Touchstone) y modelos IBIS-AMI.
5. DDR: IBIS, temporización y márgenes por bit.
6. Correlacionar con VNA, TDR en cupones y márgenes medidos en el receptor.

### 4. Métricas

Pérdida de inserción y de retorno, ICN, diafonía, altura y ancho de ojo a un BER dado, COM (Ethernet), skew, margen de temporización DDR.

### 5. Qué puede decir el sistema

| Con | Puede afirmar |
| --- | ------------- |
| Solo geometría y reglas | Heurísticas etiquetadas: stubs, cruces de plano, skew geométrico |
| Apilado confirmado y solucionador | Estimación de impedancia y pérdida |
| Modelos y simulación de canal | Margen simulado, con sus supuestos |
| Medición | Margen medido de esa unidad |

Un DRC limpio no dice nada sobre integridad de señal.

## Potencia

Confianza: `Supuesta`.

### 1. Cadena

`red AC o DC → PSU (CRPS u otra) → 12 V o 48/54 V → hot-swap / eFuse → convertidores intermedios → VRM y reguladores → carga`

Rieles típicos: núcleo de CPU y otros dominios, memoria (12 V al PMIC del DIMM), PCIe 12 V y 3,3 V más auxiliar, standby para BMC, lógica de 1,8/1,2/1,0 V.

### 2. Teoría necesaria

- Reguladores lineales, buck, boost, multifase, LLC y bus converter; PFC en la entrada.
- Buck ideal: `D = Vout/Vin`; ondulación `ΔIL = (Vin − Vout)·D/(L·fsw)`.
- Lazos de control (modo voltaje, corriente, tiempo constante), compensación y estabilidad.
- Magnetismo: saturación, pérdidas de núcleo y cobre.
- MOSFET y etapas DrMOS; pérdidas y SOA.
- Capacitores: ESR, ESL, pérdida de capacidad con polarización DC en cerámicos, vida de electrolíticos y polímeros.

### 3. PDN (red de distribución)

- Impedancia objetivo: `Z = V·tolerancia/ΔI`. Ejemplo (`Calculada`, entradas hipotéticas): 0,8 V, 3 % y escalón de 200 A dan 0,12 mΩ.
- Capas de respuesta: regulador (baja frecuencia), capacitores bulk, cerámicos, planos, encapsulado y die.
- Análisis: caída DC y densidad de corriente (IR drop), impedancia AC, transitorios, vías suficientes, calentamiento del cobre.
- Sensado remoto en el punto de carga.

### 4. Secuencia y protección

- Orden de encendido y apagado, power-good, resets y relojes: se define como tabla y se implementa en CPLD o secuenciador.
- Protecciones: sobrecorriente, sobretensión, subtensión, sobretemperatura, inversión, cortocircuito, inrush.
- Hot-swap: respetar el SOA del MOSFET.
- Energía almacenada: en barras de 48 V y bancos grandes hay riesgo de arco y quemaduras aunque la tensión sea baja.

### 5. PSU y eficiencia

- Redundancia N+1 o N+N, reparto de corriente, hold-up, PMBus.
- Niveles 80 PLUS (Gold, Platinum, Titanium y posteriores): copiar los umbrales de la tabla vigente de CLEAResult.
- La UE fija eficiencia mínima de PSU en el Reglamento 2019/424.
- **Recomendación:** comprar la PSU certificada; no diseñar la etapa conectada a la red.

### 6. Presupuesto de potencia (plantilla)

| Carga | Riel | Típica (W) | Máxima (W) | Pico y duración | Fuente |
| ----- | ---- | ---------- | ---------- | --------------- | ------ |

Dimensionar con máximos y picos, sumar pérdidas por etapa, verificar con una PSU caída y a temperatura máxima.

### 7. Pruebas

Valor y ondulación por riel, respuesta a escalón, Bode del lazo, secuencia, protecciones, eficiencia por carga, térmica, corriente de arranque, pérdida y retorno de red.

## Térmica y mecánica

Confianza: `Supuesta`; ASHRAE según búsqueda web sobre la guía TC 9.9.

### 1. Entorno

- ASHRAE TC 9.9, 5.ª edición (2021): rango recomendado de entrada de 18 a 27 °C para clases A1 a A4; las clases difieren en el rango admisible. H1 (alta densidad) recomienda 18 a 22 °C (confirmar en el texto).
- Además: humedad y punto de rocío, altitud (aire menos denso enfría menos), polvo, gases corrosivos.

### 2. Enfriamiento

| Método | Cuándo | Qué diseñar |
| ------ | ------ | ----------- |
| Aire | Potencia moderada | Disipadores, ductos, pared de ventiladores, presión estática |
| Placa fría (líquido directo) | CPU y GPU de alta potencia | Caudal, caída de presión, conectores rápidos, detección de fugas, química del fluido, CDU |
| Inmersión | Casos especiales | Compatibilidad de materiales y de señal |

### 3. Método térmico

1. Mapa de potencia por componente en peor caso.
2. Límites de cada uno (Tj, Tcase) desde la hoja de datos.
3. Cálculo de primer orden (caudal y resistencias térmicas).
4. CFD para el chasis.
5. Prototipo con termopares, sensores internos y cámara térmica.
6. Control de ventiladores en el BMC: curvas, falla de un ventilador, sensor perdido (siempre hacia más enfriamiento).

Componentes que se olvidan: VRM, DIMM, NVMe, módulos ópticos, BMC, capacitores.

### 4. Mecánica

- Chasis, rieles, risers, carriers, retención de disipadores (la fuerza sobre el socket está especificada), cables y radios de curvatura.
- Keepouts, alturas, tolerancias acumuladas, guías para conectores ciegos.
- Rigidez de placa: la flexión rompe soldaduras BGA y capacitores cerámicos.
- Servicio: reemplazo en caliente, etiquetado, flujo de aire coherente con el pasillo.
- Seguridad: bordes, partes en movimiento, peso e izado, continuidad de tierra.
- Intercambio: STEP, IDF/IDX entre mecánica y layout.
- Vibración, golpe y transporte, incluido el embalaje.
- Ruido acústico (ISO 7779).

## PCB, fabricación y ensamblaje

Confianza: `Supuesta`. Los mínimos reales son los que publica y confirma el fabricante elegido.

### 1. Apilado

- Una placa madre de servidor suele estar entre 12 y 30 capas o más.
- Principios: cada capa rápida junto a un plano de referencia continuo; apilado simétrico; capas de potencia con cobre pesado; planos de potencia y tierra cercanos.
- Materiales por pérdida: FR-4 de alto Tg → pérdida media → baja → ultra baja (por ejemplo, familias Megtron o Tachyon). Pedir Dk y Df a la frecuencia de trabajo.
- Cobre: espesor y rugosidad (HVLP). Tejido de vidrio.

### 2. Estructuras

Vías pasantes, backdrill, ciegas, enterradas, microvías (HDI), vía en pad rellena, vías térmicas, press-fit. Límites: relación de aspecto, anillo anular, registro entre capas, perforación a cobre.

### 3. Reglas de layout de un servidor

- Orden: mecánica y conectores → socket y memoria → alta velocidad → potencia → relojes → resto.
- Escape de BGA/LGA define capas.
- Clases de red con impedancia, separación, longitud y capa permitida.
- Cobre para corriente (IPC-2152) y aislamiento (IPC-2221, IEC 60664-1 / 62368-1).
- Puntos de prueba, conectores de depuración, cupones de impedancia y pérdida.
- Riesgo CAF a pasos finos y tensiones sostenidas.

### 4. Fabricación

Imagen y grabado de capas internas → inspección AOI → laminado → perforado → metalizado → capas externas → máscara → acabado (ENIG, OSP, plata o estaño de inmersión) → backdrill y perfilado → prueba eléctrica.

Calidad: IPC-6012 (rígidas; clase 2 o 3), IPC-A-600.

### 5. Ensamblaje

SMT: pasta → SPI → colocación → reflow (perfil térmico para placas de gran masa) → AOI → rayos X → THT o press-fit → ICT o flying probe → programación → prueba funcional.

- IPC-A-610 (aceptabilidad), J-STD-001 (soldadura), J-STD-020/033 (sensibilidad a humedad), IPC-7351 (huellas), IPC-7095 (BGA).
- Defectos a conocer: head-in-pillow, vacíos, puentes, tombstoning, alabeo, grietas de capacitores.

### 6. DFx

DFM (fabricar), DFA (ensamblar), DFT (probar: boundary scan IEEE 1149.1 y 1149.6, accesos ICT), DFR (fiabilidad), DFS (servicio).

### 7. Paquete de fabricación

ODB++ o IPC-2581 (o Gerber X2 + Excellon + IPC-D-356), plano de fabricación con apilado e impedancias, BOM con fabricante y alternativos aprobados, posiciones, plano de ensamblaje, firmware con versiones y hashes, especificación de pruebas.

## Firmware y seguridad

Confianza: `Supuesta`; estado de openSIL y Caliptra según búsqueda web.

Una placa sin firmware no es un producto. Cambiar la placa casi siempre cambia el firmware.

### 1. Componentes

| Firmware | Función | Opciones |
| -------- | ------- | -------- |
| Arranque de CPU | Inicializar silicio y memoria, entregar al sistema operativo | UEFI (EDK II), coreboot; BIOS de proveedores (IBV); binarios del fabricante del silicio |
| BMC | Gestión remota, sensores, ventiladores, KVM, actualización | OpenBMC (Redfish con bmcweb); soluciones comerciales |
| CPLD/FPGA | Secuencia, reset, lógica de seguridad | HDL propio |
| Periféricos | VRM, retimers, NIC, discos, PSU | Imágenes del proveedor |

AMD avanza openSIL como inicialización abierta; verificar qué plataformas y qué placas están soportadas antes de contar con ello.

### 2. Qué hay que saber

C, C++, Python; Linux embebido, Yocto, U-Boot, device tree; ACPI y SMBIOS; IPMI (heredado) y Redfish (DMTF); MCTP y PLDM; sensores y registros de eventos; Verilog o VHDL.

### 3. Datos que dependen de la placa

Mapa de GPIO, árbol I2C/I3C y direcciones, sensores y umbrales, curvas de ventilador, FRU, secuencia, bifurcación PCIe, configuración de memoria, device tree. **El sistema debe generar o revisar estos artefactos cada vez que modifica la placa.**

### 4. Seguridad

- Raíz de confianza en hardware (por ejemplo, Caliptra en silicio compatible, o un RoT externo), TPM 2.0.
- Arranque seguro y medido; firmware firmado; anti-rollback; recuperación.
- NIST SP 800-193 (resiliencia de firmware), SP 800-147B (BIOS de servidor); FIPS 140-3 si el cliente lo pide.
- SPDM para autenticar componentes.
- Producción: inyección de claves, cierre de JTAG y consolas, sin credenciales por defecto.
- Mantenimiento: SBOM, gestión de vulnerabilidades, actualizaciones durante la vida del producto.
- La Ley de Ciberresiliencia de la UE (Reglamento 2024/2847) agrega obligaciones a productos con elementos digitales.

### 5. Riesgo para la automatización

Escribir mal una flash, un CPLD o un regulador por PMBus puede dejar la unidad inutilizable o quemarla. El agente solo actúa sobre hardware con límites de potencia, recuperación probada y aprobación humana.

## Pruebas y validación

Confianza: `Supuesta`. Niveles L0 a L10 en [`NIVELES-TESTEO.md`](NIVELES-TESTEO.md); pruebas concretas en [`CATALOGO-PRUEBAS.md`](CATALOGO-PRUEBAS.md).

### 1. Antes de fabricar

ERC, DRC, paridad, revisión por bloque, análisis de peor caso, SPICE de circuitos críticos, SI, PI, térmica, mecánica, DFM, DFT, FMEA.

### 2. Bring-up (orden)

1. Inspección visual y rayos X.
2. Resistencia de cada riel a tierra, sin energía.
3. Energía con límite de corriente; standby primero.
4. Programar CPLD; verificar secuencia y power-good.
5. Medir rieles y relojes.
6. Arrancar BMC; consola, red, sensores.
7. Liberar reset de CPU; códigos POST; depurador.
8. Entrenamiento de memoria con un DIMM, luego poblaciones completas.
9. Enlaces PCIe, almacenamiento, red.
10. Sistema operativo y estrés.

Cada paso tiene criterio de paso, medición registrada por número de serie y condición de detención.

### 3. Validación de diseño

| Área | Pruebas |
| ---- | ------- |
| Potencia | Márgenes, transitorios, secuencia, protecciones, eficiencia |
| Señal | Conformidad TX/RX, márgenes de receptor, BER, shmoo de DDR |
| Sistema | Estrés de CPU, memoria y E/S; ciclos de encendido; hot-plug; interoperabilidad |
| Térmica | Peor carga a temperatura máxima, falla de ventilador, altitud |
| Firmware | Actualización interrumpida, recuperación, sensores, Redfish |
| Esquinas | Combinaciones de tensión, temperatura y muestras |
| Fiabilidad | HALT, vida acelerada, vibración, golpe, humedad, JESD22 e IEC 60068-2 según plan |

### 4. Producción

SPI, AOI, rayos X, ICT o flying probe, boundary scan, programación, prueba funcional, burn-in o estrés (HASS/ESS), hipot y continuidad de tierra donde aplique, registro en MES.

### 5. Instrumentos

Multímetro, fuentes y cargas electrónicas, osciloscopio (el ancho de banda depende de la interfaz; PCIe 5 o superior exige equipos de decenas de GHz), analizador lógico y de protocolo, BERT, VNA, TDR, analizador de potencia, analizador de redes de control (Bode), cámara térmica, cámara climática, receptor EMI y sondas de campo cercano, JTAG.

### 6. Depuración

Reproducir → aislar (energía, reloj, reset, configuración, señal, firmware) → medir → hipótesis → un cambio a la vez → causa raíz → ECO → prueba de regresión.

### 7. Estados

El sistema usa `no_findings`, `violations`, `tool_error` y `not_executed`. Una prueba física pendiente nunca se simula ni se marca como aprobada.

## Normas y certificación

Confianza: `Supuesta`. Confirmar edición vigente y aplicabilidad con un laboratorio acreditado. El sistema nunca declara cumplimiento.

### 1. Por área

| Área | Referencias |
| ---- | ----------- |
| Seguridad de producto | IEC/UL 62368-1; IEC 60950-1 está reemplazada |
| Aislamiento | IEC 60664-1 |
| EMC emisiones | CISPR 32 / EN 55032 (servidores suelen ser clase A); FCC 47 CFR Parte 15B |
| EMC inmunidad | CISPR 35 / EN 55035; serie IEC 61000-4 |
| Red eléctrica | IEC 61000-3-2, -3-3, -3-11, -3-12 según corriente |
| Energía | Reglamento (UE) 2019/424 (servidores y almacenamiento; en revisión); ENERGY STAR; 80 PLUS (programa, no ley) |
| Sustancias y residuos | RoHS 2011/65/UE, REACH 1907/2006, RAEE 2012/19/UE |
| Telco | NEBS GR-63-CORE y GR-1089-CORE; ETSI EN 300 019 |
| Inflamabilidad | UL 94, UL 796 (PCB) |
| PCB y ensamblaje | Ver [PCB, fabricación y ensamblaje](#pcb-fabricación-y-ensamblaje) |
| Ciberseguridad | NIST SP 800-193; Reglamento (UE) 2024/2847 |
| Calidad | ISO 9001; TL 9000 (telco); ISO 14001; ISO/IEC 27001 para manejo de información |
| Laboratorio | ISO/IEC 17025 |

### 2. Por mercado

| Mercado | Lo habitual |
| ------- | ----------- |
| Chile | SEC (seguridad eléctrica, DS 298/2005; verificar si el producto está en un protocolo obligatorio). SUBTEL solo si hay radio |
| Estados Unidos | Listado de seguridad NRTL y FCC |
| Unión Europea | Marcado CE: baja tensión, EMC, RoHS, ecodiseño; ciberresiliencia |
| Otros | CB Scheme (IECEE) facilita reconocer ensayos de seguridad; cada país agrega requisitos |

### 3. Además

- **Control de exportaciones:** servidores y aceleradores de cómputo avanzado pueden estar sujetos a las reglas de EE. UU. (EAR). Revisar antes de vender o comprar.
- **Marcas y logotipos** (PCIe, USB, 80 PLUS, OCP): exigen programa o licencia propia.
- **Cambios:** modificar placa, PSU, chasis o radios puede invalidar un certificado. Ver la [matriz de cambios](#plantilla-matriz-de-cambios).

## Suministro y manufactura

Confianza: `Supuesta`. Fuentes de datos de disponibilidad en [`BASE-CONOCIMIENTO.md`](BASE-CONOCIMIENTO.md#5-disponibilidad-global-de-chips).

### 1. Componentes

- Por cada uno: número de parte exacto, hoja de datos con revisión, errata, ciclo de vida, plazo, cantidad mínima, alternativos aprobados.
- Errata: leerla siempre; puede cambiar el diseño.
- Críticos: CPU, chipset, BMC, retimers, switches PCIe, controladores de VRM, CPLD, conectores, laminado.
- Riesgos: fuente única, asignación, fin de vida, falsificación (comprar en canal autorizado).
- PCN y PDN: cada aviso de cambio se evalúa contra la matriz de cambios.

### 2. Actores

Fabricante de silicio, distribuidor (con ingeniero de aplicaciones), fabricante de PCB, ensamblador (EMS), ODM, fabricante de chasis y térmica, proveedor de firmware, laboratorio.

### 3. Costos

- No recurrentes: ingeniería, licencias EDA, apilado y herramientas, fixtures, moldes, prototipos, laboratorio, certificación.
- Recurrentes: BOM, PCB, ensamblaje, prueba, merma, logística, garantía.
- El sistema solo reporta costos con cotización y fecha.

### 4. Fases de construcción

| Fase | Objetivo |
| ---- | -------- |
| Prototipo | Probar la idea |
| EVT | La ingeniería funciona |
| DVT | El diseño cumple los requisitos |
| PVT | La línea produce con rendimiento |
| MP | Volumen estable |

### 5. Calidad

BOM y diseño bajo control de versiones (PLM), trazabilidad por serie y lote, inspección de entrada, MES, rendimiento al primer paso, RMA y análisis de falla, ECR/ECO, inspección de primer artículo.

### 6. Entrega al cliente

Manual de instalación y servicio, especificación, configuraciones validadas, firmware y notas de versión, declaraciones y certificados, embalaje probado, política de repuestos y garantía.

## Herramientas

Confianza: `Supuesta`. Verificar licencia, precio y capacidad antes de adoptar.

| Función | Abiertas | Comerciales | Automatizable |
| ------- | -------- | ----------- | ------------- |
| Esquema y PCB | KiCad | Cadence Allegro/OrCAD, Siemens Xpedition, Altium | KiCad: CLI y API |
| Circuitos | ngspice | PSpice, LTspice (gratis, propietario), SIMPLIS | Sí |
| Campo electromagnético | openEMS | Ansys HFSS y SIwave, Cadence Clarity y Sigrity, Keysight ADS, CST | Sí, con modelos correctos |
| Canal y parámetros S | scikit-rf | ADS, HyperLynx, Sigrity | Sí |
| CFD térmico | OpenFOAM, Elmer | Icepak, Flotherm, 6SigmaET | Parcial |
| Mecánica | FreeCAD | SolidWorks, NX, Creo | Parcial |
| HDL | Verilator, Yosys, GHDL, cocotb | Vivado, Quartus, simuladores comerciales | Sí |
| Firmware | EDK II, coreboot, OpenBMC, QEMU | Soluciones de IBV | Sí |
| Fabricación | KiBot | Valor (DFM), CAM350 | Sí |
| Instrumentos | pyVISA, sigrok, OpenOCD, OpenHTF | LabVIEW, TestStand | Sí, con límites de seguridad |

### Advertencia sobre KiCad

KiCad sirve para placas satélite, módulos BMC y portadoras de complejidad media. Los diseños de referencia y el ecosistema de placas madre de servidor se mueven en herramientas comerciales (con frecuencia Cadence Allegro), y el análisis a 16 GHz o más requiere solucionadores validados. Decidir esto antes de comprometer una placa madre.

### Formatos que el sistema debe leer

`.kicad_*`, ODB++, IPC-2581, Gerber, Excellon, IPC-D-356, STEP, IDF/IDX, Touchstone (`.sNp`), IBIS e IBIS-AMI, SPICE, BSDL, netlist, BOM (CSV), device tree.

## Diseño asistido: modificar placas según el objetivo del cliente

Estado: propuesta de diseño del sistema. Complementa [`ROADMAP.md`](ROADMAP.md).

### 1. Principio

El sistema parte de una **placa de referencia validada** y la modifica. Generar una placa madre desde cero no es un objetivo realista hoy.

### 2. Bucle

1. **Capturar** requisitos con la [plantilla](#plantilla-requisitos-del-cliente). Lo que falte se pregunta.
2. **Comprobar viabilidad:** presupuestos de [02](#5-presupuestos-que-la-arquitectura-debe-cerrar). Si no cierran, se dice y se proponen concesiones.
3. **Elegir base** y listar diferencias contra los requisitos.
4. **Clasificar cada cambio** y leer en la [matriz](#plantilla-matriz-de-cambios) qué hay que repetir.
5. **Proponer** con hallazgo o requisito de origen y fuente.
6. **Aplicar en una copia.** El original no cambia.
7. **Verificar** con motores reales.
8. **Comparar** hallazgos, métricas y márgenes.
9. **Aprobar** una persona.
10. **Medir** en hardware y devolver el resultado a la base.

### 3. Autonomía por tipo de cambio

| Nivel | Cambios | El sistema |
| ----- | ------- | ---------- |
| A · Aplica en copia y verifica | Valores y alternativos de pasivos equivalentes, textos, puntos de prueba, correcciones DRC locales en redes lentas | Entrega la copia verificada |
| B · Propone, una persona aplica o revisa en detalle | Conectores, buses lentos, reguladores secundarios, reubicaciones | Entrega propuesta y análisis |
| C · Solo asiste | Memoria, PCIe, VRM principal, apilado, reloj, secuencia, seguridad eléctrica, raíz de confianza | Prepara datos, lista riesgos y pruebas |

Un tipo de cambio sube de nivel solo con evaluaciones que lo demuestren ([`IA-TESTS.md`](IA-TESTS.md)).

### 4. Modelo de datos mínimo

| Objeto | Campos |
| ------ | ------ |
| Requisito | id, valor, unidad, prioridad, método de verificación, origen |
| Diseño | revisión, hash, base, `rulesHash`, apilado |
| Componente | MPN, fuente, rieles, potencia, límites, ciclo de vida |
| Regla | valor, unidad, fuente, aprobador |
| Cambio | tipo, requisito de origen, diferencia, nivel de autonomía |
| Verificación | prueba, motor y versión, entradas, estado, evidencia |
| Decisión | quién, cuándo, qué aceptó y con qué riesgo |

### 5. Conocimiento que se acumula

Cada falla de laboratorio o de campo genera: entrada en esta base, regla o prueba nueva si es repetible, y caso de evaluación. Ese historial propio es lo que ningún documento público entrega.

### 6. Límites de confidencialidad

Datos de un cliente o bajo NDA van separados por proyecto, nunca al repo compartido, y no se envían a un proveedor de modelos si el contrato no lo permite.

## Brechas y plan

Creado el 2026-12-06. Los costos no están incluidos porque no se cotizaron.

### 1. Lo que esta base todavía no tiene

| Brecha | Por qué importa | Cómo se consigue |
| ------ | --------------- | ---------------- |
| Verificación contra fuentes primarias | Todo está como `Supuesta` | Revisión por especialista, archivo por archivo |
| Guías de plataforma de CPU | Sin ellas no hay placa madre | NDA con el fabricante, normalmente con empresa constituida y proyecto concreto |
| Especificaciones PCI-SIG, JEDEC, CXL | Límites reales de interfaces | Membresía, registro o compra; revisar si permiten uso con IA |
| Normas IPC, IEC, CISPR | Reglas citables | Compra |
| Modelos IBIS-AMI, parámetros S, térmicos | Simulación creíble | Proveedores, a veces con NDA |
| Herramientas SI/PI/CFD | Análisis a alta velocidad | Licencias o servicio externo |
| Laboratorio | Medir y certificar | Arriendo o contrato |
| Personas expertas en SI, potencia, firmware | Aprobar y enseñar al sistema | Contratar o asesoría |
| Datos propios de fallas | Ventaja real | Se generan construyendo |

### 2. Escalera de productos

| Paso | Producto | Conocimiento que se valida | Salida demostrable |
| ---- | -------- | -------------------------- | ------------------ |
| 1 | Placa de distribución de potencia o de sensores y ventiladores | Potencia, DRC, bring-up | Placa fabricada y medida |
| 2 | Módulo o placa BMC con OpenBMC | Firmware, gestión, seguridad | Redfish funcionando |
| 3 | Riser o backplane PCIe/NVMe (Gen3 o Gen4 primero) | SI, conectores, conformidad | Enlaces a velocidad nominal con margen medido |
| 4 | Portadora COM-HPC Server | Integración de sistema | Servidor que arranca y pasa estrés |
| 5 | Sistema completo certificado en un mercado | Térmica, mecánica, EMC, producción | Producto vendible |
| 6 | Placa madre propia | Todo, con NDA y socio | Plataforma propia |

### 3. Próximas acciones

1. Elegir el primer producto y el primer perfil de cliente.
2. Verificar las entradas que ese producto necesita (no toda la base).
3. Confirmar licencias antes de cargar cualquier especificación al sistema.
4. Elegir un fabricante de PCB y copiar sus capacidades a un perfil L4.
5. Conseguir un revisor con experiencia en hardware de servidor.
6. Convertir cinco preguntas de esta base en evaluaciones: que el agente cite, calcule y diga «no sé».

## Fuentes de la base de servidores

### Búsquedas web del 2026-12-06

Se leyeron resúmenes de resultados, no los documentos completos. No bastan para marcar nada como `Verificada`.

- OCP DC-MHS: [opencompute.org/projects/server/mhs](https://www.opencompute.org/projects/server/mhs/dc-mhs-specs-and-designs/)
- OCP DC-SCM: [página del proyecto](https://www.opencompute.org/projects/server/data-center-secure-control-module/), [rev. 2.2](https://www.opencompute.org/documents/ocp-dc-scm-rev2-2-ver1-0-pdf)
- PCIe 7.0: [HPCwire](https://www.hpcwire.com/off-the-wire/pci-sig-releases-pcie-7-0-specification-to-support-bandwidth-demands-of-ai-at-128-0-gt-s/)
- CXL 4.0: [computeexpresslink.org](https://computeexpresslink.org/), [white paper](https://computeexpresslink.org/wp-content/uploads/2025/11/CXL_4.0-White-Paper_FINAL.pdf)
- Acceso a guías Intel: [foro de Intel](https://community.intel.com/t5/Intel-Xeon-Processor-and-Server/Require-access-to-Xeon-Processors-6700-series-platform-all/td-p/1703357), [acceso restringido](https://www.intel.com/content/www/us/en/design/account/design-center-restricted-access-required.html)
- COM-HPC: [guía de portadora](https://www.picmg.org/openstandards/com-hpc/picmg_comhpc_cdg_r2_2), [guías de PICMG](https://www.picmg.org/resources/design-guides/)
- ASHRAE: [errata](https://www.ashrae.org/File%20Library/Technical%20Resources/Publication%20Errata%20and%20Updates/90577_errata.pdf), [resumen TechTarget](https://www.techtarget.com/searchdatacenter/tip/Data-center-temperature-and-humidity-guidelines)
- Ecodiseño UE: [EUR-Lex 2019/424](https://eur-lex.europa.eu/eli/reg/2019/424), [Comisión Europea](https://energy-efficient-products.ec.europa.eu/product-list/servers-and-data-storage-products_en)
- openSIL: [Phoronix](https://phoronix.com/news/AMD-openSIL-Venice-Goal); Caliptra: [CHIPS Alliance](https://www.chipsalliance.org/news/ocp-global-2026/)
- Chile: [TÜV SÜD](https://www.tuvsud.com/en-us/services/product-certification/global-market-access/chile), [ChileAtiende](https://chileatiende.gob.cl/fichas/3835/1/pdf)

### Libros (consultar y citar con edición y página)

- Horowitz y Hill, *The Art of Electronics*.
- Johnson y Graham, *High-Speed Digital Design*.
- Bogatin, *Signal and Power Integrity – Simplified*.
- Hall y Heck, *Advanced Signal Integrity for High-Speed Digital Designs*.
- Ott, *Electromagnetic Compatibility Engineering*.
- Erickson y Maksimović, *Fundamentals of Power Electronics*.
- Incropera y DeWitt, *Fundamentals of Heat and Mass Transfer*.
- Hennessy y Patterson, *Computer Architecture: A Quantitative Approach*.
- Jackson, Ng y Wang, *PCI Express Technology* (MindShare).
- Jacob, Ng y Wang, *Memory Systems: Cache, DRAM, Disk*.
- O'Connor y Kleyner, *Practical Reliability Engineering*.
- Coombs, *Printed Circuits Handbook*.

### Organismos

PCI-SIG, JEDEC, CXL Consortium, OCP, PICMG, DMTF, SNIA, IEEE, UEFI Forum, TCG, CHIPS Alliance, IPC, IEC/CISPR, UL, ASHRAE.

## Plantilla: entrada de conocimiento

- **Afirmación:** una sola, comprobable.
- **Fuente:** documento, edición o revisión, cláusula o página, fecha de consulta.
- **Confianza:** Verificada | Calculada | Supuesta.
- **Aplica a:** perfil, interfaz o componente; condiciones de validez.
- **Licencia de la fuente:** si permite resumirla y procesarla con IA.
- **Revisó:** persona y fecha (obligatorio para Verificada).
- **Cómo se comprueba:** prueba o cálculo asociado.

## Plantilla: requisitos del cliente

```yaml
# Todo campo en null se pregunta al cliente. El sistema no lo rellena por su cuenta.
proyecto: { id: null, cliente: null, base_de_referencia: null }

carga_de_trabajo:
  tipo: null # virtualizacion | base_de_datos | ia_entrenamiento | ia_inferencia | almacenamiento | red | edge
  metrica_de_exito: null

computo:
  arquitectura: null # x86 | arm | riscv | indiferente
  sockets: null
  nucleos_minimos: null
  aceleradores: { cantidad: null, potencia_w_cada_uno: null, enlace: null }

memoria: { capacidad_gb: null, ancho_de_banda_gb_s: null, ecc: null, ampliable: null }

expansion:
  pcie: [] # { gen, lineas, formato, cantidad }
  red: [] # { velocidad_gbe, puertos, formato }
  almacenamiento: [] # { tipo, formato, cantidad, hot_plug }

potencia:
  entrada: null # ac_100_240 | dc_48 | barra_orv3
  limite_w: null
  redundancia: null # ninguna | n_mas_1 | n_mas_n
  eficiencia_minima: null

entorno:
  temperatura_entrada_max_c: null
  clase_ashrae: null
  altitud_max_m: null
  humedad: null
  ruido_max: null
  vibracion_o_telco: null
  refrigeracion: null # aire | liquido | inmersion

mecanica: { altura_u: null, fondo_max_mm: null, rack: null, peso_max_kg: null }

gestion_y_seguridad: { bmc: null, redfish: null, raiz_de_confianza: null, tpm: null, requisitos_extra: [] }

mercados: [] # cl | us | eu | otro

negocio:
  volumen_anual: null
  costo_objetivo_unidad: null
  presupuesto_nre: null
  fecha_primeras_unidades: null
  vida_util_anos: null
  componentes_prohibidos_u_obligatorios: []

confidencialidad: { nda: null, puede_usar_modelos_externos: null }

requisitos: [] # { id, texto, valor, unidad, prioridad, verificacion }
```

## Plantilla: matriz de cambios

```yaml
# Mínimo a repetir tras un cambio. Todo cambio repite además: erc, drc, paridad y revisión de BOM.
# autonomia: A, B o C según 13-diseno-asistido.md. Estado: Supuesta, pendiente de revisión experta.
cambios:
  - tipo: pasivo_equivalente
    autonomia: A
    repetir: [derating, peor_caso, suministro]
  - tipo: pasivo_en_lazo_de_regulador_o_desacoplo
    autonomia: B
    repetir: [estabilidad_de_lazo, pdn, transitorios, ondulacion]
  - tipo: regulador_secundario
    autonomia: B
    repetir: [presupuesto_potencia, secuencia, protecciones, pdn, termica, emc_precompliance]
  - tipo: vrm_principal
    autonomia: C
    repetir: [presupuesto_potencia, pdn, estabilidad_de_lazo, transitorios, secuencia, termica, firmware_vrm, estres_sistema, emc]
  - tipo: conector_o_slot
    autonomia: B
    repetir: [huellas, mecanica, corriente_por_pin, si_si_es_rapido, emc_precompliance, seguridad]
  - tipo: bus_lento_o_sensor
    autonomia: B
    repetir: [mapa_de_direcciones, niveles, firmware_bmc, prueba_funcional]
  - tipo: ruta_pcie_o_red
    autonomia: C
    repetir: [presupuesto_de_perdidas, simulacion_de_canal, bifurcacion_en_firmware, conformidad, margenes_de_receptor, emc]
  - tipo: ruta_o_poblacion_de_memoria
    autonomia: C
    repetir: [reglas_de_plataforma, si_y_temporizacion, entrenamiento, shmoo, estres_en_esquinas]
  - tipo: apilado_o_material
    autonomia: C
    repetir: [impedancia, perdidas, si_completo, pdn, dfm, fiabilidad_de_vias, cupones, emc]
  - tipo: reloj
    autonomia: C
    repetir: [presupuesto_de_jitter, conformidad, emc]
  - tipo: logica_cpld_o_secuencia
    autonomia: C
    repetir: [simulacion_hdl, secuencia_medida, protecciones, recuperacion]
  - tipo: chasis_ventilacion_o_disipador
    autonomia: B
    repetir: [mecanica, cfd, termica_medida, curvas_de_ventilador, acustica, vibracion, emc, seguridad]
  - tipo: fuente_de_poder
    autonomia: C
    repetir: [presupuesto_potencia, redundancia, pmbus, termica, inrush, emc, seguridad, energia]
  - tipo: aislamiento_o_tension_peligrosa
    autonomia: C
    repetir: [distancias_de_fuga_y_separacion, hipot, continuidad_de_tierra, seguridad]
  - tipo: version_de_firmware
    autonomia: B
    repetir: [actualizacion_y_recuperacion, seguridad_de_firmware, regresion_de_sistema, sbom]
  - tipo: sustitucion_de_circuito_integrado
    autonomia: C
    repetir: [hoja_de_datos_y_errata, compatibilidad_de_huella_y_niveles, firmware, analisis_del_bloque, validacion_del_bloque, impacto_en_certificados]
  - tipo: no_clasificado
    autonomia: C
    repetir: [revision_humana_completa]
```
