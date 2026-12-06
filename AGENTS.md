# PCB QA — reglas para toda sesión que trabaje en este repo

Un agente recibe un diseño de placa KiCad, lo mide con motores reales, explica lo que falla con evidencia, propone cambios revisables, los prueba en copias y compara cada revisión. Una persona decide qué entra al diseño.

## 0. Antes de todo: partir del último push

Vale para Claude, Codex y cualquier otro agente, en cualquier rama, worktree o sesión. El repo cambia varias veces por hora; trabajar sobre una copia vieja deja el resultado desalineado (ya pasó: una propuesta entera se hizo sobre un objetivo que `main` había reemplazado horas antes).

```sh
git fetch --all --prune
git for-each-ref --sort=-committerdate refs/remotes --format='%(committerdate:iso) %(refname:short) %(objectname:short) %(subject)' | head -10
git log --oneline HEAD..origin/main
```

1. Mira cuál es el último push (primera línea) y qué trae `origin/main` que tu rama no tiene.
2. Si estás atrás, ponte al día **antes** de leer o escribir: `git rebase origin/main` en tu rama, o un worktree nuevo desde `origin/main`. Nunca trabajes sobre `main` local sin traer el remoto.
3. Si el último push toca lo mismo que vas a hacer (mismo documento, componente u objetivo), léelo primero y parte de ahí. No dupliques ni contradigas trabajo ya subido.
4. Lee el objetivo vigente en `README.md` y `docs/pcbqa/OBJETIVO-DISENO.md`. Si lo que te pidieron choca con él, dilo antes de construir.
5. **Repite el paso 1 justo antes de hacer push o abrir un PR.** Si entró algo mientras trabajabas, intégralo primero.
6. Al entregar, di sobre qué commit de `origin/main` trabajaste (hash corto).

## Leer antes de escribir código

1. Este archivo, empezando por la sección 0.
2. `docs/pcbqa/handoff/01-reglas-universales.md` (RU-1 a RU-28). No se negocian.
3. `docs/pcbqa/CONTRACT.md` y `src/contracts/pcbqa.ts`.
4. `src/contracts/huecos.ts`: los nueve huecos.
5. Tu archivo del tablero y los de las otras sesiones (ver «Coordinación»).
6. `docs/PLAN-EQUIPO.md`: el objetivo, el flujo completo y qué construye cada persona.

Los documentos de `docs/` y `pcbqa/` vienen del repo del equipo y nombran rutas de otro repo (`apps/server/...`, `packages/contracts/...`) que **aquí no existen**. Valen sus reglas, no sus rutas.

## La idea: base con huecos

Cada pieza del sistema enchufa en un hueco. La pantalla `/` muestra el estado real de los nueve.

- Enchufar un hueco es implementar `src/huecos/<id>/sonda.ts` para que diga la verdad sobre ese hueco, y construir lo que la respalda.
- Un hueco vacío dice `sin_conectar`. Uno que solo funciona con datos de ejemplo dice `ejemplo`. Nunca se muestra `conectado` sin datos reales pasando por él.
- **Regla del cable:** el agente (hueco 6) solo recibe el paquete que arma el hueco 5. No lee la placa ni los reportes por su cuenta.

## Reglas que más se rompen

- **El motor decide el resultado.** La IA explica y propone. Nunca declara que una placa pasa.
- `no_findings` no es «aprobado». `tool_error` y `not_executed` nunca se muestran como aprobado.
- **El original no se modifica.** Toda variante es una revisión nueva con su hash.
- El motor se lanza **sin shell**, con argumentos fijos (`PCBQA_DRC_ARGV`), límite de tiempo y de salida, y entorno fijo (`kicadEnv()`). El nombre de archivo del usuario nunca llega a la línea de comandos.
- Ninguna propuesta se aplica sin aprobación humana. Nunca se propone relajar, excluir ni saltarse una regla.
- Una cifra sin fuente no se presenta: sale «no medido», nunca cero.
- Los datos de ejemplo llevan `isSampleData: true` y la interfaz los rotula.

## Tres sesiones, tres carriles

Cada sesión escribe **solo** en sus rutas.

