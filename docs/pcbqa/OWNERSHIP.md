# Carriles, propiedad de archivos y ramas

## Propiedad

Cada persona edita solo sus rutas. Para tocar algo fuera de ellas, se pide en el ticket del dueño.

| Carril                             | Responsable        | Rutas                                                                                                                                                                                                                                                                              |
| ---------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arquitectura, integración y demo   | Benjamín Caldera   | `packages/contracts/src/pcbqa*.ts`, `packages/contracts/package.json`, `apps/server/src/pcbqa/compare*.ts`, `scripts/pcbqa-*`, `README.md`, `UPSTREAM.md`, `docs/backlog.md`, `docs/pcbqa/CONTRACT.md`, `docs/pcbqa/OWNERSHIP.md`, `docs/pcbqa/linear-plan.md`, `docs/pcbqa/demo/` |
| Full stack, KiCad y API            | Eduardo Hitschfeld | `apps/server/src/pcbqa/` (salvo `compare*.ts`)                                                                                                                                                                                                                                     |
| UX/UI                              | Amaro Guayllán     | `apps/web/src/components/pcbqa/`, `docs/pcbqa/design/`                                                                                                                                                                                                                             |
| Requisitos, evaluación y evidencia | Benjamín Fiora     | `pcbqa/fixtures/`, `pcbqa/evidence/`, `docs/pcbqa/RUBRIC.md`, `docs/pcbqa/EVALUATION.md`, `docs/pcbqa/CLAIMS.md`                                                                                                                                                                   |

### Archivos de enganche: solo el coordinador

Estos archivos son del upstream o se regeneran, y provocan conflictos si los tocan dos personas:

- `apps/server/src/server.ts`
- `apps/web/src/routeTree.gen.ts` y `apps/web/src/routes/`
- `apps/web/src/components/sidebar/SidebarChrome.tsx`
- `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `vite.config.ts`, `knip.jsonc`

Si necesitas una ruta web nueva, una dependencia o un cambio en ellos, pídelo en la tarea madre. El resto del upstream no se toca.

## Ramas

- Rama base: `main`. Nadie hace push directo a `main` salvo el coordinador al integrar.
- Una rama por ticket, desde `main`: `pcbqa/e1-ejecutor`, `pcbqa/a2-panel`, `pcbqa/f2-fixture`, …
- Cada rama entra por PR hacia `main`. El coordinador revisa, corre las pruebas e integra. No se mezclan ramas de otro carril.
- Cada quien trabaja en su propia sesión autenticada y su propio clon o worktree. No se comparten tokens.

## Cómo engancha cada carril

**Servidor (Eduardo).** `apps/server/src/pcbqa/http.ts` ya está montado en el servidor y exporta `layer`. Las rutas nuevas se agregan ahí y se suman a `Layer.mergeAll(...)`; no hace falta tocar `server.ts`. Cada handler empieza con `requireSession`. Para lanzar `kicad-cli` existe el servicio `ProcessRunner` (`apps/server/src/processRunner.ts`), con límite de tiempo y de salida. Las carpetas por corrida van en `path.join(config.stateDir, "pcbqa", runId)`. El ejemplo más corto de rutas con este estilo es `apps/server/src/peer/linkThreadHttp.ts`.

**Web (Amaro).** La ruta `/pcbqa` ya existe y renderiza `PcbQaPage` desde `apps/web/src/components/pcbqa/PcbQaPage.tsx`; todo el panel vive en esa carpeta. `api.ts` ya trae `fetchPcbQaExamples()`, que pasa por la ruta HTTP real y valida contra el contrato. Los componentes base están en `apps/web/src/components/ui/` (Tailwind v4).

**Fixtures (Fiora).** Una carpeta por fixture en `pcbqa/fixtures/<nombre>/` con `A/` y `B/`, y la evidencia de CLI en `pcbqa/evidence/<nombre>/`. Ver los README de cada carpeta.

## Commits

El hook de pre-commit formatea y pasa lint a lo que está en stage; si falla, el commit no entra. Las reglas de lint del upstream son estrictas en la web: el texto visible va dentro de `<T>`, los colores salen de los tokens del tema y cargar datos en un `useEffect` exige justificarlo. El paso de `knip` del upstream está desactivado en esta copia.

## Sincronización

Un comentario breve en el ticket al cerrar cada paso: **hecho / evidencia / bloqueo / siguiente**. Si te bloqueas: registra la dependencia, qué probaste y qué necesitas, y toma otro ticket.
