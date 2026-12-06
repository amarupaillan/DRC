# Auditoría de validación de la referencia Seeed

Fecha: 2026-12-06. Auditoría sobre copias; ningún circuito, regla, exclusión o resultado fue modificado para obtener aprobación. Evidencia reproducible en `.pcbqa-state/auditoria-referencias-20261206/` (`auditar.mjs`, `auditar-versionado.mjs`, resultados, reportes JSON, salida y hashes).

## Resultado

Que el producto publicado funcione no implica que todos los controles CAD estén libres de hallazgos. Nuestro conteo mezcla problemas de bibliotecas, diferencias entre esquema y PCB, recomendaciones de dibujo/fabricación y condiciones eléctricas por revisar. Presentar ese agregado como fallo funcional es una interpretación incorrecta. Los motores reproducen el contenido del proyecto; la auditoría no establece que los 73 errores DRC sean falsos ni que el hardware físico falle.

Con el proyecto ORIGINAL y sus nombres originales, KiCad 10.0.8 devuelve exactamente los mismos 320 hallazgos que nuestra importación: 246 DRC y 74 de paridad; cero conexiones sin unir. ERC devuelve 589 advertencias y ningún error. El normalizador no añade hallazgos: conteos crudos y normalizados coinciden. Los «200» de la candidata circular son sólo su sección `violations`: su total es 274 al sumar 74 de paridad. Comparar 200 con 320 mezcla secciones y revisiones.

## Fuente e integridad

[Paquete oficial Seeed](https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/res/XIAO_ESP32S3-Sense_V1.51_SCH%26PCB_260611.zip), SHA256 `fe511942c4654e92dd0b7e8d198f4d5307c87ee843a00bf9dc749c745a92a88a`. Se copiaron los seis CAD conservando basename `XIAO ESP32S3_V1.51` y nombres de las hojas. PCB SHA256 `d20724aa7198a897871cc1ce87f1a322d0b9cf77521fd2fc4ccda61bc5e4af6c`; proyecto `131c3ed5900af70908086abcc30fb83824c7dbb73076de52adbb9e305ab6008c`. El ZIP no aporta las bibliotecas privadas ni tablas locales. `source-before.json` y `source-after.json` comprueban las fuentes intactas.

El archivo PCB declara generador 9.0; el único motor instalado es `/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli`, versión 10.0.8. No se ejecutó KiCad 9: no está instalado. Por tanto, no atribuimos diferencias a una migración 9→10 sin un ensayo con ambos binarios. Leer metadata de versión no sustituye ese ensayo.

## Ensayos controlados

| Copia/contexto | DRC violations | Paridad | Total | ERC | Conexiones sin unir |
|---|---:|---:|---:|---:|---:|
| Original, perfil aislado equivalente al adaptador | 246 | 74 | 320 | 589 | 0 |
| Original, tablas estándar en raíz del perfil (ubicación incorrecta) | 246 | 74 | 320 | 589 | 0 |
| Igual, relleno en memoria `--refill-zones` | 246 | 74 | 320 | 589 | 0 |
| Original, tablas estándar en `perfil/10.0` | 246 | 74 | 320 | 588 | 0 |
| Control sin `.kicad_pro`, defaults del motor | 1694 | 74 | 1768 | 589 | 0 |

El control sin proyecto ilustra sensibilidad al perfil y no es una evaluación válida de la referencia. Nunca se propone quitar el proyecto ni cambiar sus reglas. Con tablas correctas desaparece una advertencia sobre el símbolo `power`; las bibliotecas privadas siguen ausentes.

Los argumentos DRC fueron `pcb drc --format json --units mm --severity-error --severity-warning --severity-exclusions --exit-code-violations --schematic-parity --output drc.json "XIAO ESP32S3_V1.51.kicad_pcb"`, añadiendo únicamente `--refill-zones` en la prueba indicada. ERC: `sch erc --format json --units mm --severity-all --exit-code-violations --output erc.json "XIAO ESP32S3_V1.51.kicad_sch"`. Exportación netlist real `sch export netlist --format kicadxml`. Se invocó el binario sin shell, con entorno acotado, perfil temporal, timeout60s y salida máxima2MiB. Los nombres oficiales aparecen aquí como evidencia; no se usó entrada arbitraria del usuario como vector de argumentos.

## Qué significan los hallazgos

