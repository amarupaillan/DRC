# Lámpara USB-C · revisión 01

Placa de 56 × 30 mm, 2 capas, 6 LED blancos 2835 alimentados por USB-C. Generada con `generar.py` (API de KiCad 10). Subida al panel de `main` (http://127.0.0.1:3000/pcbqa) como corrida `run-20261206114727-d005fe`, proyecto `lampara-usb`, revisión `r01`.

## Envolvente e interfaces

| Elemento | Posición | Nota |
| --- | --- | --- |
| Contorno | 56 × 30 mm, 1,6 mm | Supuesto: no hay una carcasa definida |
| J1 USB-C | Canto inferior, x = 9 mm | La boca asoma ~0,6 mm por el canto |
| SW1 encendido | Canto inferior, x = 21 mm | La palanca sobresale por el canto |
| Agujeros M2 | (3,5; 3,5), (52,5; 3,5), (52,5; 26,5) | La esquina inferior izquierda queda libre por el USB |
| Puntos de prueba | TP1 +5V, TP2 GND, TP3 LED+ | — |

## Circuito

```
USB-C VBUS ─┬─ F1 PTC 0,5 A ─┬─ +5V ─┬─ Q1 (P-MOSFET, S) ── D = LED+ ─┬─ D2..D7 ── R3..R8 47 Ω ── GND
            │                │       ├─ R10 100 kΩ ── GATE            │   (cada LED con su resistencia)
            D1 TVS 5 V       C1 4,7 µF└─ SW1.3                        TP3
CC1 ── R1 5,1 kΩ ── GND      SW1.2 (común) ── R9 1 kΩ ── GATE ;  SW1.1 ── GND
CC2 ── R2 5,1 kΩ ── GND
```

SW1 lleva la compuerta a GND (encendido) o a +5V (apagado). El interruptor solo maneja microamperios: el PCM12 está especificado para 0,3 A a 6 VDC, y no conviene que la corriente de los LED pase por él (dato de la familia, falta verificarlo en la hoja de datos).

## Presupuesto (régimen permanente)

| Caso | VBUS | Vf LED | I por LED | I total | P por resistencia |
| --- | --- | --- | --- | --- | --- |
| Nominal | 5,0 V | 3,0 V | 42 mA | 255 mA | 0,08 W |
| Máximo | 5,5 V | 2,8 V | 57 mA | 345 mA | 0,15 W |
| Mínimo | 4,65 V* | 3,2 V | 31 mA | 185 mA | 0,05 W |

\* 4,75 V en el conector, menos la caída del PTC y de Q1. Un sumidero USB-C con Rd de 5,1 kΩ que no lee el nivel de CC debe consumir como máximo 500 mA. El peor caso calculado es 345 mA, con un 31 % de margen. Potencia nominal de entrada: unos 1,3 W. Las resistencias 1206 (0,25 W) trabajan al 60 % en el peor caso a 25 °C. Vf e I máxima del LED son **supuestos** hasta elegir la parte exacta.

## Materiales (MPN candidatos, sin verificar)

| Ref | Valor | Huella KiCad | Candidato | Estado |
| --- | --- | --- | --- | --- |
| J1 | USB-C 16P | USB_C_Receptacle_HRO_TYPE-C-31-M-12 | HRO TYPE-C-31-M-12 | Supuesta |
| F1 | PTC 0,5 A | Fuse_1206_3216Metric | Bourns MF-NSMF050-2 | Supuesta: confirmar huella y corriente de disparo |
| D1 | TVS 5 V | D_SOD-123F | SMF5.0A | Supuesta |
| Q1 | P-MOSFET | SOT-23 | AO3401A (G=1, S=2, D=3) | Supuesta: confirmar el pinout |
| SW1 | SPDT | SW_SPDT_PCM12 | C&K PCM12SMTR | Supuesta |
| D2–D7 | LED blanco | LED_PLCC_2835 | Sin elegir | **Abierto:** la polaridad del pad grande cambia entre fabricantes. El pad 1 (grande) es el cátodo en esta placa |
| R1, R2 | 5,1 kΩ 1 % | 0603 | Genérica | — |
| R3–R8 | 47 Ω 1 % | 1206 | Genérica | — |
| R9 / R10 | 1 kΩ / 100 kΩ | 0603 | Genérica | — |
| C1 | 4,7 µF 10 V X5R | 0805 | Genérica | — |

## Verificación

| Comprobación | Resultado |
| --- | --- |
| DRC de KiCad 10.0.8 (panel) | 0 errores, 0 conexiones pendientes, 7 avisos de serigrafía (contornos del USB y del interruptor que cruzan el canto, y el texto «ON / OFF» que roza un pad sin red) |
| ERC y paridad esquema–PCB | **No ejecutados:** no hay esquema. Las redes salen del generador |
| Simulación o banco | No ejecutados |

## Pendiente antes de fabricar

1. Elegir el LED exacto y comprobar la polaridad de la huella, Vf, I máxima y temperatura.
2. Comprobar las hojas de datos de F1, Q1, D1 y SW1 (MPN de la tabla) y su disponibilidad.
3. Dibujar el esquema en KiCad para correr ERC y paridad.
4. Primer encendido: carga con cables C‑C y A‑C, corriente total a 5,0 y 5,5 V, temperatura de las resistencias tras 30 min, el interruptor en ambas posiciones y polaridad de cada LED.
