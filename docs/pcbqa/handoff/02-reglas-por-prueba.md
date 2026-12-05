# 02 · Reglas por prueba

Estas reglas **sí cambian** según la funcionalidad. Cada prueba tiene su motor, sus entradas, su forma de «no ejecutado» y sus límites. Todas respetan [01-reglas-universales.md](01-reglas-universales.md).

Leyenda de estado de la prueba: ✅ simulable con motor o cálculo · 🟡 solo pre-compliance · 🔬 requiere laboratorio (solo se lista).

## 2.1 DRC (reglas de diseño de placa)

- **Tipo:** `pcb_drc`. Fase P0. Estado: ✅. Hito H0 (sprint).
- **Entradas:** `.kicad_pcb` **obligatorio** (hasta 25 MB). `.kicad_pro` opcional (hasta 2 MB). `.kicad_dru` opcional (hasta 1 MB).
- **Comando fijo**, ejecutado desde la carpeta de la corrida:

```sh
kicad-cli pcb drc --format json --units mm --severity-error --severity-warning --severity-exclusions --exit-code-violations --output drc.json board.kicad_pcb
```

- **Por qué cada flag:**
  - `--severity-error` y `--severity-warning` van explícitos para no depender de los valores por defecto de cada versión.
  - `--severity-exclusions` hace que lo excluido aparezca con `excluded: true`. Sin eso, una revisión B que solo excluye la infracción de A parecería corregida.
  - Con exclusiones incluidas, el motor devuelve 5 aunque solo queden exclusiones. Es correcto.

- **Traducción de código de salida a resultado:**

| Código | Reporte | `result` |
|---|---|---|
| 0 | Existe, JSON válido, sin entradas en ninguna sección | `no_findings` |
| 5 | Existe, JSON válido, con al menos una entrada | `findings` |
| 0 o 5 | No existe | `tool_error` / `report_missing` |
| 0 o 5 | JSON inválido, o contradice el código (0 con entradas, 5 sin ellas) | `tool_error` / `report_invalid` |
| 3 | — (placa ilegible) | `tool_error` / `input_invalid` |
| Otro | — | `tool_error` / `unexpected_exit_code` |
| Sin código | Corte por tiempo | `tool_error` / `timeout` |

- **Advertencias también dan 5.** Una placa B que corrige la separación puede seguir dando 5 por advertencias (`track_dangling`). Para que una revisión B dé `no_findings`, la fixture no puede traer **ninguna** otra infracción ni advertencia.
- **`rulesHash`:** es la huella de `design_settings` del `.kicad_pro` sin `drc_exclusions`, `net_settings`, el hash del `.kicad_dru`, y el bloque `(setup …)` del `.kicad_pcb` sin `(pcbplotparams …)`. Canonicalización: claves ordenadas en todos los niveles, sin espacios. Si no llegan ni `.kicad_pro` ni `.kicad_dru`, `rulesHash` es `null`. Un `.kicad_pro` que no es JSON válido es `tool_error` / `input_invalid`.
- **Lo que no establece (fijo para todo DRC):** no validó funcionamiento eléctrico, no hubo simulación, no hay ensayo físico ni certificación, y el ERC no se ejecutó en esta comprobación.

## 2.2 ERC (reglas del esquema)

