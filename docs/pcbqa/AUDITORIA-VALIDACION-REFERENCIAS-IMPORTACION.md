# Auditoría de la importación y validación de referencias

2026-12-06. Caso: Seeed XIAO ESP32-S3 Sense V1.51. Motor: KiCad 10.0.8. Auditoría sobre copias; no se modificaron circuitos, reglas ni severidades.

## Resultado

**La importación canónica no introdujo los 74 avisos de paridad ni los 589 avisos ERC de esta referencia.** Se reprodujeron con el nombre original del proyecto y con los nombres canónicos, en copias nuevas y bajo el mismo motor. Las entradas de paridad, los hallazgos DRC y las entradas ERC coinciden exactamente entre ambos reportes: código, mensaje, severidad, UUID y coordenadas.

El problema de interpretación es tratar esos totales como si midieran el funcionamiento eléctrico. En este caso la paridad y todo el ERC son **avisos**, no errores del motor ni fallos funcionales demostrados. Hay diferencias de documentación y vínculos de biblioteca heredadas de la referencia, dependencias no incluidas y comprobaciones de edición del esquema. Eso no autoriza a descartar otros hallazgos eléctricos o de fabricación; se revisan con su propio criterio y evidencia.

## 1. Contraejemplo reproducido: original frente a canónico

Fuente oficial: [archivo KiCad publicado por Seeed](https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/res/XIAO_ESP32S3-Sense_V1.51_SCH%26PCB_260611.zip), ZIP SHA-256 `fe511942c4654e92dd0b7e8d198f4d5307c87ee843a00bf9dc749c745a92a88a`. La PCB original conserva SHA-256 `d20724aa7198a897871cc1ce87f1a322d0b9cf77521fd2fc4ccda61bc5e4af6c` en las dos entradas.

| Entrada, sin circularizar | Violations DRC | Paridad | ERC | Igualdad con la otra entrada |
| --- | ---: | ---: | ---: | --- |
| `XIAO ESP32S3_V1.51.*`, nombre original | 246 | 74 avisos | 589 avisos | Sí, entradas JSON idénticas |
| `board.*`, instancias normalizadas | 246 | 74 avisos | 589 avisos | Sí, entradas JSON idénticas |

Las 246 entradas DRC corresponden al contorno original, no a la última hija circular. No se mezclan con las 200 entradas DRC de ésta. Ambas ejecuciones de la auditoría terminaron con hallazgos, no con un fallo de herramienta.

Reproducción desde la raíz del checkout original, con Node 24 y las mismas entradas conservadas:

```sh
./pcbqa/pcb verificar \
  '.pcbqa-state/agentes-unificados-20261206/camara-wifi-ble/fuentes/xiao-sense-v1.51/XIAO ESP32S3_V1.51.kicad_pro' \
  /tmp/drc-auditoria-original-nueva

./pcbqa/pcb verificar \
  '.pcbqa-state/proyectos-importados/66664e56-8d86-458c-9d49-6e4432405ff0/cad/board.kicad_pro' \
  /tmp/drc-auditoria-canonico-nueva
```

Las carpetas de salida deben ser nuevas. El adaptador crea copias completas antes de lanzar KiCad. Evidencia ya ejecutada en `/Users/usuario/Projects/DRC/.pcbqa-state/auditoria-validacion-referencias-20261206/importacion/`: `original-repro/`, `canonico-repro/`, `resultado.json`, `identidad-cad.json` y `auditar-cad.mjs`.

## 2. Qué dicen realmente las 74 entradas de paridad

