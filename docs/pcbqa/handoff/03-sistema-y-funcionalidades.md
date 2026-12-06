# 03 · Sistema y funcionalidades

## 3.1 El bucle que el sistema debe permitir

| Paso | Qué ocurre | Estado |
|---|---|---|
| 0. Subir | Luis (quien diseña la placa) sube su `.kicad_pcb` y opcionalmente `.kicad_pro` y `.kicad_dru`. Sin instalar nada. | Contrato hecho; ruta pendiente (E2) |
| 1. Ver | Se ejecuta el DRC real y se normaliza el resultado | Pendiente (E1, E2) |
| 2. Explicar | El hallazgo se muestra con el mensaje del motor y su evidencia | Pendiente (F3, A3) |
| 3. Proponer | El agente propone un cambio citando el hallazgo | Pendiente (P2-7) |
| 4. Copiar y medir | El cambio se aplica a una **copia** y se vuelve a medir | Pendiente (IT-2) |
| 5. Medir eficiencia | Área, capas, pistas, vías y márgenes, cada una con fuente | Pendiente (IT-3, CA-1 a CA-3) |
| 6. Comparar | Estado de cada hallazgo y delta de cada métrica entre revisiones | Hecho para hallazgos (`comparePcbQaRuns`); métricas pendientes (IT-4) |
| 7. Decidir | La persona elige la variante. El sistema solo informa. | Pendiente (IT-5, IT-6) |

Sin el paso 5, el sistema solo sabe qué está mal. Con el paso 5, sabe si una variante es mejor.

## 3.2 Piezas del sistema

| Pieza | Ruta | Rol | Dueño (carril) |
|---|---|---|---|
| Contrato de datos | `packages/contracts/src/pcbqa.ts` | Tipos, constantes, rutas, límites de subida | Arquitectura (Caldera) |
| Ejemplos | `packages/contracts/src/pcbqaExamples.ts`, `pcbqa/examples/` | Datos escritos a mano y sonda real | Arquitectura (Caldera) |
| Comparación | `apps/server/src/pcbqa/compare.ts`, `compareFingerprint.ts` | Huella de hallazgos y estados A → B | Arquitectura (Caldera) |
| Rutas HTTP | `apps/server/src/pcbqa/http.ts` | Montadas en `server.ts` vía `PcbQaHttp.layer` | Full stack (Hitschfeld) |
| Ejecutor de `kicad-cli` | `apps/server/src/pcbqa/` (por crear) + `ProcessRunner` | Argumentos fijos, carpeta por corrida, límites | Full stack (Hitschfeld) |
| Panel web | `apps/web/src/components/pcbqa/PcbQaPage.tsx`, `api.ts`, ruta `apps/web/src/routes/_chat.pcbqa.tsx` | Vistas: carga, ejecución, hallazgo, comparación A/B | UX/UI (Guayllán) |
| Fixtures | `pcbqa/fixtures/<nombre>/` | Placa A con infracción, B corregida | Requisitos (Fiora) |
| Evidencia | `pcbqa/evidence/<nombre>/` | Salida real de cada corrida | Requisitos (Fiora) |
| Evals de la IA | `evals/pcbqa-iteracion/` (por crear) | Calificación de EV-1 a EV-5 y C-1 | Requisitos (Fiora) |
| Herramientas MCP | Servidor MCP de T3 (C4, por crear) | `pcbqa_list_runs`, `pcbqa_get_run`, `pcbqa_compare_runs` | Arquitectura (Caldera) |
| Script de ejemplos | `scripts/pcbqa-write-examples.ts` | Regenera los ejemplos | Arquitectura (Caldera) |

## 3.3 Rutas HTTP (`/api/pcbqa`)

Todas las rutas cuelgan de `/api/pcbqa`. Cada una exige la sesión de la app mediante `requireSession`. Sin sesión: `401`.