- **Tipo:** `sch_erc`. Fase P1 (E3, P2-9). Estado: **pendiente**. Hito H4.
- **Entradas:** `.kicad_sch` y **todas** sus hojas jerárquicas.
- **Regla de no ejecutado:** si falta el esquema o alguna hoja, la corrida es `not_executed` con `notExecutedReason`. Nunca es aprobada.
- **Riesgo conocido:** KiCad 10 tiene un issue abierto con hojas jerárquicas ([gitlab #24409](https://gitlab.com/kicad/code/kicad/-/issues/24409)). Antes de prometer ERC, probar con un esquema jerárquico.
- **Paridad placa/esquema y simulación:** fuera de alcance salvo que el DRC esté estable y el tiempo alcance.

## 2.3 Métricas de eficiencia de la placa

- **Qué mide:** área de placa, número de capas, pistas, vías, longitud total de pistas, hallazgos por tipo. Se lee del `.kicad_pcb` de cada revisión (IT-3, H2).
- **Regla propia:** cada valor apunta a su fuente. Si el archivo no permite medirlo, sale como **«no medido»**, nunca como cero.
- **Regla de decisión (IT-6):** una variante es «candidata» solo si:
  - tiene el mismo `rulesHash` que el original;
  - no tiene ningún hallazgo `new`;
  - ninguna métrica empeora sin declararlo.
  - Una variante que mejora solo porque se excluyó una regla **nunca** es candidata.
- **Si una métrica empeora,** aparece aunque los hallazgos mejoren.

## 2.4 Ancho de pista (IPC-2152, CA-1)

- **Qué calcula:** ancho mínimo con corriente, temperatura, espesor de cobre y capa. Cada parámetro con su fuente.
- **Estado:** pendiente. Dueño Eduardo Hitschfeld, especificación Benjamín Fiora. Hito H3.
- **Reglas propias:**
  - La fórmula y sus constantes tienen cita.
  - Datos incompletos → `not_executed`.
  - La norma es de pago y **no está en el repo**. Antes de cerrar el ticket hay que verificar la fórmula contra el texto de la norma o contra una fuente que el equipo pueda citar.
  - Hay una advertencia de fuente externa de que las fórmulas pueden sobreestimar el ancho. Por eso la implementación debe validarse contra casos conocidos antes de usarse.
- **No existe biblioteca abierta mantenida identificada.** Se implementa la fórmula propia con su cita.

## 2.5 Distancias de aislamiento (IEC 62368-1, CA-2)

- **Qué calcula:** compara la separación real de la placa con la tabla de la norma para la tensión de cada red.
- **Regla de alcance:** solo se reporta cuando el DRC **no** cubre esa regla.
- **Regla de declaración:** nunca se declara cumplimiento de la norma completa. Solo la separación comparada.
- **Estado:** pendiente. Tabla propia con cita.

## 2.6 Margen térmico (CA-3)

- **Qué calcula:** temperatura de unión y reducción de carga por componente, con potencia, temperatura máxima de unión y resistencia térmica del datasheet.
- **Regla de fuente:** cada valor de entrada cita la **página** del datasheet.
- **Regla de no ejecutado:** sin datos del componente → `not_executed`.
- **No se usa** elementos finitos (ElmerFEM) ni CFD (OpenFOAM) en fase actual. Diferido a H7 y solo si CA-3 no alcanza.

## 2.7 MTBF (CA-4)

- **Regla:** el informe muestra el modelo, la tasa de fallas y los supuestos visibles. **El número por sí solo no se presenta.**

## 2.8 RoHS y REACH (CA-5)

- **Qué calcula:** revisión de cada componente del BOM contra una lista de sustancias, con la **versión** de la lista.
- **Regla:** un componente sin datos aparece como **«no verificado»**, nunca como aprobado.

## 2.9 Simulación (SPICE, ngspice)

- **Motor:** ngspice (licencia BSD-3-Clause verificada). Hito H4, P2-10.
- **Regla de modelos:** solo modelos compatibles, con condiciones y pruebas explícitas.
- **Regla de no ejecutado:** sin modelos o condiciones → `not_executed`.
- **Regla absoluta:** nunca se infiere una simulación desde un DRC.
- **Xyce:** no se adopta por ahora.

## 2.10 Señal, potencia y EMC

- **Integridad de señal y potencia (DDR, PCIe):** 🟡, H7, simulación especializada.
- **EMC emisiones y heurísticas de layout:** 🟡 / 🔬, H7.
- **openEMS** (FDTD): diferido a H7, solo pre-compliance. Requiere malla manual y simulaciones de minutos a horas.
- **Regla:** ninguna prueba 🟡 o 🔬 aparece sin su etiqueta (PC-1).

## 2.11 Pruebas solo de laboratorio (🔬)

Se **listan como pendientes**. El sistema no las simula ni las marca como aprobadas.

- EMC inmunidad (IEC 61000-4-x), hipot, UL 94.
- Ambiental y mecánico (IEC 60068-2).
- Fatiga de soldaduras.
- CE, FCC, SEC, SUBTEL.

## 2.12 ASHRAE (servidores)

- 🟡, H7. Clasificación térmica con fuente.

## 2.13 DFM (fabricación)

- **Estado:** por definir. Falta elegir motor o reglas de fabricación del fabricante.
- **Regla:** solo entra si hay regla fija y citada (✅).

## 2.14 Paquete de fabricación, cotización y pedido

- **Paquete (P4-1, H6):** Gerbers, perforación, posiciones, BOM, unidades, tolerancias, cantidad e instrucciones. Lleva el **hash de la revisión** y se regenera igual desde ella.
- **Cotización (P4-2):** tres estados **separados**: estimación, cotización de proveedor, pedido confirmado.
  - Si cambia la revisión, la cotización anterior queda **invalidada** y se ve así.
- **Proveedor (P4-4):** cotización solo en modo de prueba o con archivo propio aprobado. **Sin aprobación no sale ningún archivo.**
- **Regla absoluta:** nunca se simula un cobro exitoso como si fuera real.

## 2.15 Encaje con la carcasa (mecánica, H6, P3-4)

- Una interferencia real aparece como **hallazgo** con evidencia. La corrección la resuelve en una **revisión nueva**.
- Especificaciones (P3-1): ninguna especificación sale con un dato crítico inventado. Las preguntas al usuario quedan registradas con su respuesta.

## 2.16 Simulación digital y BIM (Fase 5)

- **Verilator, Yosys (P5-1) e IfcOpenShell (P5-2):** fuera del camino crítico del MVP.
- **Regla:** nunca se declara un chip listo para fabricar ni un plano listo para construir por pasar pruebas.

## 2.17 Agente de IA

Las reglas están en [04-procesos-de-testeo.md](04-procesos-de-testeo.md#44-evals-de-la-ia). En resumen: el agente no decide, no relaja reglas, no inventa números, itera hasta 3 intentos, y declara lo no comprobado.

## Tabla resumen

| Prueba | Tipo / motor | Estado | Hito | Regla de «no ejecutado» |
|---|---|---|---|---|
| DRC | `pcb_drc` / kicad-cli | ✅ | H0 | Sin placa válida → `tool_error` |
| ERC | `sch_erc` / kicad-cli | ✅ pendiente | H4 | Sin esquema o hojas → `not_executed` |
| Métricas de placa | Lectura de `.kicad_pcb` | ✅ pendiente | H2 | Sin dato → «no medido» |
| Ancho de pista | Cálculo propio IPC-2152 | ✅ pendiente | H3 | Datos incompletos → `not_executed` |
| Aislamiento | Tabla propia IEC 62368-1 | ✅ pendiente | H3 | Fuera de DRC o sin tensión → `not_executed` |
| Térmico | Cálculo con datasheet | ✅ pendiente | H3 | Sin datos → `not_executed` |
| MTBF | Modelo declarado | ✅ pendiente | H4 | Sin supuestos → no se presenta |
| RoHS/REACH | Lista contra BOM | ✅ pendiente | H4 | Sin dato → «no verificado» |
| SPICE | ngspice | ✅ pendiente | H4 | Sin modelos → `not_executed` |
| Señal/EMC | Heurística / openEMS | 🟡 | H7 | Etiqueta obligatoria |
| Lab (EMC inm., hipot, UL 94…) | — | 🔬 | — | Solo se listan |
| DFM | Por definir | Por definir | H2 | — |
| Fabricación | kicad-cli + hash | ✅ pendiente | H6 | Sin revisión → no se genera |
| Cotización | Proveedor | Pendiente | H6 | Cambio de revisión invalida |