| Sesión | Carpeta de trabajo | Rama | Puerto | Rutas propias |
|---|---|---|---|---|
| Base | `X:\agentic\drc` | `main` | 3000 | `src/contracts/`, `src/marco/`, `src/styles/`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/huecos/edicion/`, `src/server/state.ts`, `package.json`, archivos de configuración, `AGENTS.md`, `docs/` |
| Motores | `X:\agentic\drc-motores` | `ayudante/motores` | 3001 | `src/huecos/{placa,reglas,motores,datos-test}/`, `src/server/` (salvo `state.ts`), `src/app/api/pcbqa/`, `pcbqa/fixtures/`, `pcbqa/evidence/` |
| Panel | `X:\agentic\drc-panel` | `ayudante/panel` | 3002 | `src/huecos/{contexto,agente,aprendizaje,panel}/`, `src/components/`, `src/app/pcbqa/`, `src/app/api/agente/` |

- **No edites rutas de otra sesión**, aunque el arreglo sea de una línea. Pídelo en el tablero.
- ¿Necesitas una dependencia nueva, un cambio en el contrato o en `package.json`? Se pide a Base en el tablero. No lo cambies en tu rama.
- Commits chicos, solo de tus rutas: `git add <tus rutas>`, nunca `git add -A`. No hagas push ni fusiones: Base integra.
- Para traer lo nuevo de Base: `git fetch . main:main 2>/dev/null; git rebase main` desde tu carpeta, cuando Base lo avise en su tablero.

## Coordinación: el tablero

Carpeta `X:\agentic\drc-tablero\`, fuera de git, con un archivo por sesión: `base.md`, `motores.md`, `panel.md`.

- **Escribes solo en el tuyo. Lees los tres** antes de empezar cada tarea y al terminarla.
- Tu archivo tiene cuatro secciones: `## Ahora` (qué estás haciendo), `## Hecho` (con evidencia: comando y salida), `## Ofrezco` (qué puede usar ya la otra sesión: función, ruta HTTP, tipo), `## Pido` (qué necesitas y de quién).
- Si te bloqueas: escribe en `## Pido` qué probaste y qué necesitas, y toma otra tarea de tu carril. No esperes parado.

## Comandos

```
npm run dev -- -p <tu puerto>
npm test
npm run typecheck
npm run lint
npm run build
```

Una tarea está terminada cuando los cuatro últimos pasan y lo comprobaste corriendo la app, no solo leyendo el código. Pega la salida en `## Hecho`.

## Next.js 16

Esta versión tiene cambios respecto de lo que conoces de memoria. Antes de usar una API de Next (route handlers, `FormData`, caché, `params`), consulta la documentación vigente. Las rutas que lanzan procesos o leen disco van con `export const dynamic = 'force-dynamic'` y en runtime Node.

## Diseño

Postura: **Estudio** (`BRIEF.md`), adoptada desde la rama `ux/panel-completo` (issue 14). Los tokens del panel viven en `src/components/pcbqa/estudio.css`, dentro de `.dx`. `src/styles/` sigue como base del resto de la app.

- Monocromo con vidrio sobre el fondo vivo y grilla suiza de 12 columnas. El vidrio vive solo en las superficies del sistema: carril, barra superior, `.dx-card` y chat del dock. Lo nuevo se monta sobre ellas y no agrega `backdrop-filter`.
- El color solo significa estado: verde ok, ámbar aviso o datos de ejemplo, rojo fallo. Todo lo demás va en la escala de grises `--g-*`.
- Estado = forma + color + texto (clases `status-mark`, `src/marco/marcas.tsx`, `src/components/pcbqa/etiquetas.tsx`). Reutiliza esas etiquetas.
- Toda cifra, hash, código de regla y nombre de red va en IBM Plex Mono.
- Íconos de trazo de `src/components/pcbqa/iconos.tsx`. Sin emoji como ícono.
- Chat: el sistema habla en `.msg--sistema` y la persona en la burbuja `.msg--persona`. Un hallazgo o una ficha es un `.doc` con acciones.
- Movimiento con los tokens `--d-*` y `--ease-*`. Todo se anula con `prefers-reduced-motion`.
- Texto literal: la interfaz dice qué midió, qué no y qué no está conectado. El chat dice cuándo no llama a un modelo.

## Qué hay en el repo

| Ruta | Qué es |
|---|---|
| `docs/PLAN-EQUIPO.md` | Plan del equipo: enchufes Conocimiento y Manos, hitos y cómo se entrega |
| `src/` | La app (Next.js 16, App Router, TypeScript, CSS con tokens, zod) |
| `docs/`, `pcbqa/` | Documentos, ejemplos y sonda real de KiCad 10.0.8, traídos del repo del equipo |
| `prototipo-vite/` | Prototipo anterior con motor propio en el navegador. **No decide resultados** (RU-1). Su lector de `.kicad_pcb` (`src/lib/kicad.ts`, `sexpr.ts`) se puede reutilizar para dibujar o editar |