| Ruta | Método | Respuesta | Estado al corte |
|---|---|---|---|
| `/examples` | GET | `PcbQaExamples` (siempre con `isSampleData: true`) | **Funciona** |
| `/health` | GET | `PcbQaHealth`: versión del contrato y si `kicad-cli` existe | Pendiente (E1) |
| `/runs` | POST | Sube revisión, ejecuta, responde `201` con `PcbQaRun` | Pendiente (E2) |
| `/runs` | GET | Lista de `PcbQaRun` | Pendiente (E2) |
| `/run?id=` | GET | Un `PcbQaRun` | Pendiente (E2) |
| `/report?run=&name=` | GET | El archivo original, byte a byte | Pendiente (E2) |
| `/comparisons` | POST `{ baseRunId, headRunId }` | `PcbQaComparison` | Pendiente (espera el almacén de E2) |

Las rutas nuevas se agregan en `http.ts` y se suman a `Layer.mergeAll(...)`. No se toca `server.ts`.

### Subida (`POST /api/pcbqa/runs`)

`multipart/form-data`:

| Campo | Tipo | Regla |
|---|---|---|
| `board` | Archivo | Obligatorio. `.kicad_pcb`, hasta 25 MB |
| `project` | Archivo | Opcional. `.kicad_pro`, hasta 2 MB |
| `rules` | Archivo | Opcional. `.kicad_dru`, hasta 1 MB |
| `projectId` | Texto | Obligatorio. Patrón `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$` |
| `revisionId` | Texto | Obligatorio. Mismo patrón. Por ejemplo `A`, `B` |
| `revisionLabel` | Texto | Opcional. Hasta 120 caracteres. Si falta, usa `revisionId` |

- `400` si falta un campo obligatorio o un ID no cumple el patrón. No se ejecuta nada.
- `413` si un archivo supera su límite. No se ejecuta nada.
- `201` aunque el resultado sea `tool_error`. Esa corrida **también queda registrada**.

## 3.4 Ciclo de una corrida

