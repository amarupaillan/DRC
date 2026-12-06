# Consolidación y evidencia · 2026-12-06

Base remota: `origin/main` `4dff4466`. Candidata local: `base/consolidacion-industrial`, en `/tmp/drc-consolidacion-industrial`. Sin publicación ni fusión a main.

## Comprobación de la base remota limpia

Node 24.23.0, macOS arm64, KiCad 10.0.8. Dependencias instaladas con `npm ci` en la copia aislada.

- `npm test`: 242 pasaron, una omitida. Un primer intento, simultáneo con build y plataforma, excedió los 5 segundos en `cm4io.test.ts`; la suite completa repetida pasó sin cambios de código ni de límites.
- `npm run lint`, `npm run build`, `npm run typecheck`: código 0.
- `npm --prefix plataforma test`: 40 pruebas Node y siete Python pasaron.
- Build en `127.0.0.1:3011`: smoke A/B real, `clearance` resuelto, dos avisos conservados, entrada inválida `tool_error`, hashes y geometría CM4 IO comprobados.
- Desarrollo en `127.0.0.1:3012`: caso industrial de temperatura construido; sesión recuperable, geometría disponible y ZIP comprobado independientemente por CRC/hash.

El primer ensayo eligió Claude Code 2.1.197. Detectar su ejecutable y versión no bastó: el CLI rechazó `--permission-prompts`. La plataforma lo informó y construyó mediante catálogo. Se conservó ese ensayo como diagnóstico, sin presentarlo como respuesta del modelo.

El segundo ensayo eligió explícitamente VibeProxy, `gpt-6.1-sol` con esfuerzo `high`. Hubo respuesta del agente validada, construcción y ruteo en hija, DRC/ERC `no_findings`, paridad sin diferencias y comprobación estática completada. Esfuerzo físico y funcionamiento permanecen pendientes.

Sesión de ensayo `7e250d62-b330-423a-aaa2-2e37808d092d`; producto `818874b4-792c-4439-bce0-f49444bae326`; DRC `run-20261206134602-9b8766`; ERC `run-20261206134603-cc4234`. Board SHA256 `fa8230691120178d9753019ff3a83a1ca188205390d7eeab7799098839333809`. ZIP: 14 archivos, CRC correcto y PCB con ese hash. Sesión y productos rotulados `isSampleData: true`, autorización de ensayo identificada; no es aprobación de producto ni fabricación.

Logs, reportes, CAD y estado de ensayo se conservan localmente en `/tmp/drc-consolidacion-evidencia/`. No vienen al clonar. La [guía de arquitectura](BASE-ARQUITECTURA-INDUSTRIAL.md) permite generar evidencia nueva desde el código.

## Integración local autorizada

La rama compartida `test/edicion-pcb-existentes` en `5c29ed7` tiene 19 commits que no están en la base remota; el remoto tiene ocho commits exclusivos. `git merge-tree --write-tree origin/main test/edicion-pcb-existentes` detectó cinco conflictos: `EstudioDiseno.tsx`, `PanelCorridas.tsx`, `diseno.css`, `diseno/modelo.ts` y `modelo.test.ts`.

El usuario autorizó a esta sesión Base a resolver los cruces de carril y el conector de IA en una candidata local. La autorización no incluye publicar ni fusionar main. Los controles de la base remota anteriores no se atribuyen automáticamente a la candidata integrada: esta requiere su propia verificación.