| Código | Severidad | Cantidad original | Lectura y límite |
|---|---|---:|---|
| lib_footprint_issues | warning | 71 | Biblioteca privada `XIAO ESP32S3_v1.2_230725` ausente. La huella embebida existe; no se puede contrastar con su biblioteca. |
| footprint_symbol_mismatch / field_mismatch | warning | 71+3 | IDs, valores o campos del esquema y PCB distintos; no demuestra una red abierta. |
| text_height, silk_over_copper, silk_overlap, silk_edge_clearance, hole_to_hole | warning | 102 | Comprobaciones geométricas/fabricación según perfil; no son ensayos de funcionamiento. |
| shorting_items | error | 3 | Polígonos de cobre USB0 NO_NET frente a pads de montaje GND. Ambigüedad CAD eléctrica por revisar; no se demostró cortocircuito 3V3–GND. |
| clearance | error | 5 | Mismo contexto USB0 y separación declarada. No excluir automáticamente por tratarse de una referencia publicada. |
| copper_edge_clearance | error | 55 | Bordes/contactos y cortes del CAD original; algunos contactos de borde pueden ser intencionales. Requiere interpretar fabricación, no inferir avería funcional. |
| invalid_outline | error | 4 | Dos pares de objetos repetidos, con segmentos diminutos e intersecciones de Edge.Cuts originales. Está también en el original sin importar. |
| starved_thermal | error | 6 | Unión térmica que no cumple el perfil de radios. Revisar conectividad y capacidad, no asimilarlo a una prueba funcional fallida. |

ERC original: `footprint_link_issues74`, `lib_symbol_issues111`, `endpoint_off_grid376`, `pin_to_pin28`, todos warning. Faltan bibliotecas `XIAO ESP32S3_V1.3-eagle-import`, `Power_Gnd`, `Misc`, `Seeed_libdb`, `Seeed_Studio_XIAO_Series`; la estándar `power` se resuelve al cargar correctamente las tablas. La cuadrícula de conexión del proyecto es50mil: el control fuera de grilla no prueba por sí solo desconexión; se conserva el hallazgo y la netlist exportada.

## Parámetros, cobertura y entorno

El proyecto guarda `min_clearance0.1016mm`, `min_copper_edge_clearance0.005mm`, `min_hole_to_hole0.25mm`, `min_resolved_spokes2`, texto mínimo0.8mm y grosor0.08mm, entre otros. Son parámetros declarados del fabricante, no universales. Un criterio concreto puede provenir además de clases de red o reglas locales; no se infiere su valor efectivo a partir del mensaje.

La huella de reglas recalculada con la MISMA función de la app sobre fuente e importación coincide: `5cf2a8e1a4eb8d6025f1ba3f3b09cf193bbb6103f2e43fceeda0c01ae07b3088` (`hash-reglas.json`). Una huella producida por otra receta no es comparable, aun si cambia su texto. No hay evidencia aquí de que canonicalizar haya alterado el perfil.

El reporte declara severidades incluidas y controles ignorados. DRC ignora `missing_courtyard`, `track_not_centered_on_via`, `tuning_profile_track_geometries`, `footprint_filters_mismatch`, `pth_inside_courtyard`, `npth_inside_courtyard`, `footprint_type_mismatch`; ERC ignora `footprint_filter`, `four_way_junction`, `simulation_model_issue`, `single_global_label`. Es cobertura heredada del fabricante, registrada sin alterar. No convertir controles ignorados en ensayos aprobados.

Hallazgo de entorno: el adaptador escribe las tablas vacías en la raíz de `KICAD_CONFIG_HOME`, pero KiCad10 busca su configuración bajo `10.0`. La prueba inicial con tablas estándar en la raíz tampoco las cargaba. Con la ruta correcta se reduce ERC en UNO, no se resuelven bibliotecas privadas. Corregir esto requiere un cambio explícito de perfil aislado y evidencia nueva; no cargar el perfil personal global ni sobrescribir resultados históricos.

## Corrección que necesita el producto

Separar mediciones, criterios y decisión: conservar todos los hallazgos y severidades del motor, mostrar dominios y cobertura, presentar parámetros con archivo/hash y explicar qué pudo medirse. Un campo numérico ausente es `null`, no cero ni un número extraído de texto libre. DRC/ERC no deciden funcionamiento, RF, firmware, vídeo, banco ni fabricación. Los informes de referencias públicas necesitan contexto antes de decir que «fallan».

Fuentes oficiales: [CLI KiCad10](https://docs.kicad.org/10.0/en/cli/cli.html) documenta `--severity-all`, paridad, relleno en memoria y código5 para hallazgos; [configuración KiCad10](https://docs.kicad.org/10.0/en/kicad/kicad.html) documenta directorios por versión bajo KICAD_CONFIG_HOME; [PCB Editor](https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html) documenta tablas de bibliotecas y configuración del proyecto; [Schematic Editor](https://docs.kicad.org/10.0/en/eeschema/eeschema.html) documenta grilla de conexión y ERC. Son fuentes técnicas primarias.
