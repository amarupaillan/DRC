# Diseño de placas con bloques probados

Creado el 2026-12-06. Detalla cómo el sistema arma una placa del nivel de la CM4 IO: no dibuja desde cero, compone bloques sacados de placas fabricadas por Raspberry Pi y deja al autorruteador solo las uniones entre bloques.

## Qué hay aquí

| Archivo | Qué contiene | Punto |
| ------- | ------------ | ----- |
| `referencias/cm4io/`, `referencias/cm5io/` | Piezas con MPN y fabricante, los 200 pines del módulo con su red, mecánica (contorno, agujeros, conectores de borde), clases de red y bloques con sus puertos | K1, K2, K3, K6 |
| [`plantillas/hat.json`](plantillas/hat.json) | Mecánica y reglas eléctricas de una HAT y una HAT+ | K6 |
| [`fichas/`](fichas/) | Fichas de ejemplo para `pcb disenar`: la CM4 IO completa (ida y vuelta), una placa base más chica y la portadora compacta de 117 × 90 mm (caso 4) | — |
| [`ubicacion.md`](ubicacion.md) | Reglas de ubicación con fuente y lo medido en la CM4 IO | K4 |
| [`alimentacion.md`](alimentacion.md) | Arquitectura de alimentación de la CM4 IO, pieza por pieza | K7 |
| [`notas-fabricacion.md`](notas-fabricacion.md) | Plantilla de nota de fabricación y capacidades de JLCPCB | K8 |
| [`casos.md`](casos.md) | Casos resueltos con sus números: ida y vuelta, placa nueva, calibración de verificadores | K9 |

El apilado (K5) está en [`../interfaces/apilado.md`](../interfaces/apilado.md) y las reglas por interfaz en [`../interfaces/`](../interfaces/).

**Licencia.** Raspberry Pi publica estos diseños con permiso para usarlos, copiarlos, modificarlos y distribuirlos con cualquier fin, sin garantía (sección «Design file licensing» de su sitio de documentación). Los modelos 3D de terceros quedan fuera de ese permiso. Este directorio guarda datos extraídos y la placa fuente se identifica por su hash; la geometría se vuelve a leer de `pcbqa/references/` al componer.

## Flujo

```
ficha.json ──► pcb disenar ──► placa.kicad_pcb + .kicad_pro + .kicad_dru
                    │              informe.json (qué se movió, qué falta rutear)
                    │              verificacion.json (V-VIAS, V-REF, V-CURVA, V-STUB, V-ESD…)
                    ▼
        PC de ejecución: Freerouting rutea lo pendiente ─► DRC de KiCad 10 ─► pcb verificar-diseno
                    ▼
        pcb evaluar-diseno FUENTE placa.kicad_pcb  (conexiones, ubicación, contorno, ruteo)
```

1. **Extraer** (`pcb extraer-referencia cm4io DIR`): lee la placa probada y la parte en bloques. Un bloque es un grupo de piezas de la misma hoja del esquema, unidas por redes de señal y cercanas en la placa (a menos de 6 mm entre patios). El desacople y las resistencias de polarización van al bloque de la pieza más cercana con la que comparten red. El ancla es el conector con más pines o, si no hay, el integrado mayor.
2. **Componer** (`pcb disenar ficha.json DIR`): el contorno y los agujeros salen de la ficha o de la referencia. Cada bloque se mueve como cuerpo rígido con sus pistas, vías y zonas. Los bloques con conector de borde van a su borde, con el mismo voladizo que en el original. Los interiores quedan lo más cerca posible de su lugar en la referencia. Una pista se conserva si su red no sale del bloque, si todos los bloques de su red se movieron juntos, o si queda entera dentro del bloque (salidas de pads y vías a planos).
3. **Rutear y verificar** en el PC de ejecución ([prompt](../../docs/pcbqa/prompts/PC-EJECUCION-DISENO.md)).
4. **Evaluar** contra la referencia.

## Ficha

```json
{
  "nombre": "cm4-mini",
  "fuente": "cm4io",
  "contorno": { "ancho": 140, "alto": 90, "radio": 3, "agujeros": [{ "x": 3.5, "y": 3.5 }] },
  "bloques": [{ "id": "modulo" }, { "id": "ethernet" }, { "id": "entrada-dc", "borde": "E" }]
}
```

- `contorno: "referencia"` conserva el contorno, los agujeros, la serigrafía y las notas de la fuente. Con `"bloques": "todos"` reproduce la placa original.
- `borde` (N, S, E, O) gira el bloque para dejar su conector en ese borde. `posicion` fija la distancia desde el inicio del borde. `x`, `y` y `giro` fijan el ancla a mano.
- Los ids de bloque están en `referencias/<fuente>/bloques.json`.
- El módulo se agrega solo si la fuente tiene uno.

## Límites conocidos

- **Una sola fuente por placa.** Mezclar bloques de la CM4 IO (formato KiCad 6) y la CM5 IO (KiCad 9) exige migrar antes las dos con `kicad-cli pcb upgrade` en el PC de ejecución.
- **Contorno rectangular** con esquinas redondeadas. Las ranuras de cámara y pantalla de la HAT no se dibujan todavía.
- **Sin esquema.** La placa sale con su lista de redes completa pero sin `.kicad_sch`. La paridad esquema-placa del DRC queda fuera hasta que exista el esquema por composición (SKiDL en el PC de ejecución).
- **El ruteo entre bloques** lo hace Freerouting, que no conoce pares diferenciales ni largos. Por eso los pares rápidos deben quedar dentro de un bloque: el módulo y su conector se mueven juntos o el par se rutea a mano.
