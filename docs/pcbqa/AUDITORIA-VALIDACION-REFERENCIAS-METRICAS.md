# Auditoría de validación de referencias y métricas

6 de diciembre de 2026. Lectura del código local integrado desde `origin/main efbf65e`; se contrastó también el último push `origin/main 4dff446` antes del cierre. Sus cambios de chat Pi4/editor CM4 no alteran los normalizadores ni los cálculos aquí descritos. La integración se está realizando en `DRC-validacion`; esta auditoría no modifica CAD, reglas, exclusiones ni resultados de motores.

## Dictamen

Hay una diferencia real entre **hallazgos de validación CAD** y **fallos de funcionamiento**. El sistema conserva los reportes y ya explica que `no_findings` no aprueba una PCB, pero algunas agregaciones, colores y explicaciones automáticas mezclan esas categorías. Una placa comercial funcional puede producir avisos por bibliotecas que no llegaron con su proyecto, criterios del entorno y discrepancias de representación. Eso no invalida su funcionamiento comercial; tampoco demuestra que el archivo descargado sea un paquete de fabricación completo y consistente.

En esta referencia **no se comprobó que el motor esté inventando entradas ni que el normalizador cambie avisos a errores**. Se verificó que la presentación de `findings` usa rojo aunque sólo haya avisos, y que dos explicaciones genéricas no corresponden a los objetos concretos reportados. Los conflictos USB están ya en la fuente oficial y se conservan en la hija; su naturaleza apunta a modelado de cobre sin red sobre anclajes GND, sin evidencia en esos ocho registros de un corto VBUS–GND. No se declara resuelto ni se excluye.

## Qué se contó realmente

KiCad 10.0.8, mismo perfil en ambas revisiones. El adaptador de la skill registra `rulesHash b88d1c92d0d00a7eb371b3af43cdc1607cdbd79375c211b55fb70d05dcadf2af`; la aplicación usa otro algoritmo de firma y registra el prefijo `5cf2a8`. Esas firmas no se comparan entre algoritmos. La igualdad se comprobó dentro de cada adaptador con sus propias entradas y cobertura. Fuente PCB `d20724aa7198a897871cc1ce87f1a322d0b9cf77521fd2fc4ccda61bc5e4af6c`; candidata circular final `d63d9319261eadd1eebc725a0404499494975e8aaf71cc225356e091dadd401c`.

| Reporte/sección | Fuente: entradas | Candidata final: entradas | Severidad final declarada por el motor |
| --- | ---: | ---: | --- |
| DRC `violations` | 246 | 200 | 14 errores, 186 avisos |
| DRC `schematic_parity` | 74 | 74 | 74 avisos |
| DRC `unconnected_items` | 0 | 0 | Ninguna entrada |
| DRC total de las tres secciones | 320 | 274 | 14 errores, 260 avisos |
| ERC, suma de `sheets[].violations` | 589 | 589 | 589 avisos, cero errores |

En estos reportes no hay entradas excluidas; sí hay **siete comprobaciones DRC y cuatro ERC ignoradas**, heredadas del proyecto y registradas en `ignored_checks`. Son cosas diferentes. No se suman al total ni se describen como realizadas. La diferencia de 320 a 274 no acredita por sí sola una mejora eléctrica: cambió el contorno y el conjunto de incidencias geométricas.

Los 14 errores DRC de la candidata son tres `shorting_items`, cinco `clearance` y seis `starved_thermal`. Los 186 avisos se reparten en 71 `lib_footprint_issues`, 45 `text_height`, 39 `silk_over_copper`, 15 `silk_edge_clearance`, 13 `hole_to_hole` y tres `silk_overlap`. No son 200 cortocircuitos ni 274 errores eléctricos.

Las 74 entradas de paridad son 71 `footprint_symbol_mismatch` y tres `footprint_symbol_field_mismatch`. Ejemplos del reporte final: `/schematic_parity/0` compara los nombres de biblioteca `XIAO ESP32S3_v1.2_230725:U-FL3P-SMD-2.6X2.6X1.0MM` y `XIAO ESP32S3_V1.3:U-FL3P-SMD-2.6X2.6X1.0MM`; `/schematic_parity/10` registra un campo de tolerancia ausente. No se interpreta esa diferencia de nombres como conexión eléctrica equivocada ni se sincroniza automáticamente una versión sobre otra.

