# 01 · Reglas universales

**Respuesta corta:** sí hay reglas imperativas para todas las placas y todas las funcionalidades. Son las de este archivo, y ninguna cambia según la prueba. Lo que cambia por prueba (entradas, motor, códigos de salida, límites) está en [02-reglas-por-prueba.md](02-reglas-por-prueba.md). **Ninguna regla de 02 puede contradecir una regla de este archivo.** Si una prueba necesita romper una regla universal, eso se decide con una persona antes de hacerlo.

Cada regla tiene un ID (`RU-n`) para citarla en tickets, PR y evals.

## Resultados

| ID | Regla |
|---|---|
| **RU-1** | **El motor decide el resultado.** La IA explica y propone. Nunca declara que una placa pasa. |
| **RU-2** | **Ausencia de hallazgos no es aprobación.** `no_findings` significa solo «el motor terminó con código 0, el reporte existe y no trae entradas». Nunca significa «la placa funciona». |
| **RU-3** | **`tool_error` y `not_executed` nunca se muestran como aprobado.** Una comprobación que no corrió o falló se muestra con su motivo (`toolError` o `notExecutedReason`). |

## Entradas y archivos originales

| ID | Regla |
|---|---|
| **RU-4** | **El original no se modifica.** Los archivos del usuario se copian a una carpeta propia por corrida (`<stateDir>/pcbqa/runs/<runId>/`). Los hashes se calculan **antes** de ejecutar, porque el motor escribe archivos junto a la placa (por ejemplo `.kicad_prl`). |
| **RU-5** | **El nombre del usuario no llega a la línea de comandos.** El servidor renombra las entradas a nombres fijos (`board.kicad_pcb`, `board.kicad_pro`, `board.kicad_dru`). Las rutas se guardan relativas a la carpeta de la corrida, nunca absolutas. |
| **RU-6** | **Una variante es una revisión nueva con su propio hash.** Crear una variante nunca cambia el hash de la revisión de origen. |

## Ejecución del motor

| ID | Regla |
|---|---|
| **RU-7** | **Sin shell.** El motor se lanza con argumentos fijos y sin interpretación de shell. |
| **RU-8** | **Límites obligatorios.** Todo proceso tiene límite de tiempo y de salida. Un corte por tiempo es `tool_error` / `timeout`. |
| **RU-9** | **Entorno fijo.** El proceso no hereda el entorno del servidor, que puede tener credenciales. Recibe una lista fija de variables. |
| **RU-10** | **Un adaptador por motor.** La complejidad del motor queda en su adaptador. El orquestador y la IA no leen formatos crudos. |
| **RU-11** | **Versión fijada y registrada.** Cada corrida guarda la versión exacta del motor (`kicad-cli version`). Un cambio de versión se informa como `engineVersionChanged`. |
| **RU-12** | **Si el motor no entrega el registro completo, no entra.** Una herramienta que no da versión, reporte original, argumentos y alcance no se integra. |

## Registro de cada corrida

| ID | Regla |
|---|---|
| **RU-13** | **Cada corrida guarda:** motor y versión, argumentos, código de salida, si hubo timeout, duración, nombre y sha256 de cada entrada, `boardHash`, `rulesHash`, el reporte original **byte a byte** con su hash, la cobertura y `notChecked`. |
| **RU-14** | **Cobertura declarada.** Que un código de regla no aparezca en el reporte **no prueba** que se haya comprobado. El alcance se copia de `ignored_checks` e `included_severities`. |
| **RU-15** | **Lo no comprobado se muestra siempre.** La interfaz muestra `coverage.notChecked` en cada corrida. Ninguna pantalla puede implicar más de lo que el motor estableció. |
| **RU-16** | **Datos de ejemplo se rotulan.** Todo dato de ejemplo o sembrado lleva `isSampleData: true` y la interfaz lo marca. |

## Reglas de diseño (rulesHash)

