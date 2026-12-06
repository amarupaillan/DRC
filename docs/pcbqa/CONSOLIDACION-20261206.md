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

Posteriormente autorizó hacer ajustes y push de la rama. Main no se fusiona. El lote local avanzó a `e6d836d` antes del merge: se incorporan sus 20 commits exclusivos, incluida la entrega documentada de cámara circular.

## Resultado de la candidata integrada

- Los cinco conflictos están resueltos: se preservan biblioteca/selección exacta y agentes unificados, creación desde un prompt y conversación paso a paso, copia editable CM4 IO, y chat específico de Pi 4 enlazado a su revisión.
- Conector Claude: se reemplaza el argumento no admitido por `--permission-mode dontAsk` en los tres transportes, manteniendo `--tools ''`, modo seguro, MCP acotado y entorno fijo. Regresión focal: diez pruebas pasaron. Un diagnóstico directo posterior todavía terminó con código 1 sin respuesta estructurada; no se declara una respuesta real de Claude verificada. El recorrido completo usa VibeProxy elegido expresamente.
- El preflight encuentra también `~/.local/bin/claude`, pasa la ruta resuelta al servidor y no exige Claude cuando se elige VibeProxy. El diagnóstico de conexión conserva el modelo real de la respuesta.
- `npm test`: **340 pasaron, una omitida**. El test de quitar una huella de CM4 IO tiene ahora 15 s para recorrer la placa completa; sus aserciones se conservan. No cambia ningún límite del motor ni regla eléctrica.
- `npm run lint`, `npm run typecheck` después del build y `npm run build`: código 0. `npm --prefix plataforma test`: 40 Node y siete Python pasaron.
- Build local con `PCBQA_LOCAL_DESIGN=1`, puerto 3011: seis páginas y las APIs de diseño/biblioteca devolvieron 200. El smoke A/B de KiCad pasó y conservó dos avisos junto al clearance resuelto. No se realizó una nueva inspección visual en navegador.
- Nueva creación industrial mediante VibeProxy real: sesión `55dc7356-bab0-4a2c-8012-31a77f19e591`, producto `88744e89-28dc-4858-ab9d-c7bd65e46501`, 29,29 s en este ensayo y máquina. DRC `run-20261206135227-ab66a8`, ERC `run-20261206135227-2983ed`, sin entradas; paridad sin diferencias y estática completada. Esfuerzo pendiente. SHA256 PCB `6a276f82d07c1a2ea9213ac3e5f166d4a3c172c0066a7f38378f1922325e9953`; ZIP de 14 archivos con CRC y hash comprobados. Datos de ensayo rotulados.
- Reensayo independiente desde la nueva API `/api/pcbqa/ensayos`: `7979f2d7-0d72-4854-b4a9-d9b8c793e331`, completado, transporte de proyecto completo, originales intactos. DRC/ERC/paridad/estática sin entradas, netlist y geometría ejecutadas; encaje, SPICE, Monte Carlo y banco no ejecutados por falta de entradas/modelos/evidencia física.

La evidencia está en `/tmp/drc-consolidacion-evidencia/integrada-*`. Estos resultados prueban recorridos de software y comprobaciones CAD del caso; no prueban funcionamiento ni aptitud industrial del dispositivo.

## Incidente del servidor compartido

Durante el trabajo el usuario informó caída de páginas. `node_modules` del checkout compartido estaba vacío; `require.resolve('next/package.json')` fallaba y el puerto 3002 respondía 500. Se ejecutó `npm ci` desde su lockfile y se reinició únicamente el servidor de desarrollo de ese puerto. Después inicio, panel, Crear, Biblioteca y Agentes devolvieron 200. No se borraron proyectos ni corridas. La candidata y sus dependencias permanecen aisladas del checkout compartido.
