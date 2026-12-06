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

Son del upstream o se regeneran. Tocarlos genera conflictos.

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
- Título convencional en lenguaje claro: `fix(web): new threads no longer spike CPU` (ejemplo del repo base).
- Un PR por pedido. Dividir solo si se pide.

### Cuerpo de un PR (regla de `AGENTS.md` del repo base)

1. El problema en una o dos frases.
2. Cómo se resolvió.
3. **Verificación:** lista de pruebas, incluida la salida reproducible. `Tests kept: none` es normal cuando el fix no cumple el criterio para quedar como prueba.
4. Modelo y arnés que hicieron el trabajo.

Los cambios de UI llevan capturas antes y después. Los cambios de movimiento o tiempo llevan un video corto. La evidencia se sube a GitHub, **nunca** se commitea como archivo.

### Regla sobre PRs

Según `AGENTS.md`, **no se abre un PR sin que el desarrollador lo pida explícitamente.** Los PR de cada carril sí están previstos en `OWNERSHIP.md`, pero cada apertura debe confirmarse con la persona responsable.

## 5.4 Sincronización

Comentario corto al cerrar cada paso: **hecho / evidencia / bloqueo / siguiente** (ver [04 §4.8](04-procesos-de-testeo.md#48-cómo-se-reporta-el-avance)).

## 5.5 Reglas heredadas de T3 Code

El repo nuevo parte de T3 Code en `167440c`. Estas reglas del upstream aplican igual. Son reglas de seguridad del entorno de desarrollo:

1. **No matar procesos por patrón.** Nunca `pkill -f`, `pgrep | kill` ni `kill` a un PID encontrado por nombre, ruta o cadena del worktree. Solo matar un PID capturado al lanzarlo.
2. **No escribir en la base de datos real.** `~/.t3/userdata` es la base del desarrollador. Leer o copiar está bien. Nunca arrancar un servidor contra ella ni abrirla para escritura.
3. **No fijar orígenes.** Nunca definir `VITE_HTTP_URL` ni `VITE_WS_URL` para desarrollo. Desarrollo es de un solo origen; Vite reenvía las rutas.
4. **Procesos desde la propia sesión.** No arrancar servidores con `nohup`, `setsid`, `tmux` o `systemd-run` salvo que se pida.
5. **Copias extra** de un worktree van junto al worktree, no en `/tmp`, y se borran al terminar.
6. **`.repos/` es solo lectura.** No editar ni importar desde ahí.
7. **Secretos:** no commitear `.env`, credenciales ni `.claude/settings.local.json`.
8. **Evals:** no hacer llamadas pagadas en CI. Las evals corren a mano y su `runs/` está ignorado por git.

## 5.6 Reglas de seguridad de la app

Tomadas de `SECURITY.md` del repo base y de `OWNERSHIP`. Resumen para PCB QA:

- Cada ruta exige sesión.
- El motor no hereda entorno ni credenciales.
- No hay aislamiento de red hasta P2-8. Hasta entonces, no se promete que el motor esté aislado.
- No se suben diseños a proveedores.
