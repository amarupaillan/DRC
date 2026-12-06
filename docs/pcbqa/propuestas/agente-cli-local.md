# Propuesta · El agente como un CLI local, con el bucle «la IA está trabajando»

Escrito el 2026-12-06 sobre `ux/entrevista-estudio`, que es `ux/panel-completo` (issue 14) más la entrevista. **Estado: plan, sin implementar.** Hay que decidir lo de la sección 2 antes de escribir código. Maqueta: [`agente-cli-mockup.html`](agente-cli-mockup.html).

Pedido: que el modelo del hueco 6 sea un CLI de agente (Claude Code, Codex u otro) que corre en la misma máquina que el `localhost`. Mientras trabaja, la interfaz muestra un **bucle**, más el chat y un registro con un gráfico chico, todo en el diseño Estudio.

> El bucle choca con `OBJETIVO-DISENO.md` §6 («transiciones con principio y fin»). Se hace igual por decisión del usuario. Queda atado a la vida real del proceso y con movimiento reducido pasa a ser texto más contador.

Marcas: **[V]** verificado corriendo en esta máquina · **[D]** leído en documentación o código, con fuente · **[M]** memoria u opinión, sin verificar.

## 1 · Antes del plan: tres objeciones

**1. Usar tu suscripción para una app que usa el equipo choca con la política de Anthropic.**
- **Qué:** «Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products» [D]. Correr el CLI con tu login, en tu máquina y para ti, es otra cosa que servirlo a tus colegas por la red. Para lo segundo corresponde una API key.
- **Qué la tumba:** una aprobación escrita de Anthropic, o que la app la uses solo tú en tu propia máquina.
- **Fuente:** https://code.claude.com/docs/en/agent-sdk/overview. Los términos de Codex con una cuenta de ChatGPT **no se revisaron** [M].

**2. «Chat con el agente» no cabe en el contrato de hoy.**
- **Qué:**
  - `RespuestaAgente` exige cita y propuesta en todos los turnos, así que el agente no puede contestar con una pregunta.
  - El paquete lleva un solo hallazgo y no tiene historial.
  - El validador rechaza cifras y referencias que no estén en el hallazgo. Con la nota «J1 no se mueve; la red lleva 2 A», la respuesta sale rechazada [V].
  - Sobre esto, los cuatro investigadores propusieron cuatro modelos de chat incompatibles.
- **Qué la tumba:** una variante de `RespuestaAgente` sin cita que pase `validarRespuesta`. Hoy no existe.
- **Fuente:** `src/huecos/agente/validar.ts:8-13` y `:73`, `src/huecos/contexto/paquete.ts:61-91`.

**3. Lanzar el CLI dentro del proceso de Next deja procesos huérfanos y hereda tu configuración.**
- **Huérfanos:**
  - En Node 24, el nieto de un hijo que no es Node sobrevive a `child.kill()` y también a que el padre termine [V]. `claude.exe` (Bun) y `codex.exe` (Rust) caen en ese caso.
  - `next dev` reinicia su worker con `process.exit` [D: `next/dist/server/lib/start-server.js:234,526-531`].
- **Configuración heredada:**
  - Un `claude -p` sin aislar carga la configuración de usuario de `~/.claude` [V]: modo de permisos, hooks, plugins y `CLAUDE.md`. Si ese modo de permisos es amplio, el agente lo hereda.
  - El servidor arrastra variables `CLAUDE_CODE_*` de la sesión que lo lanzó [V].
- **Qué la tumba:** cancelar una corrida real y que `tasklist` no muestre ningún `claude.exe` ni `codex.exe`, y que el evento `init` muestre `tools` vacío y `mcp_servers` vacío.
- **Fuente:** pruebas con procesos de prueba [V]; https://code.claude.com/docs/en/headless.

**Recomendación:** el CLI va en un proceso aparte (un sidecar) en `127.0.0.1`, detrás del adaptador `servicio` que ya existe (`PCBQA_AGENTE_URL`, con pruebas). Primero con Claude Code y con API key si lo usa alguien más que tú. Para el chat, un paquete por turno, sin memoria (la opción 2a), hasta que haya un contrato v2.

