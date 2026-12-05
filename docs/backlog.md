# Backlog de la plataforma

Respaldo local de Linear mientras el destino de Linear no esté confirmado. Las definiciones completas de los tickets del sprint están en [`docs/pcbqa/linear-plan.md`](pcbqa/linear-plan.md); aquí va su estado vivo, los checkpoints y las fases siguientes. Cada ticket tiene dueño, dependencia, entregable y criterio de aceptación. Un ticket se cierra cuando pasa su criterio, no cuando el código está escrito.

## Linear: bloqueado

- La sesión coordinadora no tiene el conector de Linear autorizado. No se puede leer ni escribir desde aquí.
- El 2026-12-05 (21:17) una sesión anterior creó en el workspace **Corruptpedia** el proyecto «PCB QA hackatón», la tarea madre COR-9 y sus 12 subtareas. La instrucción del proyecto es no usar Corruptpedia ni Praxon, así que esos issues no se usan. Falta que Benjamín Caldera confirme el workspace correcto y decida si se archivan o se mueven.
- Usuarios por verificar antes de asignar: Eduardo Hitschfeld, Amaro Guayllán y Benjamín Fiora. En GitHub se invitó a `eduardoh89`, `amarupaillan` y `benjvfigueroa-bit` (2026-12-05, 21:04; pendientes de aceptar). Que `benjvfigueroa-bit` sea Benjamín Fiora no está verificado.

## Sprint (fase 1): estado vivo

T0 sábado 2026-12-05 20:40, límite domingo 2026-12-06 10:40 (America/Santiago). Los carriles los ejecutan agentes desde la sesión coordinadora mientras las invitaciones siguen pendientes. Cuando un dueño entre, continúa desde su rama o su PR abierto; no abre una copia paralela. Todo cambio entra a `main` por PR, con pruebas y revisión cruzada registradas sobre el commit.

| Ticket | Dueño      | Ejecuta                                      | Rama               | Estado    | Siguiente                                |
| ------ | ---------- | -------------------------------------------- | ------------------ | --------- | ---------------------------------------- |
| C1     | Caldera    | Sesión coordinadora (Claude Opus 5.5, max)   | `main` (`cd3dfc6`) | Hecho     | Que los otros tres acepten la invitación |
| E1, E2 | Hitschfeld | Codex `gpt-6.2-sol`, esfuerzo high, worktree | `pcbqa/e2-drc-api` | En curso  | PR y revisión cruzada de Claude          |
| A1, A2 | Guayllán   | Claude Opus 5.5, esfuerzo high, worktree     | `pcbqa/a2-panel`   | En curso  | PR, revisión de Codex y pasada visual    |
| F2     | Fiora      | Claude Opus 5.5, esfuerzo high, worktree     | `pcbqa/f2-fixture` | En curso  | PR y revisión de Codex                   |
| F1     | Fiora      | El mismo agente, después de F2               | `pcbqa/f1-rubrica` | Pendiente | Rúbrica                                  |
| C2     | Caldera    | Sesión coordinadora                          | —                  | Bloqueado | Espera E2, F2 y A2                       |
| C4     | Caldera    | Por asignar (P1)                             | —                  | Bloqueado | Espera E2                                |
| E3     | Hitschfeld | Por asignar (P1)                             | —                  | Bloqueado | Espera C2                                |
| A3     | Guayllán   | Por asignar                                  | —                  | Bloqueado | Espera C2                                |
| F3     | Fiora      | Por asignar                                  | —                  | Bloqueado | Espera C2                                |
| C3     | Caldera    | Sesión coordinadora                          | —                  | Bloqueado | Espera C2, A3 y F3                       |

### PCBQA-C4 · Herramientas MCP para el chat (nuevo, P1)

