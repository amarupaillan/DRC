# Alimentación: cómo la resuelve la CM4 IO

Creado el 2026-12-06. Extraído de la placa (`referencias/cm4io/piezas.json` y las redes de cada pad). Sirve de modelo para cualquier placa base de Compute Module.

## Árbol

```
J19 jack 12 V ─┐
               ├─ Q1 (P-MOSFET, protección de polaridad) ─► +12v ─┬─ U16 AP64501 (buck) ─ L5 3,3 µH ─► +5v ─┬─ CM4 (módulo)
J20 4 pines ───┘   D4 Zener 12 V + C40 fijan la puerta          │                                     ├─ U12 RT9742 ─► HDMI_5v (500 mA)
                                                                │                                     ├─ U7 AP22653 ─► VBUS USB (2,1 A, nOCS1)
                                                                │                                     └─ J8 pines 2 y 4 (GPIO)
                                                                └─ U15 AP64501 (buck) ─ L3 3,3 µH ─► +3.3v PCIe
CM4 ─► +3.3v ─► U18 RT9742 (1 A, SD_PWR_ON) ─► SD_PWR
```

## Piezas y por qué

| Función | Pieza | Dato |
| ------- | ----- | ---- |
| Protección contra polaridad invertida | Q1 DMP3013SFV-7 (P-MOSFET, 30 V, 12 A, 8 mΩ) | Sin caída de diodo. El Zener D4 (MMBZ5242, 12 V) limita la tensión puerta-fuente |
| Bajada 12 V → 5 V | U16 AP64501SP-13 con L5 SRN6045TA-3R3Y (3,3 µH, 7,8 A) | Un buck por riel; el mismo integrado para 3,3 V del PCIe (U15) |
| Interruptor de HDMI 5 V | U12 RT9742SNGV (500 mA) | Limita la corriente que sale por el conector |
| Interruptor de USB | U7 AP22653W6 (2,1 A) con aviso de sobrecorriente `nOCS1` al hub | El hub corta el puerto si hay corto |
| Interruptor de la microSD | U18 RT9742GGJ5 (1 A) controlado por `SD_PWR_ON` del módulo | Permite reiniciar la tarjeta |

## Reglas que salen de aquí

- Entrada con protección de polaridad sin diodo en serie (MOSFET P más Zener de puerta).
- Un convertidor conmutado por riel con su bobina y condensadores en el mismo bloque: `pcb disenar` los mueve juntos (bloque `fuente`).
- Cada salida de potencia a un conector pasa por un interruptor con límite de corriente.
- El módulo recibe 5 V y genera sus propios 3,3 V y 1,8 V para los periféricos; la placa no los regula.
- Diseño térmico y lazos de conmutación: [ubicacion.md](ubicacion.md#potencia-y-temperatura).

## Pendiente

Corriente máxima por riel, rizado y eficiencia: no están en la placa. Salen de la hoja de datos de la CM4 (consumo del módulo) y del AP64501; se agregan con su fuente cuando se lean.