## 2 · Decisiones que te tocan

| # | Decisión | Opciones | Recomendación |
|---|---|---|---|
| D1 | Con qué se paga | Tu suscripción (solo tú, en tu máquina) · API key (equipo) | API key si la app la usa otra persona (objeción 1) |
| D2 | Modelo de chat | **(a)** un paquete por turno, sin memoria: es el contrato actual · **(b)** paquete v2 con el historial de los turnos aceptados, más una respuesta v2 que puede preguntar | (a) ahora; (b) cuando haga falta conversar |
| D3 | Dónde corre el CLI | Dentro de Next · sidecar detrás de `PCBQA_AGENTE_URL` | Sidecar (objeción 3) |
| D4 | Qué CLI primero | Claude Code · Codex · opencode | Claude Code (sección 4) |
| D5 | Autorizar las pruebas | Captura sin costo + 4 llamadas chicas | Sí, antes de escribir el adaptador (sección 5) |

## 3 · Qué hay y qué falta

| Pieza | Estado hoy | Dónde |
|---|---|---|
| Agente síncrono `POST/GET /api/agente` | Funciona con `falso`, `falso-infractor` y `servicio` (sin configurar) | `src/app/api/agente/route.ts` |
| Validador de respuestas | Funciona; 60/60 pruebas [V] | `src/huecos/agente/validar.ts` |
| Paquete del hueco 5, con `persona.notas` y la ficha | Funciona | `src/huecos/contexto/paquete.ts` |
| Corridas reales `/api/pcbqa/runs` | **No está en esta rama.** Está en `ayudante/motores` y en `raspberry`; `git merge-tree` sale sin conflictos [V]; el servidor de Motores devuelve 4 corridas reales con kicad-cli 10.0.8 [V] | `src/server/pcbqa/*` en esas ramas |
| Chat del dock | Solo en el navegador; no llama a nada | `ChatContexto.tsx` |
| Streaming, cola, cancelación | No existen | — |
| Registro de eventos | Borradores sin commitear (contrato, almacén JSONL, señales del navegador) | `src/contracts/eventos.ts`, `src/server/eventos.ts`, `components/pcbqa/bus.ts` |
| Aplicar propuestas (Manos / pcbnew) | No existe en ninguna rama [V] | — |
| Seguridad local | **Los servidores escuchan en `0.0.0.0`** [V, netstat]. **Un POST `text/plain` desde otro origen llega a `/api/agente`** [V] | `package.json` (`dev`), rutas sin chequeo de origen |

## 4 · Cómo se invoca cada CLI

**Claude Code 2.1.337.** Es un binario nativo, `…/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe`.
- **Ruta absoluta obligatoria.** `spawn('claude')` toma otra instalación, la 2.1.288 en `~/.local/bin` [V]. `claude.cmd` sin shell da `EINVAL` [V].
- **Invocación propuesta** (no se probó con un prompt):
  ```
  claude.exe -p "<instrucción corta>"
    --output-format stream-json --verbose --include-partial-messages
    --json-schema <RespuestaAgente en draft-07, sin el campo modelo>
    --system-prompt <instrucciones del paquete>
    --tools "" --disallowedTools "mcp__*" --strict-mcp-config --safe-mode
    --disable-slash-commands --permission-mode dontAsk --permission-prompts none
    --no-session-persistence --model sonnet
  ```
  - `cwd`: un temporal vacío (`mkdtemp`), que se borra al terminar.
  - `env`: lista blanca (`SystemRoot`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `TEMP`, `TMP`, `PATH`). Sin `ANTHROPIC_API_KEY` si se usa la suscripción, porque en `-p` la key gana sobre el login [D].
  - El paquete va por **stdin**, que se cierra siempre.
- **Eventos útiles para el bucle** [D, streaming-output]:
  - `system/init` trae modelo, `tools`, `mcp_servers` y `apiKeySource`. **Sirve para auditar el aislamiento en cada corrida:** si `tools` trae algo distinto de `StructuredOutput`, se mata el proceso y se rechaza.
  - `stream_event` (`message_start`, `content_block_*`), `system/api_retry` y, al final, `result`. La respuesta validada llega en `result.structured_output`.
