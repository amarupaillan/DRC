# 05 · Carriles, ramas, commits y reglas heredadas

## 5.1 Carriles (propiedad de archivos)

Cada persona edita **solo sus rutas**. Para tocar algo fuera de ellas, se pide en el ticket del dueño.

| Carril | Responsable (según docs) | Rutas |
|---|---|---|
| Arquitectura, integración y demo | Benjamín Caldera | `packages/contracts/src/pcbqa*.ts`, `packages/contracts/package.json`, `apps/server/src/pcbqa/compare*.ts`, `scripts/pcbqa-*`, `README.md`, `UPSTREAM.md`, `docs/backlog.md`, `docs/pcbqa/CONTRACT.md`, `docs/pcbqa/OWNERSHIP.md`, `docs/pcbqa/linear-plan.md`, `docs/pcbqa/demo/` |
| Full stack, KiCad y API | Eduardo Hitschfeld | `apps/server/src/pcbqa/` (salvo `compare*.ts`) |
| UX/UI | Amaro Guayllán | `apps/web/src/components/pcbqa/`, `docs/pcbqa/design/` |
| Requisitos, evaluación y evidencia | Benjamín Fiora | `pcbqa/fixtures/`, `pcbqa/evidence/`, `docs/pcbqa/RUBRIC.md`, `docs/pcbqa/EVALUATION.md`, `docs/pcbqa/CLAIMS.md` |

Nota: el archivo de carriles dice «Benjamín Caldera» y «Benjamín Fiora». En el repo local el usuario de git es «Benjamin Figueroa». **Qué persona corresponde a qué carril no está verificado** (ver [07](07-decisiones-abiertas-y-discrepancias.md)).

### Archivos de enganche: solo el coordinador

Son archivos compartidos del proyecto. Tocarlos genera conflictos.

- `apps/server/src/server.ts`
- `apps/web/src/routeTree.gen.ts` y `apps/web/src/routes/`
- `apps/web/src/components/sidebar/SidebarChrome.tsx`
- `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `vite.config.ts`, `knip.jsonc`

Si una persona necesita una ruta web nueva, una dependencia o un cambio en ellos, lo pide en la tarea madre.

### Cómo engancha cada carril

- **Servidor:** `apps/server/src/pcbqa/http.ts` ya está montado. Las rutas nuevas se agregan ahí y se suman a `Layer.mergeAll(...)`. Cada handler empieza con `requireSession`. Para lanzar el motor, usar `ProcessRunner` (`apps/server/src/processRunner.ts`), con límite de tiempo y de salida. Carpetas por corrida: `path.join(config.stateDir, "pcbqa", runId)`. Ejemplo de estilo de ruta: `apps/server/src/peer/linkThreadHttp.ts`.
- **Web:** la ruta `/pcbqa` renderiza `PcbQaPage`. Todo el panel vive en `components/pcbqa/`. `api.ts` ya trae `fetchPcbQaExamples()`, que pasa por la ruta HTTP real y valida contra el contrato. Componentes base en `apps/web/src/components/ui/` (Tailwind v4).
- **Fixtures:** una carpeta por fixture en `pcbqa/fixtures/<nombre>/` con `A/` y `B/`, y la evidencia de CLI en `pcbqa/evidence/<nombre>/`.

## 5.2 Ramas

- Rama base: `main`.
- **Nadie hace push directo a `main`.** Solo el coordinador, al integrar.
- Una rama por ticket, desde `main`: `pcbqa/e1-ejecutor`, `pcbqa/a2-panel`, `pcbqa/f2-fixture`, etc.
- Cada rama entra por PR hacia `main`. El coordinador revisa, corre las pruebas e integra.
- **No se mezclan ramas de otro carril.**
- Cada persona trabaja en su propia sesión autenticada y su propio clon o worktree. **No se comparten tokens.**

## 5.3 Commits

- El pre-commit formatea y pasa lint a lo que está en stage. Si falla, el commit no entra. No saltarlo con `--no-verify`.
- Título en lenguaje claro con el ticket entre paréntesis, como en el historial del proyecto: `Fix the DRC command, upload format and rules hash before the lanes split (PCBQA-C1)`.
- Un PR por pedido. Dividir solo si se pide.
- En el cuerpo: el problema, cómo se resolvió y la verificación (pruebas y salida reproducible). Si no se deja una prueba nueva, se dice.

### Revisión e integración

- Cada rama entra por PR a `main`. El coordinador revisa, corre las pruebas e integra.
- Nada se publica, compra, despliega ni se fusiona a `main` sin el coordinador (`linear-plan.md`).

## 5.4 Sincronización

Comentario corto al cerrar cada paso: **hecho / evidencia / bloqueo / siguiente** (ver [04 §4.8](04-procesos-de-testeo.md#48-cómo-se-reporta-el-avance)).

## 5.5 Seguridad del motor (solo PCB QA)

- Cada ruta exige sesión.
- El motor no hereda entorno ni credenciales.
- No hay aislamiento de red hasta P2-8. Hasta entonces, no se promete que el motor esté aislado.
- No se suben diseños a proveedores.
- Los secretos (`.env`, credenciales, tokens) no se commitean.
- Las evals con modelos de pago no corren en CI. Sus resultados (`runs/`) no se commitean.
