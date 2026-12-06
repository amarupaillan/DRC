# Reglas de ubicación

Creado el 2026-12-06. Cada regla dice de dónde sale. «Medido» significa medido en la CM4 IO con `plataforma/src/diseno/evaluar.ts`: es lo que hace un diseño que funciona, no un límite de norma.

Fuentes: **TI-HS** = TI SCAA082A, *High-Speed Layout Guidelines* (2017). **ST-OSC** = ST AN2867 rev. 25, *Oscillator design guide*. **TI-MOT** = TI SLVA959B, *Best Practices for Board Layout of Motor Drivers* (2021).

## Orden de ubicación

1. **Mecánica fija**: contorno, agujeros, cabezal de 40 pines y conectores de borde. Lo dicta la carcasa o la norma (HAT, CM4 IO), no el ruteo.
2. **Módulo o procesador** en el centro de las interfaces que salen de él.
3. **Interfaces rápidas** (HDMI, Ethernet, USB, PCIe, MIPI) entre el módulo y su conector, con el camino más corto y sin cruzarse. En la CM4 IO, todos los conectores rápidos están en el borde sur, frente a los conectores del módulo.
4. **Fuentes de alimentación** juntas y lejos de pares rápidos y cristales. En la CM4 IO están en la esquina noreste, junto a la entrada de 12 V.
5. **Desacople, cristales y protecciones** pegados a su integrado o conector (abajo).
6. **Indicadores, puentes y puntos de prueba** donde quede lugar, accesibles.

TI-HS §2.3: ubicar por función sin partir planos; las divisiones de plano actúan como antenas de ranura.

## Desacople

| Regla | Fuente |
| ----- | ------ |
| El condensador de menor valor, lo más cerca posible del pin de alimentación | TI-HS §2.4 |
| Pad del condensador directo a una vía al plano de tierra; dos o tres vías para baja impedancia | TI-HS §2.4 |
| La corriente debe pasar por el condensador antes de llegar al pin | TI-HS §2.4 |
| No conectar desacople entre un plano de alimentación y una tierra no relacionada | TI-HS §2.3 |
| Condensadores de entrada de la fuente conmutada en multivía, junto al pin VIN | TI-MOT §5 |
| **Medido:** en los integrados con desacople propio, el condensador más cercano está a 1,4–4,0 mm del pin de alimentación (mediana 2,1 mm, 24 pines) | CM4 IO |

## Cristales

| Regla | Fuente |
| ----- | ------ |
| Cristal lo más cerca posible del integrado, con pistas cortas | ST-OSC §7.1 |
| Anillo de guarda a tierra alrededor del cristal y sus condensadores | ST-OSC §7.1 |
| Plano de tierra propio bajo el oscilador, unido a la tierra del integrado más cercana | ST-OSC §7.1 |
| Ninguna señal rápida cerca del cristal ni de sus pistas | ST-OSC §7.1 |
| **Medido:** cristal de 24 MHz del hub a 7,4 mm (pad a pad); cristal de 32,768 kHz del RTC a 3,4 mm | CM4 IO |

## Protección ESD

| Regla | Fuente |
| ----- | ------ |
| ESD lo más cerca posible del conector, con ruteo pasante | TI-HS §3.13–3.14 |
| **Medido:** en Ethernet, la TPD4EUSB30 queda a 3,0 mm del MagJack | CM4 IO |
| **Medido:** en micro-USB, la TPD4EUSB30 queda a 20 mm del conector, junto al conmutador USB | CM4 IO |
| **Medido:** sin ESD en los USB-A del hub ni en HDMI | CM4 IO |

## Pares rápidos

| Regla | Fuente |
| ----- | ------ |
| Sin ángulos rectos: dos curvas de 45° o un arco | TI-HS §2.5 |
| Evitar vías en pares; si hay, la misma cantidad en P y N | TI-HS §2.5, §3.9 |
| Vías de tierra junto a cada vía de señal, para que la corriente de retorno cambie de capa con la señal | TI-HS §2.5 |
| No abrir ranuras en el plano con vías muy juntas | TI-HS §2.5; TI-MOT §3 |
| Separación entre pistas de 2 a 3 veces su ancho; pistas de capas vecinas en ángulo recto | TI-HS §2.5 |
| **Medido:** los 38 pares de la CM4 IO tienen el mismo número de vías en P y N, curvas de 135° o más, y una vía de tierra a 5,08 mm o menos de cada vía de señal | CM4 IO |

## Potencia y temperatura

| Regla | Fuente |
| ----- | ------ |
| Vías térmicas bajo el pad expuesto: 0,5 mm de diámetro con taladro de 0,2 mm, conexión directa sin alivio térmico | TI-MOT §2.4–2.5 |
| Plano de tierra continuo: mejor que uno partido, también para disipar | TI-MOT §1, §2 |
| Corriente por vía (1 oz, 10 °C de aumento, IPC-2152): 0,2 mm → 0,55 A; 0,25 mm → 0,81 A; 0,4 mm → 1,1 A. Varias vías en paralelo para corrientes altas | TI-MOT tabla 3-1 |
| El lazo de alta corriente (condensador de entrada, conmutador, bobina) lo más corto posible | TI-MOT §6 |

## Cómo lo aplica el compositor

- Los bloques extraídos ya cumplen estas reglas por dentro: se copian sin tocar su ubicación interna.
- `componer.ts` solo decide dónde va cada bloque: conectores al borde, interiores cerca de su lugar original y sin chocar entre patios.
- Lo que no se puede garantizar al componer (vías de costura entre bloques movidos, plano bajo las uniones nuevas) lo revisan los verificadores después del ruteo.