- **El servidor pone el campo `modelo`.** Hoy lo escribe el propio LLM, y `GET /api/agente` decide «validado en placa real» con `!modelo.startsWith('falso')` [D].

**Codex 0.166.0** queda en segundo lugar. Cuatro razones:
- Su sandbox `read-only` no impide leer el disco en Windows [D].
- `--ignore-user-config` apaga el sandbox elevado si no se repone `-c windows.sandbox="elevated"` [D].
- Tiene 194 *features* y muchas vienen activas: `shell_tool`, `computer_use`, `browser_use`, `daemon_auto_start`… [V]. Una lista negra no alcanza: hay que aceptar solo los tipos de evento `agent_message` y `reasoning`, y matar el proceso ante cualquier otro.
- `--output-schema` corre en modo estricto: todas las propiedades tienen que ir en `required` [D].

El prompt va por stdin con `-`, y `codex login status` dice si hay sesión sin gastar [D].

**opencode 2.0.21** no tiene salida con esquema ni sandbox de sistema operativo [V/D]. Queda descartado por ahora.

## 5 · Pruebas antes de escribir el adaptador (D5)

1. **Captura sin costo.** Se apunta `ANTHROPIC_BASE_URL` a un servidor local que guarda el cuerpo del request (sin la cabecera `Authorization`) y responde 500. Muestra exactamente qué ve el modelo: `system`, `tools` y `messages`, es decir, si se cumple la regla del cable. Ningún modelo recibe nada. Si el login OAuth ignora esa variable, la misma prueba lo muestra.
2. **Cuatro llamadas chicas**, cada una gasta cuota:
   - si `--tools ""` mantiene `StructuredOutput`;
   - si `--max-turns 1` choca con `--json-schema`;
   - si `--safe-mode` deja plugins, skills y MCP vacíos sin inyectar `CLAUDE.md`;
   - si un esquema inválido falla antes de llamar a la API.

## 6 · Plan por fases

Tamaños: S = horas · M = 1 a 2 días · L = varios días o depende de otro equipo. Carril según `AGENTS.md`.

| Fase | Qué | Depende de | Tamaño | Carril |
|---|---|---|---|---|
| **F0** | `next dev -H 127.0.0.1`. Un `src/proxy.ts` que exija `Content-Type: application/json`, `Origin` o `Sec-Fetch-Site` del mismo origen y `Host` local (contra DNS rebinding) | — | S | Base |
| **F1** | Integrar `ayudante/motores` (o `raspberry`) para tener `/api/pcbqa/runs` real. Correr typecheck y pruebas del resultado | — | S | Base integra |
| **F2** | `src/server/proceso.ts`, un único lanzador. Hoy hay tres copias y ninguna aborta | — | M | Motores |
| **F3** | Registro de eventos: el contrato (borrador), un almacén con publicación y suscripción en memoria y rotación, y SSE en `/api/agente/eventos` | — | S–M | Base (contrato), Motores (almacén) |
| **F4** | **Sidecar `agente-local`** en `127.0.0.1` con token (detalle abajo). Se prueba primero con un CLI falso (un script de Node que tarda y emite JSONL) | F2, F3, D1, D5 | M | Panel |
| **F5** | Next: `/api/agente` le pasa `request.signal` al modelo, `modeloServicio` acepta `signal` y reenvía los eventos, y `FlujoAgente` usa `AbortController`. Cerrar la pestaña cancela | F4 | S | Panel |
| **F6** | Interfaz Estudio: bucle, chat del dock, registro y gráfico (sección 7) | F3, F5 | M | Panel |
| **F7** | Chat v2, solo si D2 = (b): paquete con historial de turnos aceptados y respuesta que puede preguntar | D2 | M | Base (contrato), Panel |
| **F8** | Adaptador de Codex, con lista de eventos permitidos y versión fija | F4 | M | Panel |
| **F9** | Manos: plan de cambios → aplicar en una copia → DRC → comparar | F1, scripts de Manos | L | Equipo y Motores |

