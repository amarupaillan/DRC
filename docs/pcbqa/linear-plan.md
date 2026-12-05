# Plan del sprint PCB QA (para Linear)

> **Estado en Linear:** una sesión anterior creó estos tickets en el workspace Corruptpedia (COR-9 y 12 subtareas). Este proyecto no usa Corruptpedia, así que esos issues no cuentan. Falta que Benjamín Caldera confirme el workspace y el equipo. Hasta entonces este archivo define los tickets y [`docs/backlog.md`](../backlog.md) lleva su estado, los checkpoints y las fases siguientes.

## Tarea madre: PCBQA-0 · Hackatón PCB QA, 14 horas

|                               |                                                                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| T0                            | sábado 2026-12-05, 20:40 (America/Santiago)                                                                           |
| Límite T+14                   | domingo 2026-12-06, 10:40 (America/Santiago)                                                                          |
| Repositorio                   | https://github.com/itsbenjax/hardby (privado)                                                                         |
| Rama base                     | `main`                                                                                                                |
| Base de código                | T3 Code `167440c` (ver [`UPSTREAM.md`](../../UPSTREAM.md))                                                            |
| Contrato de datos             | `pcbqa.v1`: [`packages/contracts/src/pcbqa.ts`](../../packages/contracts/src/pcbqa.ts) y [`CONTRACT.md`](CONTRACT.md) |
| Propiedad de archivos y ramas | [`OWNERSHIP.md`](OWNERSHIP.md)                                                                                        |

**Objetivo.** Recibir un proyecto KiCad, correr comprobaciones reales, explicar los hallazgos con evidencia, proponer correcciones revisables y volver a medir una nueva revisión. El motor determina los resultados; la IA los explica.

**Definition of done.** Desde un arranque limpio, el jurado ve una infracción real de A, una explicación respaldada por el reporte, la misma prueba en B y el estado verificado de esa infracción. No se atribuye validación eléctrica funcional, simulación ni certificación a un DRC.

**Carriles.**

| Carril                             | Responsable        | Primer ticket |
| ---------------------------------- | ------------------ | ------------- |
| Arquitectura, integración y demo   | Benjamín Caldera   | PCBQA-C1      |
| Full stack, KiCad y API            | Eduardo Hitschfeld | PCBQA-E1      |
| UX/UI                              | Amaro Guayllán     | PCBQA-A1      |
| Requisitos, evaluación y evidencia | Benjamín Fiora     | PCBQA-F1      |

**Reloj.**

| Hito | Hora (Santiago) | Criterio                                                                                                             |
| ---- | --------------- | -------------------------------------------------------------------------------------------------------------------- |
| T+1  | sáb 21:40       | Repo, contrato y ejemplos listos para los otros tres                                                                 |
| T+2  | sáb 22:40       | Contrato acordado, fixture en curso, CLI real y UI con ejemplos                                                      |
| T+4  | dom 00:40       | Fixture A/B con evidencia                                                                                            |
| T+5  | dom 01:40       | JSON real por API y panel listo para conectarlo                                                                      |
| T+7  | dom 03:40       | Primera demo completa. Si falla: se recortan 3D, ERC, edición automática y asistentes extra; se mantiene el DRC real |
| T+10 | dom 06:40       | Prueba A/B repetible y revisión de falsos positivos                                                                  |
| T+12 | dom 08:40       | Funciones congeladas y ensayo                                                                                        |
| T+14 | dom 10:40       | Parar, reportar demo y backlog restante                                                                              |

**Cómo trabajamos.** Tomar el P0 desbloqueado del carril → en curso → implementar → probar → vincular commit o PR y evidencia → actualizar el ticket → siguiente. Comentario breve por paso: hecho / evidencia / bloqueo / siguiente. Sin publicar, comprar, desplegar ni hacer merge a `main` sin el coordinador.

## Tickets

Todos parten en estado **Pendiente**, salvo donde se indica.

### Benjamín Caldera · arquitectura, integración y demo

#### PCBQA-C1 · Repo, T3 local, contrato y arranque

