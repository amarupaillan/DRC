---
id: procesadores-limites-y-encapsulado
titulo: Del procesador a la placa
resumen: Cómo leer los límites eléctricos de un microcontrolador, identificar qué se mide en cada plano y seguir el recorrido de una imagen en las gafas Frame.
temas: [procesadores, tensión, corriente, frecuencia, die, encapsulado, placa, gafas]
actualizado: 2026-12-06
---

# Del procesador a la placa

## Límites eléctricos del STM32H747

En el STM32H747xI/G, ST especifica de 1,62 a 3,6 V para la alimentación externa VDD. Superar el máximo absoluto de 4,0 V puede dañar el componente. La frecuencia admisible depende de la tensión del núcleo, VCORE. Con el regulador lineal interno en la escala VOS2, VCORE vale típicamente 1,10 V y el Cortex-M7 admite hasta 300 MHz. [ST, DS12930, tablas 10 y 13](https://www.st.com/resource/en/datasheet/stm32h747xi.pdf#page=104)

La corriente también depende de la carga. En el ensayo CoreMark de ST con el regulador lineal en VOS2, el M7 a 300 MHz y el M4 a 150 MHz, la corriente típica de alimentación pasa de 91 mA con los periféricos desactivados a 126 mA con ellos activados. Esos valores corresponden a 3,3 V en VDD y 25 °C de unión. Para dimensionar la fuente, consulta la columna de máximo a la temperatura de unión prevista. [ST, condiciones típicas, §6.1.2](https://www.st.com/resource/en/datasheet/stm32h747xi.pdf#page=102) · [Ensayo y tabla 22](https://www.st.com/resource/en/datasheet/stm32h747xi.pdf#page=114)

## Die, encapsulado y placa

El **die** es la pieza de silicio que contiene los circuitos. El **encapsulado** proporciona las conexiones para montar esa pieza. En un WLCSP, por ejemplo, una capa redistribuye los contactos sobre la cara activa del silicio y las bolas de soldadura lo conectan a la placa. El plano mecánico del encapsulado especifica el contorno, la altura y el paso entre terminales. [ST, TN1163, §§2.1–2.2](https://www.st.com/resource/en/technical_note/tn1163-description-of-wlcsp-for-microcontrollers-and-recommendations-for-its-use-stmicroelectronics.pdf#page=8)

La **placa** lleva las islas de soldadura, pistas y componentes externos. En el STM32H747 con WLCSP156, la tabla 123 acota el encapsulado y la 124 da las reglas para dibujar su huella en la PCB. Para comprobar cuánto espacio ocupa el montaje, usa el diseño de la placa e incluye los condensadores de desacoplo que ST sitúa junto a los pines de alimentación. [ST, tablas 123–124](https://www.st.com/resource/en/datasheet/stm32h747xi.pdf#page=230) · [Esquema de alimentación, figura 13](https://www.st.com/resource/en/datasheet/stm32h747xi.pdf#page=103)

## Arquitectura de las gafas Brilliant Labs Frame

En las gafas Frame, el microcontrolador Nordic nRF52840 ejecuta la lógica de usuario y gestiona Bluetooth. Se comunica por SPI con la FPGA Lattice CrossLink-NX LIFCL-17, que recibe las imágenes de la cámara y acelera los gráficos de la pantalla. El diagrama permite seguir ambos recorridos e identificar qué chip realiza cada tarea. [Brilliant Labs, diagrama y secciones Bluetooth MCU y FPGA](https://docs.brilliant.xyz/frame/hardware/#hardware-block-diagram)

El MAX77654 distribuye la alimentación. El manual publica la corriente de las gafas por estado. Para atribuir una potencia al procesador durante una captura haría falta medir tensión y corriente en su propia alimentación durante esa operación. [Brilliant Labs, alimentación](https://docs.brilliant.xyz/frame/hardware/#power) · [Características del equipo](https://docs.brilliant.xyz/frame/hardware/#typical-characteristics)

## Fuentes

| Emisor y documento | Revisión o fecha | Ubicación usada | Enlace |
| --- | --- | --- | --- |
| STMicroelectronics, hoja de datos STM32H747xI/G (DS12930) | Rev. 3, enero de 2026 | §6.1.2, figura 13 y tablas 10, 13, 22, 123 y 124 | [PDF](https://www.st.com/resource/en/datasheet/stm32h747xi.pdf) |
| STMicroelectronics, nota técnica TN1163 sobre WLCSP | Rev. 4, julio de 2016 | §§2.1–2.2, pp. 8–9 | [PDF](https://www.st.com/resource/en/technical_note/tn1163-description-of-wlcsp-for-microcontrollers-and-recommendations-for-its-use-stmicroelectronics.pdf) |
| Brilliant Labs, Frame Hardware Manual | Consulta del 6 de diciembre de 2026 | Hardware block diagram, Bluetooth MCU, FPGA, Power y Typical characteristics | [Manual](https://docs.brilliant.xyz/frame/hardware/) |