**Detalle de F4:**
- Una cola de **un proceso a la vez** en `globalThis`, para que la recarga del servidor no la duplique.
- Estados `en_cola → arrancando → pensando → redactando → validando → aceptada | rechazada | error | timeout | cancelada`.
- Timeout propio, medido. Los 60 s actuales son del adaptador `servicio`.
- Tope de bytes en stdout y corte por líneas.
- Cancelar con `taskkill /PID n /T /F` **antes** de que muera el hijo directo.
- Sonda al arrancar: versión fija del binario y login (`claude auth status --json`), sin gastar.
- Contador de costo por día. Con la suscripción, la cuota de 5 horas se comparte con tu propio trabajo [D].

## 7 · Interfaz en el sistema Estudio

Va en la maqueta. La especificación completa (clases, textos y accesibilidad) salió del análisis de diseño y queda para F6.

- **Bucle atado al proceso.** Lo encienden y lo apagan los eventos del sidecar, no el `fetch`. Se ve así:
  - Una barra de 2 px que se desplaza con `transform` (`@keyframes dx-trabajo`, 1600 ms, `--ease-in-out`).
  - El reloj medido en el servidor, en mono con cifras tabulares.
  - La fase actual con su nombre: en cola, arrancando, pensando, redactando, validando.
  - Las fases se dibujan con la misma gramática que `.dx-fases`.
  - El estado `en_cola` existe para no mostrar «pensando» mientras el trabajo espera.
- **Un solo bucle en pantalla.** Prioridad: Propuesta > dock > barra superior. Las demás instancias muestran solo el reloj.
- **Fondo vivo.** Un `pulsar()` por transición real (enviar y terminar), nunca en bucle.
- **Movimiento reducido.** La barra queda fija al 45 %, con texto y contador por segundo. La regla explícita es obligatoria: la regla global de `estudio.css` dejaría la barra invisible.
- **Chat del dock.** Mensajes nuevos de tipo `estado` (enviando, rechazada con sus motivos literales, sin respuesta, cancelada) y `agente` (cita, explicación y propuesta marcada «requiere aprobación humana»).
  - Solo se envía desde Propuesta, para que viaje el paquete que la persona vio.
  - Cada nota del dock tiene un chip «A las notas» que la copia a `persona.notas`. Hay que avisarle al modelo que no repita cifras de las notas.
  - El pie dice «el agente solo lee el paquete».
- **Registro.** Una pestaña «Hilo | Registro» en el dock (no otra vista: el carril móvil ya tiene 6). Cada fila muestra hora, evento, origen y duración en ms.
- **Gráfico.** Mide la duración de cada llamada (las últimas 20), en SVG monocromo. El color solo marca el estado: círculo verde si pasa, rombo rojo si se rechaza, cuadrado hueco en error, raya si se cancela. Al pie, el conteo y la mediana.
- **Accesibilidad.** Un solo anunciador `role="status"` para todo el ciclo. Los relojes van `aria-hidden`. `Esc` cancela solo con el foco en el paso del agente o en la pastilla.

## 8 · Riesgos

| Riesgo | Cómo se comprueba | Fuente |
|---|---|---|
| CSRF: cualquier página puede disparar un CLI que gasta | POST `text/plain` desde otro origen; hoy pasa | [V] |
| La app escucha fuera de `localhost` | `netstat` debe mostrar `127.0.0.1` | [V] |
| El CLI se actualiza solo y cambian sus flags (el de npm cambió el 2026-12-05) | La sonda de versión se niega a arrancar con otra | [V] |
| Huérfanos tras cancelar o reiniciar | `tasklist` después de cancelar | [V] con procesos de prueba |
| La ficha es la última del servidor, no la del proyecto | Dos proyectos usan la misma ficha | [D] `almacenFicha.ts:49` |
| El chip «A las notas» lleva a rechazos por eco de cifras | Nota con «J1… 2 A» | [V] |
| Sin tope de gasto del lado del servidor | Dos pestañas envían a la vez: hoy son dos procesos | [D] |