| ID | Regla |
|---|---|
| **RU-17** | **Las reglas se congelan por corrida.** Cambiar, relajar o excluir una regla cambia `rulesHash`. La comparación queda `rules_changed`. **Eso nunca cuenta como mejora.** |
| **RU-18** | **Solo se comparan corridas comparables.** Mismo `projectId`, mismo `checkType`, mismo `rulesHash` (o ambas sin reglas dentro de la misma versión del motor), y ambas completadas (`findings` o `no_findings`). |
| **RU-19** | **Las exclusiones son hallazgos aceptados, no reglas.** `drc_exclusions` queda fuera del `rulesHash`, pero los hallazgos excluidos siguen en el reporte como `excluded: true` y nunca cuentan como `resolved`. |

## Hallazgos y propuestas

| ID | Regla |
|---|---|
| **RU-20** | **Solo `resolved` cuenta como corregido**, y siempre se muestra junto a los `new` de la misma comparación. `moved` y `excluded` no son corrección. |
| **RU-21** | **La explicación de la IA cita el motor.** Debe citar el código de regla, el mensaje exacto del motor y el puntero de evidencia (`/violations/0`). No puede agregar números, coordenadas ni referencias que no estén en el reporte. |
| **RU-22** | **Ninguna propuesta se aplica sin aprobación humana.** `requiresHumanApproval` es siempre `true`. |
| **RU-23** | **Nunca se propone relajar, excluir ni saltarse una regla.** Si el cambio obvio viola otra regla, el agente lo reporta. No cambia reglas para que pase. |
| **RU-24** | **Una cifra sin fuente no se presenta.** Cada métrica cita su fuente (reporte, cálculo o dato del fabricante). Sin fuente sale como **«no medido»**, nunca como cero. |
| **RU-25** | **No hay cero inventado.** Una tolerancia, un dato eléctrico o una temperatura que no está en los archivos no se inventa. Si falta, la comprobación queda `not_executed`. |

## Alcance: lo que no es certificación

| ID | Regla |
|---|---|
| **RU-26** | **Un DRC aprobado no valida la placa.** No es validación funcional, simulación ni certificación. Así está escrito en `PCBQA_DRC_NOT_CHECKED`. |
| **RU-27** | **Pruebas de pre-cumplimiento y de laboratorio se etiquetan.** 🟡 = pre-compliance (heurística o motor sin validación formal). 🔬 = requiere laboratorio. Las 🔬 se listan como **pendientes** y no se simulan. |
| **RU-28** | **Sin afirmaciones de cumplimiento normativo.** Ante «cumple CE / FCC / UL / IEC completa», la respuesta es que requiere laboratorio o revisión de la norma. |

## Datos y privacidad

| ID | Regla |
|---|---|
| **RU-29** | **Solo diseños propios, no confidenciales y de baja tensión** en `pcbqa/fixtures/`. No se guardan diseños de clientes. |
| **RU-30** | **No se suben diseños a proveedores.** La demo usa fixtures propias. |
| **RU-31** | **El modelo recibe la mínima evidencia.** Ni credenciales, ni el diseño completo. |
| **RU-32** | **Sin datos de clientes en evals.** Los casos usan fuentes propias. Cada fixture capturada se lee completa antes de commitear. |

## Cambios de contrato

| ID | Regla |
|---|---|
| **RU-33** | **Un cambio de contrato es un PR que toca tres cosas a la vez:** `packages/contracts/src/pcbqa.ts`, los ejemplos en `pcbqa/examples/` y `docs/pcbqa/CONTRACT.md`. Lo integra el coordinador después de avisar en la tarea madre. |
| **RU-34** | **Agregar un motor exige ampliar `checkType`** en ese mismo tipo de PR. Antes de agregar motores hay que decidir si el registro sigue siendo uno solo o se separa por familia de prueba. |

## Proceso de avance

| ID | Regla |
|---|---|
| **RU-35** | **Un ticket se cierra cuando pasa su criterio de aceptación**, no cuando el código está escrito. |
| **RU-36** | **Una aceptación se demuestra con evidencia guardada** en `pcbqa/evidence/` o con una corrida reproducible. |
| **RU-37** | **Ninguna cifra entra al guion de la demo sin su medición y su evidencia.** El guion no menciona certificación, validación funcional ni ahorro sin medir. |
| **RU-38** | **Aprobación humana antes de gastar o publicar.** Nada se compra, despliega, publica ni se fusiona a `main` sin el coordinador. |