- **Prioridad:** P0 · **Hora objetivo:** T+1 (sáb 21:40) · **Depende de:** nada
- **Estado real:** en curso; entregables ya en `main` (ver «Avance» al final)
- **Entregable:** repo privado verificado con el commit base fijado, T3 levantando en local, rutas y propiedad de archivos divididas, contrato RUN/HALLAZGO, README y comando de arranque.
- **Aceptación:** los otros tres pueden empezar con un ejemplo de JSON aunque el motor no esté listo.

#### PCBQA-C2 · Integrar carga → análisis → hallazgo → revisión B → comparación

- **Prioridad:** P0 · **Hora objetivo:** T+7 (dom 03:40) · **Depende de:** PCBQA-E2, PCBQA-F2, PCBQA-A2
- **Entregable:** camino completo conectado, incluida la comparación A → B (`POST /api/pcbqa/comparisons`).
- **Aceptación:** una ejecución completa desde el panel guarda las dos revisiones y sus reportes.

#### PCBQA-C3 · Congelar alcance, humo en la máquina de demo, guion y respaldo

- **Prioridad:** P0 · **Hora objetivo:** T+12 (dom 08:40); entrega y cierre a T+14 (dom 10:40) · **Depende de:** PCBQA-C2, PCBQA-A3, PCBQA-F3
- **Entregable:** alcance congelado, pruebas de humo en la máquina de demo, guion, demo local y respaldo con un video o reportes reales obtenidos antes.
- **Aceptación:** a T+14, entrega hecha y estados cerrados con links.

### Eduardo Hitschfeld · full stack, KiCad y API

#### PCBQA-E1 · Ejecutor local de `kicad-cli`

- **Prioridad:** P0 · **Hora objetivo:** T+2 (sáb 22:40) · **Depende de:** PCBQA-C1
- **Entregable:** verificar la versión instalada y agregar un ejecutor local con argumentos fijos, carpeta aislada por corrida, límite de ejecución y sin modificar las fuentes. Incluir `.kicad_pcb` y conservar `.kicad_pro` y `.kicad_dru` adjuntos si existen. `GET /api/pcbqa/health`.
- **Aceptación:** se genera un JSON real en CLI.
- **Dato de la sonda:** el motor deja un `.kicad_prl` junto a la placa y escribe las descripciones en el idioma del sistema; ver [`pcbqa/examples/kicad-10.0.8-sonda/`](../../pcbqa/examples/kicad-10.0.8-sonda/).

#### PCBQA-E2 · DRC por API, normalizado

- **Prioridad:** P0 · **Hora objetivo:** T+5 (dom 01:40) · **Depende de:** PCBQA-E1
- **Entregable:** ejecutar `kicad-cli pcb drc --format json --exit-code-violations -o drc.json placa.kicad_pcb`, normalizar al contrato y exponer por la API del proyecto (`runs`, `run`, `report`). Guardar el JSON original y la versión del CLI. Sembrar 3–5 categorías de reglas verificables del mismo motor cuando existan (separación, ancho, conexiones, borde, perforación) y registrar la cobertura real.
- **Aceptación:** 0 = sin infracciones reportadas; 5 = infracciones, no error de ejecución; fallo, timeout o reporte ausente van como error de herramienta y nunca como aprobado. Las categorías no se cuentan como motores separados.

#### PCBQA-E3 · ERC del esquema

- **Prioridad:** P1 · **Hora objetivo:** después de PCBQA-C2 · **Depende de:** PCBQA-C2
- **Entregable:** agregar `sch erc` con JSON cuando se incluya el esquema y sus hojas.
- **Aceptación:** si faltan, se marca «no ejecutado». Paridad placa/esquema y simulación quedan fuera salvo que P0 esté estable y el tiempo alcance.

### Amaro Guayllán · UX/UI

#### PCBQA-A1 · Diseño de las cuatro vistas

- **Prioridad:** P0 · **Hora objetivo:** T+2 (sáb 22:40) · **Depende de:** nada (usa los ejemplos de PCBQA-C1)
- **Entregable:** cuatro vistas o estados: carga, ejecución, hallazgo, comparación A/B.
- **Aceptación:** cada una muestra qué ocurrió, dónde, la evidencia, la sugerencia y qué no se comprobó.

#### PCBQA-A2 · Panel integrado en T3

