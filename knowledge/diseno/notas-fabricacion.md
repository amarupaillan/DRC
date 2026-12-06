# Nota de fabricación

Creado el 2026-12-06. La nota va en la capa `Cmts.User` o `Dwgs.User` de la placa y se exporta con los Gerber.

## Plantilla

Basada en la nota de la CM4 IO (texto de la placa, rev. 5b). Reemplazar lo que está entre corchetes:

```
Board thickness  : [1.6] mm
Layers : [4]  Stackup : [fabricante y código, p. ej. JLC04161H-7628]
Finished copper weight inners : [1] oz
Finished copper weight outers : [1] oz

Board finish : [ENIG | OSP | HASL sin plomo]
Material type : FR4  TG >= [130]
Colour of solder resists : [Green]
Colour of silk screens : [White], [top only | both sides]
Board to : UL94-V0

Impedance control : [sí] ±10 %
50R single  [ancho] mm on [capa]
90R diff    [ancho] / [separación] mm on [capa]
100R diff   [ancho] / [separación] mm on [capa]
```

**CM4 IO, tal como está:** 1,56 mm; cobre de 1 oz por dentro y por fuera; OSP; FR4; máscara verde; serigrafía blanca solo arriba; UL94-V0; TG ≥ 130; 50 Ω simple 0,13 mm a 3 GHz; 90 Ω diferencial 0,147 / 0,253 mm a 2,5 GHz; 100 Ω diferencial 0,127 / 0,253 mm a 2 GHz.

## Capacidades de JLCPCB (4 capas, 1 oz)

Consultado el 2026-12-06 en jlcpcb.com (capacidades e impedancia).

| Dato | Valor |
| ---- | ----- |
| Pista y separación mínimas | 0,09 / 0,09 mm |
| Vía mínima | 0,15 mm de taladro, 0,25 mm de diámetro (preferido 0,2 mm de taladro) |
| Anillo | 0,15 mm mínimo, 0,2 mm recomendado |
| Separación entre taladros de vía | 0,2 mm |
| Tolerancia de impedancia | ±10 % |

La CM4 IO usa pista de 0,1 mm como mínimo y vía de 0,45 / 0,25 mm: entra holgada en esas capacidades.

## Archivos que se entregan

Desde el PC de ejecución con `kicad-cli pcb export`: Gerber de todas las capas, taladros (Excellon), posiciones (`pos`), lista de materiales con MPN, y STEP para revisar la mecánica. El DRC sin errores con la plantilla [`interfaces.kicad_dru`](../interfaces/plantillas/interfaces.kicad_dru) va antes de exportar.
