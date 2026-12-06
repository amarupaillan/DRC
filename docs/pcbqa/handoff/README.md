# PCB QA: paquete de traspaso

Este paquete reúne, en un solo lugar, las reglas, los procesos de testeo y el funcionamiento del sistema PCB QA, para empezar un repositorio nuevo sin depender del repo `hardby`.

Fecha de corte: **2026-12-05**, tras el commit `efc5abf` de `main` en `hardby` (rama con PCBQA-C1 y la comparación A → B integradas).

## Cómo leerlo

| Archivo | Responde |
|---|---|
| [01-reglas-universales.md](01-reglas-universales.md) | ¿Qué reglas aplican a **toda** comprobación, toda placa y toda funcionalidad? |
| [02-reglas-por-prueba.md](02-reglas-por-prueba.md) | ¿Qué reglas cambian según la prueba (DRC, ERC, cálculo, simulación, fabricación, IA)? |
| [03-sistema-y-funcionalidades.md](03-sistema-y-funcionalidades.md) | ¿Cómo funciona el sistema, qué existe hoy y qué falta? |
| [04-procesos-de-testeo.md](04-procesos-de-testeo.md) | ¿Cómo se prueba cada parte y cuándo se considera terminada? |
| [05-carriles-ramas-y-commits.md](05-carriles-ramas-y-commits.md) | ¿Quién toca qué, cómo se ramifica y cómo se integra? |
| [06-roadmap-hitos-y-tickets.md](06-roadmap-hitos-y-tickets.md) | ¿Para qué existe cada pieza, en qué orden y con qué criterio? |
| [07-decisiones-abiertas-y-discrepancias.md](07-decisiones-abiertas-y-discrepancias.md) | ¿Qué no está decidido y qué contradice a qué? |
| [08-reglas-de-construccion.md](08-reglas-de-construccion.md) | Resumen para construir: objetivo, bases, reglas por fase de testeo, funcionamiento del agente, carriles y decisiones abiertas (fecha 2026-12-06) |

## Propósito en una frase

**Desde el 2026-12-06:** una persona describe su producto y el sistema diseña la placa (componentes, conectores, esquema y layout), la verifica con motores reales, itera y propone mejoras medidas. Ver [`OBJETIVO-DISENO.md`](../OBJETIVO-DISENO.md).

Lo que describe este paquete es la etapa de verificación de ese flujo: un agente recibe un diseño de placa KiCad, lo mide con motores reales, explica lo que falla con evidencia, propone cambios revisables, los prueba en **copias** y compara cada revisión con métricas medidas. **Una persona decide** qué entra al diseño.

## Fuente de verdad

Si este paquete y el código o el contrato no coinciden, manda el código y el contrato:

1. `packages/contracts/src/pcbqa.ts`: tipos y constantes del contrato `pcbqa.v1`.
2. `docs/pcbqa/CONTRACT.md`: reglas que el tipo no puede expresar (huellas, códigos de salida, `rulesHash`).
3. `apps/server/src/pcbqa/compare.ts` y `compareFingerprint.ts`: la lógica de comparación.
4. `docs/pcbqa/OWNERSHIP.md`: propiedad de rutas y ramas.
5. `docs/pcbqa/linear-plan.md` y `docs/backlog.md`: tickets y estado.
6. El resto de `docs/pcbqa/` (ROADMAP, IA-TESTS, ARQUITECTURA-TESTS, PRESENTACION): intención y criterios.

## Estado del código al corte

| Parte | Estado |
|---|---|
| Contrato `pcbqa.v1` con pruebas y ejemplos | Hecho (C1) |
| Comparación A → B (`comparePcbQaRuns`) con pruebas sobre reportes reales | Hecho (PR #1) |
| Huella de hallazgos | Hecho |
| Sonda real de `kicad-cli` 10.0.8 | Hecho (carpeta `kicad-10.0.8-sonda`) |
| Ruta `GET /api/pcbqa/examples` | Hecho |
| Ruta `/pcbqa` del panel (componentes) | Montada, UI en progreso |
| Ejecutor de `kicad-cli` y rutas `health`, `runs`, `run`, `report` | **Pendiente** (E1, E2 en curso) |
| `POST /api/pcbqa/comparisons` | **Pendiente** (espera el almacén de E2) |
| Fixture A/B de la demo | **Pendiente** (F2 en curso; solo existe `pcbqa/fixtures/README.md`) |
| Rúbrica, evidencia de CLI de la fixture | **Pendiente** (F1, F2) |
| ERC (`sch_erc`) | **Pendiente** (E3, P1) |
| Evals de la IA (`evals/pcbqa-iteracion/`) | **Pendiente** (no existe) |

Nota: los archivos `ARQUITECTURA-TESTS.md`, `IA-TESTS.md`, `PRESENTACION.md`, `ROADMAP.md` y `mockup/` estaban **sin commit** en `hardby`. Este paquete los recoge como están.

## Migrar el código al repo nuevo

El paquete es documentación. Para que el repo nuevo funcione, hay que copiar también el código. Lista en la sección «Archivos a migrar» de [03-sistema-y-funcionalidades.md](03-sistema-y-funcionalidades.md#archivos-a-migrar). La base de código está fijada en el commit `167440c` (según `linear-plan.md`).