El ERC tiene 376 `endpoint_off_grid`, 111 `lib_symbol_issues`, 74 `footprint_link_issues` y 28 `pin_to_pin`, todos de severidad `warning`. Los 28 últimos sí requieren una revisión del tipo de pin y de la conexión prevista; no se descartan por ser avisos. Por ejemplo, `/sheets/3/violations/0` conecta un pin bidireccional de K2 con un PWR_FLAG de salida de alimentación. La compatibilidad física no se deduce sólo de esa clasificación lógica.

## Hallazgos USB0: representación y certeza

La huella fuente es `XIAO ESP32S3_v1.2_230725:USB2.0-TYPE-C`, referencia `USB0`, valor `UBF31-0171`. Los pads PTH `S1`–`S4` están declarados en `GND`, con tamaño 1,778 × 0,889 mm y taladro oval 1,3 × 0,5 mm. Hay **ocho polígonos gráficos rellenos sin red**, cuatro en `In1.Cu` y cuatro en `In2.Cu`, superpuestos con esos anclajes.

| Puntero en DRC final | Código | Objetos concretos |
| --- | --- | --- |
| `/violations/0` | `shorting_items` | Polígono sin red In1.Cu ↔ S2/GND |
| `/violations/1` | `shorting_items` | Polígono sin red In1.Cu ↔ S4/GND |
| `/violations/2` | `clearance` | S1/GND ↔ polígono sin red In1.Cu |
| `/violations/3` | `clearance` | S3/GND ↔ polígono sin red In1.Cu |
| `/violations/4` | `clearance` | S2/GND ↔ polígono sin red In2.Cu |
| `/violations/5` | `shorting_items` | Polígono sin red In2.Cu ↔ S4/GND |
| `/violations/6` | `clearance` | S1/GND ↔ polígono sin red In2.Cu |
| `/violations/7` | `clearance` | S3/GND ↔ polígono sin red In2.Cu |

El texto de `clearance` exige 0,1016 mm e informa 0,0000 mm. La intersección geométrica existe en el CAD; no es un error de unidades ni un margen calculado por nuestra IA. La lectura independiente de pcbnew sobre **copias temporales completas** comprobó igualdad fuente→final de referencia, valor, UUID, polígonos, sus vértices y capas, pads, taladros y redes. Los mismos ocho pares de UUID generan los mismos códigos en ambas corridas. Los archivos fuente y finales conservaron sus SHA-256 antes y después.

