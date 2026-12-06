# Contrato de datos PCB QA (`pcbqa.v1`)

La definición que manda es [`packages/contracts/src/pcbqa.ts`](../../packages/contracts/src/pcbqa.ts). Este documento explica las reglas que el tipo no puede expresar. Los ejemplos están en [`pcbqa/examples/`](../../pcbqa/examples/) y son datos escritos a mano: llevan `isSampleData: true` y versión de motor `SAMPLE`.

Para usarlo:

```ts
import { PcbQaRun, PCBQA_ROUTES } from "@t3tools/contracts/pcbqa";
import { pcbQaExamples } from "@t3tools/contracts/pcbqa-examples";
```

## RUN: una comprobación de una revisión

| Campo                                                   | Regla                                                                                                                                                |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runId`                                                 | Único por ejecución.                                                                                                                                 |
| `projectId`, `revisionId`                               | Un proyecto agrupa sus revisiones (A, B, …). Solo se comparan runs del mismo proyecto.                                                               |
| `checkType`                                             | `pcb_drc` (P0) o `sch_erc` (P1). Un solo motor; las categorías de reglas no cuentan como motores distintos.                                          |
| `result`                                                | Ver la tabla de resultados.                                                                                                                          |
| `engine`                                                | `kicad-cli`, su versión real, los argumentos fijos que se ejecutaron, código de salida, si hubo timeout y duración.                                  |
| `inputs`                                                | Nombre, sha256 y tamaño de `.kicad_pcb`, `.kicad_pro`, `.kicad_dru` y esquemas. Nombres relativos a la carpeta de la corrida, nunca rutas absolutas. |
| `boardHash`                                             | sha256 del `.kicad_pcb`.                                                                                                                             |
| `rulesHash`                                             | sha256 de las fuentes de reglas (`.kicad_dru` y `.kicad_pro`). `null` si no se adjuntó ninguna.                                                      |
| `reports`                                               | El JSON original del motor se guarda byte a byte, con su hash.                                                                                       |
| `coverage.ruleCodesReported`                            | Códigos de regla que aparecen en el reporte. Que un código no aparezca no prueba que se haya comprobado.                                             |
| `coverage.ignoredChecks`, `coverage.includedSeverities` | Copia de `ignored_checks` e `included_severities` del reporte: reglas que el motor no revisó y severidades que incluyó.                              |
| `coverage.notChecked`                                   | Lo que esta corrida no establece. La interfaz lo muestra siempre.                                                                                    |
| `isSampleData`                                          | `true` en datos de ejemplo o sembrados. La interfaz los rotula.                                                                                      |

### Resultados

| `result`       | Cuándo                                                                                                                                      | Nunca significa        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `no_findings`  | El motor terminó con código 0 y el reporte existe y se pudo leer.                                                                           | Que la placa funcione. |
| `findings`     | Código 5 con `--exit-code-violations`. Es un resultado, no un error de ejecución. Las advertencias también producen 5.                      |                        |
| `tool_error`   | No se encontró el motor, no arrancó, timeout, otro código de salida, reporte ausente o ilegible, o entrada inválida. `toolError` dice cuál. | Aprobado.              |
| `not_executed` | La comprobación no se intentó (por ejemplo ERC sin esquema). `notExecutedReason` dice por qué.                                              | Aprobado.              |

## HALLAZGO

| Campo                             | Regla                                                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `ruleCode`                        | El `type` del reporte de KiCad, sin traducir (`clearance`, `track_width`, …).                                         |
| `severity` / `engineSeverity`     | Severidad normalizada y la palabra exacta del motor.                                                                  |
| `message`                         | La descripción del motor. La explicación de la IA va aparte y debe citarla.                                           |
| `items`, `location`, `references` | Solo lo que el reporte trae. Si no hay coordenadas o referencias, quedan en `null` o vacías; no se inventan.          |
| `evidence`                        | Nombre del reporte, puntero JSON al fragmento (`/violations/0`) y el fragmento original intacto.                      |
| `proposal`                        | Sugerencia revisable. `requiresHumanApproval` es siempre `true`. Nunca propone relajar, excluir o saltarse una regla. |
| `verification`                    | Estado tras medir una revisión posterior. Parte en `pending`.                                                         |

### Huella (`fingerprint`)

Identifica el mismo hallazgo entre revisiones sin usar coordenadas:

```
sha256( ruleCode + "\n" + identidades de los items, ordenadas y unidas con "\n" )
```

La implementa `pcbQaFindingFingerprint` en `apps/server/src/pcbqa/compareFingerprint.ts`; el normalizador la llama y no la reescribe. La identidad de un item es su `uuid`. Si el reporte no trae `uuid`, se usa su descripción sin los valores numéricos.

La descripción no entra en la huella cuando hay `uuid`: el motor la escribe en el idioma del sistema. La salida real que respalda estas reglas está en [`pcbqa/examples/kicad-10.0.8-sonda/`](../../pcbqa/examples/kicad-10.0.8-sonda/).

## Comparación A → B

Primero se decide si las corridas son comparables. No lo son, y todos los items quedan `not_comparable`, cuando:

- `rulesHash` difiere, o una corrida trae reglas y la otra no (`rules_changed`);
- ninguna adjuntó reglas y la versión del motor cambió, porque las reglas por defecto solo se dan por iguales dentro de una misma versión (`rules_unknown`);
- `checkType` o `projectId` difieren;
- alguna corrida terminó en `tool_error` o `not_executed`.

Con reglas adjuntas e iguales, un cambio en la versión del motor se informa en `engineVersionChanged` y no bloquea la comparación.

Si son comparables, cada hallazgo queda en uno de estos estados:

| Estado          | Condición                                                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `still_present` | La misma huella aparece en B, en la misma posición.                                                                                                                                   |
| `moved`         | La misma huella aparece en B en otra posición; o desaparece de A pero B trae un hallazgo nuevo con el mismo `ruleCode` sobre las mismas referencias o redes. No cuenta como resuelto. |
| `excluded`      | Ya no se reporta como infracción porque en B está excluido o ignorado. No cuenta como resuelto.                                                                                       |
| `resolved`      | La huella no aparece en B y no aplica ninguno de los casos anteriores.                                                                                                                |
| `new`           | Solo aparece en B.                                                                                                                                                                    |

Solo `resolved` se muestra como corregido, y siempre junto a los `new` de la misma comparación.

La comparación está en `comparePcbQaRuns` (`apps/server/src/pcbqa/compare.ts`) y sus pruebas corren sobre los reportes reales de la sonda. `withVerification` escribe el estado verificado en los hallazgos de la revisión A.

## API

Todas las rutas cuelgan de `/api/pcbqa` (constantes en `PCBQA_ROUTES`). En desarrollo, la web ya reenvía `/api/*` al servidor. Cada ruta exige la sesión de la app (`requireSession` en `apps/server/src/pcbqa/http.ts`).

| Ruta                               | Estado   | Respuesta                          |
| ---------------------------------- | -------- | ---------------------------------- |
| `GET /api/pcbqa/examples`          | Funciona | `PcbQaExamples` (datos de ejemplo) |
| `GET /api/pcbqa/health`            | PCBQA-E1 | `PcbQaHealth`                      |
| `POST /api/pcbqa/runs`             | PCBQA-E2 | `PcbQaRun`                         |
| `GET /api/pcbqa/runs`              | PCBQA-E2 | `PcbQaRun[]`                       |
| `GET /api/pcbqa/run?id=`           | PCBQA-E2 | `PcbQaRun`                         |
| `GET /api/pcbqa/report?run=&name=` | PCBQA-E2 | El archivo original                |
| `POST /api/pcbqa/comparisons`      | PCBQA-C2 | `PcbQaComparison`                  |

## Aislamiento

- Cada corrida copia sus entradas a una carpeta propia bajo el directorio de estado del servidor (`<stateDir>/pcbqa/<runId>/`). Los archivos fuente no se modifican.
- `kicad-cli` se ejecuta con argumentos fijos y un límite de tiempo. Los nombres de archivo que sube el usuario no llegan a la línea de comandos.
- El modelo recibe solo la evidencia mínima del hallazgo. No recibe credenciales ni el diseño completo. Para la demo se usan fixtures propias; no se suben diseños a proveedores.

## Cambios al contrato

Los propone cualquiera en un PR que toque `packages/contracts/src/pcbqa.ts`, los ejemplos y este documento a la vez. Lo integra el coordinador después de avisar en la tarea madre.