`footprint_symbol_mismatch` no significa siempre un símbolo sin vinculación UUID. El mismo código informa asignaciones de huella y valores diferentes. [KiCad documenta esas comprobaciones por separado de la conectividad pin/red](https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html#checking-design-rules).

| Cantidad | Mensaje y dato comprobado | Interpretación permitida |
| ---: | --- | --- |
| 68 | Identificador de huella del PCB distinto del asignado al símbolo | Hay una discrepancia de asignación en los archivos; no demuestra por sí sola una huella física incorrecta |
| 3 | Valor de C7, C8 y X1 distinto entre PCB y esquema | Hay campos de valor sin sincronizar; se necesita resolver cuál es la definición correcta |
| 3 | Campo ausente en la huella | Diferencia de metadatos de C7, C8 y X1 |

Ejemplo exacto, `original-repro/drc.json`, `/schematic_parity/0`: ANT1 usa `XIAO ESP32S3_v1.2_230725:U-FL3P-SMD-2.6X2.6X1.0MM` en el PCB y `XIAO ESP32S3_V1.3:U-FL3P-SMD-2.6X2.6X1.0MM` en el símbolo. El nombre corto coincide en ese ejemplo, pero las bibliotecas son distintas. No se declara equivalencia geométrica sin disponer de ambas bibliotecas y compararlas.

Los otros casos relevantes del mismo reporte son:

- `/schematic_parity/8`: valor del PCB C7 = `C7`, valor del símbolo = `10pF`.
- `/schematic_parity/11`: valor del PCB C8 = `C8`, valor del símbolo = `10pF`.
- `/schematic_parity/71`: valor del PCB X1 = `X1`, valor del símbolo = `40MHz/306011364`.
- `/schematic_parity/10` y `/13`: falta `Capacitance Tolerance` en las huellas C7 y C8.
- `/schematic_parity/73`: falta `Part Type` en la huella X1.

Son **68 + 3 + 3**, no 71 enlaces UUID perdidos. En los 70 componentes con vínculo de circuito, el último UUID de `path` encuentra el símbolo esperado y coincide su referencia. La huella restante es el logotipo `G***`, sin `path`. La comparación de las 111 instancias de esquema antes/después conserva UUID, paths, referencias, propiedades e identificadores de biblioteca; sólo cambia el nombre de proyecto de las instancias a `board` y el nombre del esquema raíz. U9 y L5 ya tienen el mismo identificador de huella en PCB y esquema.

La exportación de netlist de la importación ya se contrastó con la original: 70 componentes destinados al PCB con sus valores y 74 redes con sus pares referencia/pin iguales. Los cuatro logotipos excluidos de placa y los escapes de nombres de los dos formatos se explican en `comparacion-netlist-normalizacion.json`. Esta prueba no elimina las diferencias de campos entre PCB y esquema.

## 3. Qué contienen los 589 avisos ERC

| Código | Cantidad | Qué evalúa |
| --- | ---: | --- |
| `footprint_link_issues` | 74 | La biblioteca de la huella asignada no está disponible en las tablas activas |
| `lib_symbol_issues` | 111 | La biblioteca externa del símbolo no está disponible |
| `endpoint_off_grid` | 376 | Alineación de pines/extremos con la rejilla de conexión declarada |
| `pin_to_pin` | 28 | Compatibilidad entre tipos eléctricos declarados de los pines |

El proyecto fuente declara `connection_grid_size: 50.0` y severidad `warning` para `endpoint_off_grid` y `pin_to_pin`. No se cambió esa rejilla ni se silenció ninguna comprobación. [El manual de KiCad explica que el aviso de rejilla compara con la rejilla de conexión configurada y que ERC usa los tipos eléctricos del símbolo](https://docs.kicad.org/10.0/en/eeschema/eeschema.html#electrical-rules-check).

Ejemplos con evidencia original:

- `/sheets/0/violations/7`: extremo de hilo fuera de la rejilla. Evalúa edición y conexión declarada, no una medida de la PCB fabricada.
- `/sheets/3/violations/0`: K2, pin 4 `B1`, declarado bidireccional, conectado a `#FLG01`, pin 1, declarado salida de alimentación. Los 28 avisos de este grupo tienen el mismo conflicto de tipos; no se deben reinterpretar automáticamente como un corto entre dos fuentes físicas. Requieren revisar el símbolo, la función y la red real.

Las bibliotecas de huellas no disponibles que identifica ERC son `Misc` (4), `XIAO ESP32S3_V1.3` (65), `Capacitor` (2), `Inductor` (1), `Crystal` (1) y `Seeed_Studio_XIAO_Series` (1). Las de símbolos son `Misc` (4), `XIAO ESP32S3_V1.3-eagle-import` (67), `Power_Gnd` (35), `Seeed_libdb` (3), `Seeed_Studio_XIAO_Series` (1) y `power` (1).

El ZIP no incluye tablas ni archivos `.kicad_sym`/`.kicad_mod`. Los símbolos y las huellas incrustados permiten leer el esquema y medir el PCB, pero no comprobar equivalencia con una biblioteca externa ausente. El adaptador de producto además usa tablas globales vacías para aislar cada ejecución: eso mantiene el entorno controlado, pero obliga a declarar sus dependencias; ni siquiera una biblioteca estándar instalada se considera disponible si falta su entrada en la tabla.

## 4. Contraejemplo de dependencia: cambia el total sin cambiar el circuito

Se creó otra copia de la entrada canónica. Se copiaron explícitamente la biblioteca `power.kicad_sym` instalada con KiCad y su SHA-256, y una tabla local que la declara. **PCB, proyecto, los cuatro esquemas y sus reglas permanecieron idénticos byte por byte.**

Resultado del mismo KiCad 10.0.8:

- Antes: 589 avisos ERC, incluidos 111 `lib_symbol_issues`.
- Después: 588 avisos ERC, incluidos 110 `lib_symbol_issues`.
- Desapareció únicamente el mensaje de biblioteca `power` no incluida. Los otros grupos conservaron sus cantidades.

No se reparó el circuito ni se cambió un parámetro eléctrico: se completó una dependencia del entorno. La evidencia está en `power-dependencia.json`, `contraejemplo-dependencia.json` y `power-declarada-repro/`.

Un intento con la skill `pcb-file-interpreter` devolvió `tool_error/input_invalid`: su validación de nombre rechazó una hoja que contiene espacios aunque se había adjuntado. Se conservó ese registro en `erc-power-declarada/`; no se contó como fallo de la placa. La reproducción se completó con el adaptador de plataforma que admite los nombres reales. Es otro caso para calibrar el lector, separado de ERC.

## 5. Plan concreto de corrección del producto

1. **Separar medición, criterio y decisión funcional.** Presentar error/aviso/exclusión del motor, dominio y cobertura. No convertir un total de hallazgos ni `findings` en «el producto no funciona». Mantener visibles los problemas eléctricos, las diferencias de archivo y las dependencias pendientes.
2. **Cerrar dependencias reproducibles.** Registrar versión de KiCad, tablas de biblioteca y hashes de recursos resueltos. Materializar recursos exactos en una copia con atribución. Si faltan los del fabricante, informar comparación de biblioteca incompleta; no crear alias con geometría supuesta ni heredar silenciosamente el entorno global de una persona.
3. **Resolver la documentación de la referencia mediante una propuesta separada.** Conseguir las versiones correctas de las bibliotecas Seeed y contrastarlas. Revisar los valores de C7/C8/X1 y sus tres campos; sólo sincronizar los datos demostrados en una hija aprobada, conservando la base y su evidencia. No renombrar IDs únicamente para bajar el contador.
4. **Calibrar los verificadores con controles positivos y negativos.** Una referencia intacta y su copia canónica deben conservar los hallazgos. Una edición deliberada de campo, un UUID roto, una conexión cambiada y una dependencia ausente deben producir su diagnóstico específico. Una hoja válida con espacios debe poder importarse o informar una limitación del lector, nunca «fallo del circuito».
5. **Evaluar función con requisitos y ensayos aplicables.** Mantener ERC/paridad como consistencia declarada. Para cámara, alimentación y Wi-Fi/BLE usar los modelos, firmware y condiciones de banco que correspondan. La clasificación del aviso no reemplaza esos ensayos ni justifica relajar una regla de fabricación.

Esta auditoría confirma la causa de las entradas de importación y propone la corrección de interpretación y dependencias. No cambia código de producto, CAD, reglas ni estados de ensayos para hacer que una referencia aparezca sin hallazgos.
