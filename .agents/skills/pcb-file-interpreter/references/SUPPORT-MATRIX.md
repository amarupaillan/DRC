# Matriz soportado / pendiente

Qué se puede **interpretar**, qué se puede **editar** y qué **no se puede recuperar**, por formato. La tabla se genera desde [`scripts/pcbfi/capabilities.py`](../scripts/pcbfi/capabilities.py) con `pcbfi.py matrix --write-doc`; una prueba falla si este archivo y el código no coinciden.

## Cómo leerla

**Estados**

| Estado | Significa |
|---|---|
| `supported` | Hay parser, fixture real validada con el motor y pruebas. No significa cobertura total: los huecos están en la columna «Límites». |
| `supported_partial` | Igual, pero deja fuera partes del formato que importan. Leer «Límites» antes de usarlo. |
| `detect_only` | Se reconoce por contenido y se clasifica. No se interpreta. |
| pendiente | No hay parser ni fixture. El archivo queda `unsupported` y no se afirma nada de su contenido. |

**Clases de artefacto**

| Clase | Qué es | Consecuencia |
|---|---|---|
| `editable_design` | Fuente del diseño: placa, esquemático, proyecto, reglas. | Es lo único que se puede editar, y solo en una copia con plan aprobado. Hoy solo la placa tiene operaciones de edición. |
| `fabrication_output` | Salida para fabricar la placa desnuda: Gerber, Excellon, job, IPC-D-356. | No se edita. No contiene reglas de diseño ni intención. Para cambiarla se edita el diseño y se reexporta. |
| `assembly_data` | Datos derivados para montaje y verificación: BOM, posiciones, netlist. | No se edita. |
| `check_report` | Reporte DRC o ERC del motor. | Se lee y se compara. No se edita nunca. |
| `archive` | ZIP. | Se abre en memoria con límites; sus miembros se clasifican uno a uno. |

**Detección.** El formato se decide por contenido. La extensión se informa en `detected.extension` y `detected.extensionMatches`, pero no decide: un Gerber llamado `placa.kicad_pcb` se reporta como Gerber con `extensionMatches: false`.

Al entregar archivos sueltos se consideran un conjunto. Si se repiten nombres de archivo, cada carpeta de origen conserva su propia revisión. Las carpetas y los ZIP mantienen sus contenedores separados.

**Campos ausentes.** Lo que el archivo no declara va a `missing` con su motivo y queda en `null`. No se infiere de otros archivos, del nombre ni de valores habituales.

<!-- BEGIN GENERATED: pcbfi.py matrix --write-doc -->