- **Dueño:** Benjamín Caldera · **Depende de:** PCBQA-E2
- **Entregable:** herramientas `pcbqa_list_runs`, `pcbqa_get_run` y `pcbqa_compare_runs` en el servidor MCP de T3, sobre el mismo `PcbQaService` que usa el panel.
- **Aceptación:** en un hilo de T3, el agente lista las corridas, explica el hallazgo de A citando el mensaje del motor y el puntero de evidencia, y compara A → B. La explicación queda en el chat, separada del resultado de la herramienta.

## Checkpoints

| Hora (Santiago) | Hito                                                                                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sáb 21:29       | Estado recuperado: C1 en `main`, comparación A → B integrada (PR #1), invitaciones pendientes, Linear sin acceso.                                                            |
| sáb 21:41       | Contrato fijado antes de dividir (`cd3dfc6`): comando con severidades explícitas y exclusiones, tabla de códigos de salida, `rulesHash`, subida. Carriles E, A y F lanzados. |

## Fase 2 · Producto PCB

Puerta de salida: desde un clon limpio, dos casos correctos y tres negativos reproducibles (archivo inválido, reporte ausente y esquema ausente).

| Ticket | Dueño      | Depende de       | Entregable                                                                                                                       | Aceptación                                                                                                                               |
| ------ | ---------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| P2-1   | Hitschfeld | C2               | Project y Revision como registros propios, con revisión de origen e historial.                                                   | Una revisión nueva queda ligada a su origen; el historial muestra cada corrida con su `boardHash` y `rulesHash`.                         |
| P2-2   | Guayllán   | P2-1             | Visor de placa (SVG exportado por `kicad-cli` de la misma revisión) con la ubicación del hallazgo.                               | El marcador cae en las coordenadas del reporte; el SVG y la corrida tienen el mismo `boardHash`.                                         |
| P2-3   | Guayllán   | P2-2             | Diferencias antes/después entre dos revisiones: geometría y hallazgos.                                                           | Se ve qué cambió en la placa junto al estado de cada hallazgo.                                                                           |
| P2-4   | Caldera    | C2               | Un hallazgo solo se marca corregido si la nueva revisión no trae hallazgos `new` bajo las mismas reglas.                         | Una corrección que introduce un hallazgo nuevo no se muestra como resuelta.                                                              |
| P2-5   | Hitschfeld | P2-1             | Reglas por proyecto: `.kicad_pro` y `.kicad_dru` guardados con el proyecto y reutilizados en cada corrida.                       | Dos corridas del mismo proyecto usan reglas con el mismo `rulesHash` sin volver a subirlas.                                              |
| P2-6   | Guayllán   | C2               | Exportación de informe (HTML o PDF) con corrida, evidencia, hashes y lo no comprobado.                                           | El informe se puede rastrear al reporte original por hash.                                                                               |
| P2-7   | Caldera    | P2-1, F1         | ChangeProposal propio: la IA cita el resultado del motor y propone un cambio que se aplica en una copia y produce otra revisión. | La revisión original no cambia (mismo hash); la nueva se mide y la propuesta queda ligada a ambas. Nada se aplica sin aprobación humana. |
| P2-8   | Hitschfeld | P2-1             | Aislamiento de red del ejecutor (`sandbox-exec` en macOS, espacio de red propio en Linux).                                       | Una corrida no puede abrir conexiones de red y el DRC de la fixture da el mismo resultado.                                               |
| P2-9   | Hitschfeld | E3               | ERC con el esquema completo y sus hojas, si no entró en el sprint.                                                               | Sin esquema, la corrida queda «no ejecutada»; con esquema, reporte real y hallazgos normalizados.                                        |
| P2-10  | Fiora      | P2-1, E3         | Simulación con ngspice solo con modelos compatibles, condiciones y pruebas explícitas.                                           | Sin modelos o condiciones, la simulación queda «no ejecutada»; nunca se infiere desde un DRC.                                            |
| P2-11  | Fiora      | Todo lo anterior | Prueba de la puerta de salida desde un clon limpio.                                                                              | Dos casos correctos y tres negativos (archivo inválido, reporte ausente, esquema ausente) reproducibles con un comando.                  |

## Fase 3 · Diseño y mecánica

Puerta de salida: un cambio pedido en el chat actualiza el artefacto editable, vuelve a probar encaje o reglas y deja trazabilidad. Un render por sí solo no pasa.

| Ticket | Dueño      | Depende de | Entregable                                                                                                                     | Aceptación                                                                                                    |
| ------ | ---------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| P3-1   | Fiora      | P2-1       | Especificación desde requisitos: medidas, unidades, material y tolerancias; el agente pregunta si falta algo crítico.          | Ninguna especificación sale con un dato crítico inventado; las preguntas quedan registradas con su respuesta. |
| P3-2   | Hitschfeld | P3-1       | Adaptador de FreeCAD sin interfaz (`freecadcmd`): plantillas paramétricas acotadas → archivo editable, STEP, plano y vista 3D. | El STEP, el plano y la vista 3D salen de la misma revisión del archivo editable, con su hash.                 |
| P3-3   | Hitschfeld | P2-7       | Cambios de placa desde el chat con KiCad, sobre una copia y desde plantillas acotadas.                                         | El cambio produce una revisión nueva, medida con DRC; la original no cambia.                                  |
| P3-4   | Hitschfeld | P3-2, P3-3 | Prueba de encaje entre la placa (STEP de KiCad) y la carcasa.                                                                  | Una interferencia real aparece como hallazgo con evidencia; la corrección la resuelve en una revisión nueva.  |
| P3-5   | Guayllán   | P3-2       | Visor 3D y de planos ligado a la revisión.                                                                                     | Cada vista muestra a qué revisión y hash pertenece.                                                           |

## Fase 4 · Fabricación y cotización

Puerta de salida: una estimación y una cotización en modo de prueba o con un archivo propio aprobado. Nunca se simula un cobro exitoso como si fuera real.

| Ticket | Dueño      | Depende de | Entregable                                                                                                                                   | Aceptación                                                                                            |
| ------ | ---------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| P4-1   | Hitschfeld | P2-1       | Paquete de fabricación por revisión con `kicad-cli`: Gerbers, perforación, posiciones, BOM, unidades, tolerancias, cantidad e instrucciones. | El paquete lleva el hash de la revisión y se regenera igual desde ella.                               |
| P4-2   | Caldera    | P4-1       | Quote en el contrato con tres estados separados: estimación, cotización de proveedor y pedido confirmado.                                    | Si cambia la revisión, la cotización anterior queda invalidada y se ve así.                           |
| P4-3   | Guayllán   | P4-1       | Camino manual: exportar el paquete y mostrar los pasos mientras no haya integración verificada.                                              | Una persona puede pedir la placa a mano con lo exportado.                                             |
| P4-4   | Caldera    | P4-2       | Integración con un proveedor, con aprobación humana antes de transferir archivos o gastar.                                                   | Cotización en modo de prueba o con un archivo propio aprobado; sin aprobación no sale ningún archivo. |

## Fase 5 · Adaptadores especializados

Fuera del camino crítico del MVP. Se pilotean cuando el flujo común esté estable. Cada disciplina tiene sus propios requisitos y pruebas.

| Ticket | Dueño      | Depende de     | Entregable                                                     | Aceptación                                                                                            |
| ------ | ---------- | -------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| P5-1   | Hitschfeld | Fase 2 estable | Piloto de simulación digital y síntesis con Verilator y Yosys. | Reportes reales del motor, con hash; nunca se declara un chip listo para fabricar por pasar pruebas.  |
| P5-2   | Hitschfeld | Fase 2 estable | Piloto BIM con IfcOpenShell: validación de modelos IFC.        | Hallazgos con evidencia del modelo; nunca se declara un plano listo para construir por pasar pruebas. |
