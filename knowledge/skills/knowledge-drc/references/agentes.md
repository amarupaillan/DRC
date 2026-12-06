# Coordinar Codex, Claude Code y especialistas

Usa el mecanismo de agentes ofrecido por la sesión. En T3 emplea el subagente nativo o el delegado apropiado al proveedor y al aislamiento pedidos. Respeta las capacidades, permisos, límites de concurrencia y reglas del anfitrión. Fuera de un orquestador que gestione delegación, comprueba con `command -v`, `--version` y `--help` si existe el CLI correspondiente. En esta Mac Codex también puede estar en `$HOME/.local/bin/codex`. Si un proveedor pedido falta, identifica el bloqueo. Cuando solo haga falta una skill local, abre directamente su SKILL.md y ejecuta sus comandos en el proceso actual.

| Encargo independiente | Entrada congelada | Resultado que recibe el coordinador |
| --- | --- | --- |
| Reconstrucción y requisitos | Revisión, fuentes originales, interfaces y pregunta del usuario | Mapa bloque–pin–función, hipótesis rivales y pruebas discriminantes |
| Diseño y simulación | Padre, contrato y perfil común con semillas de exploración | Variantes en directorios exclusivos, operaciones por hija, hashes, métricas y evidencia cruda |
| Verificación independiente | Padre y candidatas, requisitos y fuentes | Repetición del control, caso adverso y discrepancias por requisito. El coordinador custodia la reserva final |

Entrega a cada agente solo las entradas necesarias, un destino propio, presupuesto y criterio de terminación. Un agente puede leer el artefacto de otro tras completar su escritura. Usa archivos terminados o mensajes por la herramienta de coordinación, con ID de revisión, ruta, hash y pregunta concreta. El coordinador conserva la única escritura del resultado integrado, verifica el trabajo realmente ejecutado y vuelve a medir desacuerdos sobre los mismos bytes. En el informe indica agente/proveedor efectivo, estado y pruebas ejecutadas. Las tareas de `./pcbqa/pcb tareas listar asignada` registran vacíos de la estación; requieren que un agente tome y atienda el encargo.

En una sesión que admita CLI directo, estos ejemplos entregan un encargo por stdin desde la raíz de DRC. Guarda un encargo breve con el objetivo ya interpretado y las fuentes locales autorizadas. Para el ejemplo Claude limita las herramientas al análisis de archivos. En Codex se usa un sandbox de lectura. Selecciona el acceso acorde al rol efectivo. El coordinador ejecuta e inspecciona por su cuenta los comandos DRC comunes.

```sh
codex exec --sandbox read-only - < "$ensayo/encargo-codex.txt"
claude -p --tools "Read,Glob,Grep" < "$ensayo/encargo-claude.txt"
```

Ante una interrupción identifica primero si el hijo sigue activo y qué artefactos terminó. Reanuda solo la parte pendiente. El coordinador puede asumir las tareas locales disponibles si no hay agentes paralelos y el usuario no exigió un proveedor concreto. El envío de material a terceros, la incorporación al diseño físico y las acciones irreversibles conservan las autorizaciones de la sesión.