**Certeza alta:** son conflictos heredados entre cobre gráfico sin net y anclajes de carcasa declarados GND; la circularización no los introdujo. Ninguno de los ocho registros involucra VBUS, D+ o D−. KiCad permite que gráficos de cobre hagan conexiones, pero no se comportan como rellenos que evitan objetos ajenos. Un gráfico sin red puede provocar una colisión de redes declaradas aun cuando su intención sea ampliar un anclaje de masa. [Gráficos y comprobaciones DRC de KiCad 10](https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html#graphics-and-text).

**Inferencia probable, pendiente de confirmar:** esos polígonos representan cobre de los anclajes de carcasa que debería formar parte del mismo pad/red. Su forma y localización son compatibles con ello, pero no se recuperó una declaración del autor que confirme esa intención. No hay prueba para atribuir su origen a una migración concreta: la fuente ya trae esa representación. Decir «es un bug de KiCad» o «es un falso positivo que se puede ignorar» excedería la evidencia.

La reparación candidata a estudiar es representar correctamente ese cobre como geometría del pad/padstack o red GND, conservando forma física y taladros, después de contrastar el plano del conector y la intención del autor. No corresponde rerutear D+/D− a ciegas, crear un net-tie artificial, borrar polígonos ni añadir una exclusión. Antes de aceptar una corrección se necesitan diff semántico, comparación Gerber/Excellon, mismo DRC/ERC y revisión del ensamble. No se hizo ninguna de esas ediciones en esta auditoría.

## Problemas observados antes de las correcciones y límites

1. **Color agregado sin severidad.** `SuiteEnsayosPCB.tsx:58` pinta `findings` con `bad` para cualquier contenido; `PanelCorridas.tsx:47` hace lo mismo en la cabecera. Por eso un ERC de 589 avisos parece un fallo general. El detalle de cada hallazgo sí usa `Severidad`, que distingue error, aviso y excluido. Cambiar la síntesis debe conservar los registros y la severidad del motor.
2. **Conteo de excluidos.** `normalizar.ts:49–60` conserva `excluded` y `engineSeverity`; su campo normalizado `severity` sólo admite error/aviso. `PanelCorridas.tsx:286–287` cuenta ambos sin filtrar excluidos. En esta PCB no altera cifras porque hay cero excluidos; en otros proyectos puede sumar un excluido como aviso o error activo. La severidad desconocida también cae en `warning`: conviene mostrarla como desconocida para no inventar una clasificación.
3. **Diagnóstico genérico de biblioteca incorrecto.** En `/violations/42`, `lib_footprint_issues` dice que falta la biblioteca `XIAO ESP32S3_v1.2_230725`. `acciones.ts:64` lo traduce a «huella no coincide» y aconseja actualizarla. Son problemas distintos: la ausencia de biblioteca impide comparar/actualizar, y no demuestra una huella física equivocada. [Comprobaciones de biblioteca KiCad](https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html#list-of-drc-checks).
4. **Acción genérica de corto inaplicable.** `acciones.ts:77` aconseja rerutear todos los `shorting_items`; aquí los objetos son polígonos de una huella y anclajes GND. La explicación debe citar el par de objetos, tipo y redes, y expresar la intención pendiente. Esta frase alimenta también los motivos de operación no soportada enviados al asistente.
5. **Exportación presentada con un estado de ensayo.** `ensayos-pcb/servicio.ts:114` usa `no_findings` para netlist exportada. Su explicación es correcta, pero la etiqueta verde «Sin hallazgos en este ensayo» mezcla exportación con verificación. Geometría usa el mismo estado al medir un contorno sin contrastarlo con un requisito. Deben decir «Exportada» y «Medida», respectivamente; encaje necesita límites/tolerancias declarados antes de producir una conclusión.
6. **El total no es una métrica de calidad eléctrica.** `encaje-aprendizaje/servicio.ts:75` usa como objetivo de regresión el número de entradas activas, excluyendo exclusiones pero mezclando bibliotecas, paridad y serigrafía. Con perfiles comparables puede estimar ese conteo, pero no el funcionamiento, eficiencia, fiabilidad ni calidad de una PCB. No debe optimizarse una placa para reducirlo sin restricciones físicas y requisitos separados.

El backend de la suite **sí separa** DRC de paridad (`servicio.ts:100–102`) y ejecuta ERC aparte; no se descubrió una suma doble de las 74 entradas en su tabla. La netlist es otro artefacto y cero `unconnected_items` sólo describe conexiones pendientes calculadas por el motor. Las coordenadas ERC son de hoja de esquema, no posiciones de cobre. La auditoría anterior ya documentó el riesgo de superponerlas en un visor PCB.

`no_findings` está rotulado como ausencia de entradas y acompañado de límites en el panel actual; no se encontró una aprobación de hardware derivada de ese estado en las rutas revisadas. `tool_error` y `not_executed` conservan estados separados. El código 5 tampoco significa que falló la herramienta: con `--exit-code-violations` indica entradas; el propio ERC de sólo avisos lo reproduce. El motor exportador de netlist termina con código 0 sin haber ejecutado un ensayo funcional. [CLI de KiCad 10.0.8](https://docs.kicad.org/10.0/en/cli/cli.html#pcb-drc), [netlist de esquemáticos](https://docs.kicad.org/10.0/en/eeschema/eeschema.html#generating-a-netlist).

## Recomendación priorizada

**P0 — explicar el resultado real antes de cambiar hardware.** Mantener `result` y el reporte original; mostrar por motor/sección errores activos, avisos activos, excluidos, severidad desconocida y controles no ejecutados/ignorados. Una corrida sólo con avisos se presenta en ámbar. Un error de herramienta requiere su propio texto; no es un fallo de la PCB. El estado global de suite completada describe ejecución, no aprobación.

**P0 — corregir las explicaciones que llegan al agente.** Diferenciar biblioteca ausente, huella diferente y red/objeto en conflicto; preservar código, mensaje y puntero. No actualizar todas las huellas ni rerutear ante estos mensajes. La IA sigue recibiendo sólo el paquete del hueco 5 y no sustituye el dictamen del motor.

**P1 — recuperar un proyecto reproducible de referencia.** Registrar bibliotecas exactas de origen, tablas, versiones y hashes dentro del transporte completo o declarar su ausencia. Una biblioteca embebida reconstruida desde el propio CAD sería una instantánea útil, pero compararla consigo misma no equivale a verificar la biblioteca auténtica del fabricante. Repetir la corrida con dependencias auténticas no debe sobrescribir la evidencia anterior.

**P1 — resolver la huella USB en una hija aprobada.** Revisar el plano del conector y la intención del cobre; proponer una representación correcta de anclajes sin cambiar las reglas. Los seis `starved_thermal`, los 13 avisos `hole_to_hole` y los tipos de pin ERC siguen siendo revisiones independientes. Por ejemplo, `/violations/29` informa 0,1778 mm entre taladros frente al mínimo configurado 0,2500 mm: requiere capacidad del fabricante, no una justificación basada en que se vende una placa parecida.

**P2 — separar medición, exportación y criterio de aceptación.** Tipificar la etapa; netlist exportada y dimensión medida no incrementan «tests pasados». Mostrar «criterio pendiente» cuando falten límites; SPICE, Monte Carlo y banco permanecen no ejecutados sin sus modelos/evidencia. Para aprendizaje, separar objetivos por disciplina y severidad, conservar incertidumbre y no convertir una predicción de conteo en criterio de fabricación.

Validación recomendada para estas correcciones: fixtures de sólo avisos, sólo exclusiones, mezcla de severidades, biblioteca ausente frente a mismatch, polígono sin net frente a pista entre redes distintas, artefacto exportado y medidas sin requisito. Comprobar que ningún caso pierde entradas, cambia reglas o produce una aprobación funcional. El proyecto real debe seguir reportando las mismas incidencias hasta que una revisión CAD medida las cambie.

## Evidencia y reproducción

Evidencia en el checkout de origen: `.pcbqa-state/agentes-unificados-20261206/camara-wifi-ble/`. `verificar-sense-v1.51/` y `verificar-recorte-nativo-final/` contienen argv, versión, hashes, ERC/DRC originales y netlist. La fuente es el [ZIP oficial Seeed v1.51](https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/res/XIAO_ESP32S3-Sense_V1.51_SCH%26PCB_260611.zip), SHA-256 `fe511942c4654e92dd0b7e8d198f4d5307c87ee843a00bf9dc749c745a92a88a`.

`auditoria-metricas/auditar.py` reproduce los conteos, compara USB0 fuente/final mediante pcbnew, coteja códigos/UUID de los ocho conflictos y verifica inmutabilidad de los originales. Salida: `auditoria-metricas/auditoria-metricas-usb.json`; ejecución terminó con código 0. Se usó el Python incluido en KiCad 10.0.8; toda lectura CAD se hizo desde copias temporales completas y no se llamó a SaveBoard. `usb0-fuente.txt` conserva la extracción textual de la huella como evidencia, sin ejecutarla.

Esta auditoría consta de lectura de código, reportes reales ya ejecutados y una comprobación nativa independiente de las copias. No se fabricó ni midió hardware; no se inspeccionó una muestra comercial, no se obtuvo confirmación del autor sobre los polígonos y no se inventaron límites de aceptación físicos.

## Correcciones implementadas tras el diagnóstico

La integración con `origin/main 4dff446` se conservó en el commit local `e8e7a9b`. Sobre esa base, `acciones.ts` ya distingue un problema de carga/localización de biblioteca de una diferencia de huella, y no prescribe rerutear todos los `shorting_items`. Son explicaciones de evidencia; no eliminan ningún hallazgo ni aplican cambios CAD.

El hueco 5 incorpora la evaluación derivada después de verificar hashes y reportes mediante `leerEvaluacion`. El paquete del agente incluye severidades originales y resumen completo aunque seleccione sólo 40 hallazgos. La proyección mantiene `decisionFuncional: no_evaluada`, mediciones y criterios resueltos desconocidos como `null`, y separa los parámetros declarados de cualquier valor medido. No contiene CAD, bloques setup/dru ni reportes crudos. Limita los parámetros a 24, declara cuántos omitió y aporta la fuente/hash del registro y la ruta API completa.

La comprobación real del paquete de la cámara final con un objetivo de 1.200 caracteres produjo **41.843 bytes en Testear y 48.391 en Modificar**, por debajo de 64 KiB; conservó sus 40 hallazgos seleccionados, los totales completos y la identidad de operaciones disponibles. Evidencia en el worktree de integración: `.pcbqa-state/validacion-criterios-20261206/paquete-real-{testear,modificar}.json`. No se llamó a un modelo para esta comprobación.

Durante la integración se comprobó también una incompatibilidad del CLI Claude 2.1.197: `--permission-prompts` no existe; se reemplazó por `--permission-mode dontAsk`, manteniendo herramientas vacías, MCP estricto y modo seguro. Su array JSON de eventos requiere extraer un único resultado final, con rechazo de salidas ambiguas. Una prueba real de diagnóstico, seleccionando Claude sólo en ese proceso y sin PCB, llegó al error auténtico «Not logged in · Please run /login». No se presenta como conexión verificada ni se cambia el proveedor predeterminado **VibeProxy · gpt-6.1-sol · high**. La autenticación de esa alternativa sigue pendiente; no se inició sesión ni se reutilizaron sesiones del usuario.