| Formato | Clase | Estado | Fixture | Se interpreta | Se edita | No se recupera | Límites |
|---|---|---|---|---|---|---|---|
| `kicad_pcb` | editable_design | **supported** | fixtures/kicad/demo-led (KiCad 8), demo-led-v10 (formato KiCad 10), legacy-v5 (KiCad 5), demo-led-cases, knowledge-copy, pcbqa/examples/kicad-10.0.8-sonda | versión de formato y generador; unidades (mm por especificación); capas; stackup declarado; huellas, pads y taladros (metalizados y no metalizados); redes (con o sin códigos); pistas, vías, zonas; ajustes de placa (setup); contorno Edge.Cuts; sintaxis KiCad 5 `module` | mover huella (at); mover pista; cambiar ancho de pista; cambiar valor de huella; siempre sobre una copia, con plan aprobado, diff y DRC posterior | intención de diseño; corriente o tensión de cada red; tolerancias de fabricación no declaradas; stackup cuando la placa no lo declara | arcos de pista sin longitud calculada; zonas: no se rellenan ni se verifica su relleno; posición de pads relativa a la huella (no se calcula la absoluta); textos, cotas, grupos e imágenes no se interpretan; más de 5 M de nodos se rechaza salvo --max-nodes |
| `kicad_sch` | editable_design | **supported** | fixtures/kicad/demo-led (jerárquico), fixtures/kicad/knowledge-copy/erc | versión; símbolos y campos; hojas hijas y sus pines; etiquetas; símbolos de alimentación; instancias (referencias por proyecto) | — | conectividad sin el motor (se obtiene con `engine netlist`); comportamiento eléctrico | edición de esquemáticos pendiente: solo lectura; buses y símbolos de varias unidades solo se cuentan; jerarquía resuelta para hojas en una misma carpeta; rutas a subcarpetas pendientes |
| `kicad_pro` | editable_design | **supported** | fixtures/kicad/demo-led | reglas de diseño; severidades DRC/ERC; exclusiones por marcador con posición y comentario; clases de red y patrones; hojas | — | reglas del fabricante que no se copiaron al proyecto | editar reglas está prohibido para el agente (RU-23): cambia rulesHash |
| `kicad_dru` | editable_design | **supported** | fixtures/rules/same-name, knowledge-copy/pcb/regla y exclusion | reglas, condiciones, capas, severidad y restricciones con unidad; grupos de reglas con el mismo nombre base y sombra estática cuando la condición es idéntica | — | si dos condiciones distintas se solapan (lo decide el motor) | editar reglas está prohibido para el agente (RU-23) |
| `kicad_prl` | other | **detect_only** | generado por kicad-cli en cada corrida | se reconoce como preferencias locales; no es diseño ni regla | — | no aporta datos de diseño | — |
| `kicad_drc_report` | check_report | **supported** | evidence/*, pcbqa/examples/kicad-10.0.8-sonda | secciones violations / unconnected_items / schematic_parity por separado; severidad; código; exclusiones y su comentario; controles ignorados; huella por hallazgo; paridad: si fue pedida o no; sospecha de truncado | — | si se pidió paridad, salvo que la corrida la registre | el texto de los mensajes está localizado; no se interpreta |
| `kicad_erc_report` | check_report | **supported** | evidence/* | hojas; severidad; código; exclusiones; huella | — | — | — |
| `kicad_netlist` | assembly_data | **supported** | fixtures/fab/demo-led-A/netlist.net | componentes; redes y nodos con tipo de pin | — | geometría | solo formato kicadsexpr |
| `gerber` | fabrication_output | **supported_partial** | fixtures/fab/demo-led-A/*.g* | formato de coordenadas; unidades declaradas; atributos X2 de archivo (función de capa); aperturas y su función; operaciones; regiones; redes/componentes si hay %TO | — | reglas de diseño; intención de pistas (son trazos); redes sin %TO.N; componentes sin %TO.C; stackup; valores de componentes | no se renderiza ni se reconstruye geometría de cobre; macros de apertura solo se cuentan; modo incremental no se convierte |
| `gerber_job` | fabrication_output | **supported** | fixtures/fab/demo-led-A/board-job.gbrjob | tamaño; capas; espesor; acabado; reglas declaradas; lista de archivos; stackup si viene | — | lo que el job no declara | — |
| `excellon` | fabrication_output | **supported_partial** | fixtures/fab/demo-led-A/*.drl | unidades declaradas; herramientas y diámetros; golpes por herramienta; metalizado si se declara | — | redes; pads de origen; metalizado si no se declara | las coordenadas no se interpretan: solo se cuentan golpes por herramienta; ranuras se cuentan, no se miden |
| `pos_kicad_ascii` | assembly_data | **supported** | fixtures/fab/demo-led-A/board.pos | unidades y ángulo declarados; referencia, valor, encapsulado, posición, rotación, cara | — | pads y huella completa | — |
| `pos_csv` | assembly_data | **supported_partial** | fixtures/fab/demo-led-A/board-pos.csv | mismas columnas que el ASCII | — | unidades: el CSV de KiCad no las declara | — |
| `bom_csv` | assembly_data | **supported_partial** | fixtures/fab/demo-led-A/bom.csv | cabecera por contenido; referencias con rangos; valor, huella, cantidad, DNP, MPN si hay columna; duplicados y Qty incoherente | — | MPN o fabricante si no hay columna; conectividad | XLSX/ODS pendientes |
| `ipc_d_356` | fabrication_output | **supported_partial** | fixtures/fab/demo-led-A/board.d356 | unidades declaradas; redes con referencia, pin y acceso | — | geometría completa | solo registros 317/327/367 |
| `zip` | archive | **supported** | se generan en las pruebas | miembros leídos en memoria con límites | — | — | ZIP anidados no se abren; sin cifrado |
| `kicad_footprint` | editable_design | **detect_only** | - | — | — | — | biblioteca de huellas: pendiente |
| `kicad_symbol_lib` | editable_design | **detect_only** | fixtures/kicad/knowledge-copy/erc/comun | — | — | — | biblioteca de símbolos: pendiente |

### Pendiente (sin parser ni fixture: no se interpreta)

| Formato | Motivo |
|---|---|
| ODB++ | kicad-cli 10 lo exporta; falta parser y fixture |
| IPC-2581 | kicad-cli 10 lo exporta; falta parser y fixture |
| Altium (.PcbDoc/.SchDoc) | binario propietario; sin fixture propia. `kicad-cli pcb import` existe pero no se probó |
| Eagle (.brd/.sch XML) | sin parser ni fixture |
| EasyEDA / OrCAD / PADS / CADSTAR | sin parser ni fixture |
| Gerber X3 (componentes) | sin fixture |
| BOM XLSX/ODS | sin parser (solo CSV/TSV) |
| STEP / VRML | mecánica: fuera del alcance PCB de este skillset |
| KiCad 4 y anteriores (.brd legado) | sin fixture |

<!-- END GENERATED -->

## Qué reporta cada interpretación

| Dato pedido | Dónde está | Si falta |
|---|---|---|
| Versión | `data.version` (formato de archivo, generador y su versión, tal como se declaran) | `missing: version.*`. No se deduce la versión de KiCad a partir de la fecha de formato. |
| Unidades | `data.units` con `basis`: `declared_in_file`, `format_spec` o `per_value` | `value: null` y `missing: units`. Un Gerber sin `%MO`, un Excellon sin `METRIC`/`INCH` o un CSV de posiciones quedan sin unidades. |
| Stackup | `data.stackup` (capas, espesores, material, εr, tangente de pérdidas, acabado) | `null` y `missing: stackup`. El espesor total de `(general (thickness …))` se informa aparte. |
| Huellas y componentes | `data.footprints` (placa), `data.symbols` (esquema), `data.components` (posiciones, netlist), `data.lines` (BOM) | Referencia o campo ausente por elemento. |
| Redes | `data.nets` y `netsSource` (placa); `data.nets` (netlist, IPC-D-356); `netAttributes` (Gerber X2) | En esquemáticos siempre `null`: la conectividad la calcula el motor (`engine netlist`). En Gerber sin `%TO.N` no son recuperables. |
| Perforaciones | `data.drills` (placa, por diámetro, origen y metalizado); `data.tools` (Excellon) | Metalizado `null` si el Excellon no lo declara. |
| Reglas | `data.designRules`, `ruleSeverities`, `netClasses`, `drcExclusionsParsed` (proyecto); `data.rules` (reglas personalizadas); `projects[].rulesHash` | `rulesHash: null` sin proyecto ni reglas. Valores sin unidad quedan sin convertir. |

## Lo que no hace

- No renderiza ni reconstruye cobre a partir de Gerber.
- No calcula conectividad de esquemáticos ni verifica zonas rellenas.
- No importa formatos de otros CAD. `kicad-cli pcb import` existe, pero no está en la lista de subcomandos permitidos ni tiene fixture.
- No decide si una placa es fabricable por un proveedor concreto.