1. Validar campos y tamaños (400 / 413 si falla).
2. Crear carpeta `<stateDir>/pcbqa/runs/<runId>/`.
3. Copiar entradas a `board.kicad_pcb`, `board.kicad_pro`, `board.kicad_dru`.
4. Calcular sha256 de cada entrada **antes** de ejecutar.
5. Calcular `rulesHash` (receta en [02](02-reglas-por-prueba.md#21-drc-reglas-de-diseño-de-placa)).
6. Ejecutar `kicad-cli` con argumentos fijos, sin shell, con timeout y límite de salida, en entorno fijo.
7. Leer el código de salida y el reporte. Traducir a `result` según la tabla de 2.1.
8. Normalizar cada violación a `PcbQaFinding`. Guardar el reporte original byte a byte con su hash.
9. Guardar `PcbQaRun`.

Comparaciones: `<stateDir>/pcbqa/comparisons/<comparisonId>.json`.

## 3.5 Estructura del hallazgo (`PcbQaFinding`)

| Campo | Regla |
|---|---|
| `findingId` | Único dentro de la corrida, por ejemplo `violations/0` |
| `fingerprint` | Identidad estable entre revisiones (ver 3.6) |
| `section` | `violations`, `unconnected_items`, `schematic_parity` o `erc` |
| `ruleCode` | El `type` del reporte de KiCad, sin traducir (`clearance`, `track_width`, …) |
| `severity` / `engineSeverity` | Severidad normalizada y la palabra exacta del motor |
| `message` | Descripción del motor. La explicación de la IA va aparte y debe citarla |
| `items`, `location`, `references` | Solo lo que el reporte trae. Si no hay, queda `null` o vacío. **No se inventan.** |
| `excluded` | `true` si el motor marca el hallazgo como excluido |
| `evidence` | Nombre del reporte, puntero JSON (`/violations/0`) y fragmento original intacto |
| `proposal` | Sugerencia revisable. `requiresHumanApproval: true` siempre |
| `verification` | `pending`, `resolved`, `still_present`, `moved`, `excluded` o `not_comparable` |

## 3.6 Huella (`fingerprint`)

```
sha256( ruleCode + "\n" + identidades de los items, ordenadas y unidas con "\n" )
```

- La identidad de un item es su `uuid`.
- Si el reporte no trae `uuid`, se usa la descripción **sin valores numéricos**.
- La descripción **no entra** cuando hay `uuid`, porque el motor la escribe en el idioma del sistema.
- Implementación: `pcbQaFindingFingerprint` en `apps/server/src/pcbqa/compareFingerprint.ts`. El normalizador la llama y no la reescribe.

## 3.7 Comparación A → B

### Paso 1: ¿son comparables?

No lo son, y todos los items quedan `not_comparable`, si:

| Motivo (`notComparableReasons`) | Cuándo |
|---|---|
| `rules_changed` | `rulesHash` difiere, o una corrida trae reglas y la otra no |
| `rules_unknown` | Ninguna trae reglas y la versión del motor cambió |
| `check_type_differs` | `checkType` difiere |
| `project_differs` | `projectId` difiere |
| `base_run_not_completed` | A terminó en `tool_error` o `not_executed` |
| `head_run_not_completed` | B terminó en `tool_error` o `not_executed` |

Con reglas adjuntas e iguales, un cambio de versión del motor se informa en `engineVersionChanged` y **no** bloquea la comparación.

### Paso 2: estados de cada hallazgo

Orden de emparejamiento (cada pasada ve solo lo que dejó la anterior):

1. **`still_present`:** misma huella y misma posición en B.
2. **`moved`:** misma huella en B, otra posición.
3. **`excluded`:** la huella aparece en B excluida.
4. **`moved`:** mismo `ruleCode` y comparte alguna referencia o red (un objeto redibujado recibe nuevo `uuid`).
5. **`resolved`:** lo que quedó de A sin pareja en B.
6. **`new`:** lo que quedó de B sin pareja en A.

Reglas de lectura:

- **Solo `resolved` se muestra como corregido**, y siempre junto a los `new`.
- `moved` y `excluded` **no son corrección**.
- Los hallazgos excluidos de A no entran al emparejamiento.

`withVerification` escribe el estado verificado en los hallazgos de A, con `verifiedByRunId` = B.

## 3.8 Seguridad y aislamiento

| Control | Estado |
|---|---|
| Sesión obligatoria en cada ruta | Hecho (`requireSession`) |
| `kicad-cli` sin shell, argumentos fijos, timeout y límite de salida | Diseñado; implementación en E1 |
| Entorno fijo, sin credenciales del servidor | Diseñado; implementación en E1 |
| Copia de entradas, fuentes sin modificar | Diseñado; implementación en E1 |
| Nombres de archivo del usuario fuera de la línea de comandos | Diseñado (nombres fijos) |
| Aislamiento de red del proceso | **Pendiente.** Fase 2 (P2-8): `sandbox-exec` en macOS, espacio de red propio en Linux. Hoy no hay aislamiento de red a nivel de sistema operativo. |
| Modelo sin credenciales ni diseño completo | Regla (RU-31); se implementa con el servicio de IA |

## 3.9 Qué existe al corte

| Elemento | Estado |
|---|---|
| Contrato `pcbqa.v1` con pruebas (`pcbqa.test.ts`) | Hecho |
| Ejemplos: `run-a-findings`, `run-b-no-findings`, `run-erc-not-executed`, `run-tool-error`, `comparison-a-b` | Hecho (datos de ejemplo, `isSampleData: true`) |
| Sonda real de `kicad-cli` 10.0.8 (A, B, `invalido`) | Hecho (macOS arm64) |
| Comparación A → B con pruebas sobre la sonda (`compare.test.ts`) | Hecho |
| Ruta `GET /examples` con sesión | Hecho. Sin sesión responde `401` |
| Ruta `/pcbqa` y enlace «PCB QA» en la barra lateral | Montados |
| Componentes del panel (`PcbQaPage`, `api.ts`) | En progreso (A2) |
| Fixture A/B de la demo | **No existe** (F2 en curso) |
| Rúbrica (`docs/pcbqa/RUBRIC.md`), `EVALUATION.md`, `CLAIMS.md` | **No existen** (F1, F3) |
| Carpetas `docs/pcbqa/design/` y `docs/pcbqa/demo/` | **No existen** |

### Datos de la sonda (lo que enseña el motor real)

| Carpeta | Entrada | Código | Resultado |
|---|---|---|---|
| `A/` | Pistas SIG_A y SIG_B a 0,10 mm | 5 | 1 `clearance` (error) y 2 `track_dangling` (warning) |
| `B/` | SIG_B movida a 1 mm de SIG_A | 5 | 2 `track_dangling`; el `clearance` ya no aparece |
| `invalido/` | Texto que no es una placa | 3 | Sin reporte; `stderr.txt`: «Failed to load board…» |

Lecciones de la sonda:

- **El código 5 también sale con advertencias.** B corrige la separación y aun así da 5.
- **Las descripciones vienen en el idioma del sistema** («Infracción de margen», «Pista [SIG_A]…»). `type`, `severity`, `uuid` y `pos` no cambian con el idioma.
- **El `uuid` se conserva entre revisiones.** La `track_dangling` de SIG_B aparece en A y en B con el mismo `uuid` y otra posición. Es el caso `moved`.
- **El reporte declara lo que no revisó** (`ignored_checks`, `included_severities`). Va a `coverage`.
- **El motor escribe junto a la placa** (`placa.kicad_prl`). Por eso las entradas se copian.
- **`date` no trae zona horaria.** La fecha del RUN la pone el servidor.
- **La sonda corrió en macOS con KiCad 10.0.8.** El equipo desarrolla en Windows. La versión y la ruta de `kicad-cli` en Windows no están verificadas.

## 3.10 Herramientas del agente (planeadas)

El agente recibe las herramientas como **servicios del servidor**, no como lógica dentro del prompt. Así las evals prueban lo que el agente realmente puede hacer.

| Herramienta | Uso | Ticket |
|---|---|---|
| `pcbqa_list_runs` | Listar corridas | C4 |
| `pcbqa_get_run` | Leer una corrida | C4 |
| `pcbqa_compare_runs` | Comparar A → B | C4 |
| `pcbqa_run_drc_on_copy` | Copiar, aplicar cambio, medir con DRC | IT-2 |

Regla: en el chat, la explicación va separada del resultado de la herramienta.

## Archivos a migrar

Para que el repo nuevo funcione, copiar desde `hardby` (commit `efc5abf`):

**Código**

- `packages/contracts/src/pcbqa.ts`
- `packages/contracts/src/pcbqa.test.ts`
- `packages/contracts/src/pcbqaExamples.ts`
- `packages/contracts/package.json` (exports `./pcbqa` y `./pcbqa-examples`)
- `apps/server/src/pcbqa/compare.ts`
- `apps/server/src/pcbqa/compare.test.ts`
- `apps/server/src/pcbqa/compareFingerprint.ts`
- `apps/server/src/pcbqa/http.ts`
- `apps/web/src/components/pcbqa/PcbQaPage.tsx`
- `apps/web/src/components/pcbqa/api.ts`
- `apps/web/src/routes/_chat.pcbqa.tsx`
- `scripts/pcbqa-write-examples.ts`

**Datos**

- `pcbqa/examples/` (completo, incluida `kicad-10.0.8-sonda/`)
- `pcbqa/fixtures/README.md`
- `pcbqa/evidence/README.md`

**Documentación**

- `docs/pcbqa/` (todos los archivos, incluidos los sin commit)
- `docs/backlog.md`

**Puntos de enganche** (solo el coordinador los toca en el repo nuevo):

- `apps/server/src/server.ts`: import y montaje de `PcbQaHttp.layer`
- `apps/web/src/components/sidebar/SidebarChrome.tsx`: enlace «PCB QA»
- `apps/web/src/routeTree.gen.ts`: se regenera al agregar `/pcbqa`
- `vite.config.ts`: el formateador ignora `pcbqa/`
- Quitar `knip` del hook de pre-commit (decisión del upstream en esta copia)