- **Prioridad:** P0 · **Hora objetivo:** T+5 (dom 01:40) · **Depende de:** PCBQA-C1
- **Entregable:** panel en T3 (ruta `/pcbqa`, ya montada) o, si es bloqueante, una ruta web local mínima del mismo repo.
- **Aceptación:** la interfaz funciona con el contrato de datos de ejemplo, marca los datos de prueba como tales y cambia a la API real cuando esté lista.

#### PCBQA-A3 · Flujo de demo usable

- **Prioridad:** P0 · **Hora objetivo:** T+10 (dom 06:40) · **Depende de:** PCBQA-C2
- **Entregable:** flujo de demo con vacío, carga, fallo real, comparación y límites visibles.
- **Aceptación:** el flujo se recorre de punta a punta sin ayuda. La vista de la placa en SVG es P1; el visor 3D no bloquea.

### Benjamín Fiora · requisitos, evaluación y evidencia

#### PCBQA-F1 · Requisitos de evaluación y rúbrica

- **Prioridad:** P0 · **Hora objetivo:** T+2 (sáb 22:40) · **Depende de:** nada
- **Entregable:** definir qué necesita la IA para evaluar (revisión, reglas reales, objetivo del usuario, severidad, coordenadas o referencias disponibles, componentes, sugerencia, condición de éxito) y la rúbrica en `docs/pcbqa/RUBRIC.md`.
- **Aceptación:** la rúbrica prohíbe inventar tolerancias, sugerir saltarse reglas e inferir que la placa funciona.

#### PCBQA-F2 · Fixture A/B con evidencia

- **Prioridad:** P0 · **Hora objetivo:** T+4 (dom 00:40) · **Depende de:** coordina con PCBQA-E1
- **Entregable:** fixture propia, no confidencial y de baja tensión, con A y B del mismo proyecto y reglas fijas, en `pcbqa/fixtures/`. Evidencia de CLI y resultado esperado de ambas en `pcbqa/evidence/`.
- **Aceptación:** A tiene una infracción reproducible; B la corrige sin ocultarla ni relajar la regla.
- **Dato de la sonda:** `--exit-code-violations` devuelve 5 también con advertencias; para que B dé 0 no puede quedar ninguna otra infracción.

#### PCBQA-F3 · Validación y afirmaciones para el jurado

- **Prioridad:** P0 · **Hora objetivo:** T+10 (dom 06:40) · **Depende de:** PCBQA-C2
- **Entregable:** validar la explicación contra el reporte, verificar que la infracción desaparece y revisar si aparecen nuevas. Probar archivo inválido y caso sin esquema. `docs/pcbqa/CLAIMS.md`.
- **Aceptación:** queda documentado qué afirmaciones se pueden usar ante el jurado y cuáles requieren simulación o una prueba física.

## Dependencias

```
C1 ─┬─> E1 ──> E2 ─┐
    ├─> A2 ────────┼─> C2 ─┬─> A3 ─┐
    └─> (A1, F1)   │       ├─> F3 ─┼─> C3
        F2 ────────┘       └─> E3  │
        (F2 coordina con E1)       ┘
```

## Pendiente de acceso

- **Linear:** workspace y equipo por confirmar; conector sin autorizar en la sesión coordinadora. Los issues de Corruptpedia (COR-9) no se usan; ver [`docs/backlog.md`](../backlog.md).
- **GitHub:** invitaciones de escritura enviadas el 2026-12-05 a `eduardoh89`, `amarupaillan` y `benjvfigueroa-bit`, los mismos colaboradores del otro repo del equipo. Cada uno debe aceptarla en https://github.com/itsbenjax/hardby/invitations antes de clonar.

## Avance de PCBQA-C1

- Repo privado verificado; upstream importado en el commit `167440c`, sin CI ni material de referencia.
- T3 levanta en local (`pnpm dev`); `/api/pcbqa/examples` responde 401 sin sesión y 200 con sesión, también a través de la web.
- Contrato `pcbqa.v1` con pruebas, ejemplos JSON y una sonda real de `kicad-cli` 10.0.8.
- Ruta `/pcbqa` y enlace en la barra lateral montados; la carpeta del panel y la del servidor quedan listas para sus dueños.
- Comparación A → B (`comparePcbQaRuns`) integrada en `main` por el PR #1, con pruebas sobre los reportes reales de la sonda. Falta la ruta `POST /api/pcbqa/comparisons`, que espera el almacén de corridas de PCBQA-E2.
