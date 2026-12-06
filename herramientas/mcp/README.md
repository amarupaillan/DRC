# Servidor MCP `pcbqa-placa`

Herramientas para que un LLM (Claude Code, Codex u otro cliente MCP) opere la placa pieza por pieza en la app PCB QA. Puede buscar y ver piezas, seleccionar, aislar, mostrar un bloque, ocultar, pasar de 2D a 3D, explotar, cortar, poner el test de estrés simulado, resaltar el relleno y editar en copia.

- **Archivo:** `herramientas/mcp/servidor.mjs`, por stdio. No hay que compilarlo: Node 24 importa el contrato `src/contracts/piezas.ts` quitando los tipos.
- **Requisitos:** Node ≥ 22.18 (probado con 24.19.0). Usa `@modelcontextprotocol/sdk` 1.32.2 y `zod` 4, que ya están en `package.json`. No instala nada.
- **Cómo trabaja:** solo habla HTTP con la app, por las rutas de `PIEZAS_ROUTES`. No lee ni escribe disco y no lanza procesos. La app valida, guarda revisiones y corre el motor.
- **Skill que lo usa:** `.agents/skills/operar-placa/SKILL.md`.

## Demo de Raspberry Pi 4

Con Next en desarrollo y PCBQA_URL apuntando al puerto activo, invoca mover_pieza_demo_pi4 con ref J8, x 110, y 81 y confirmado true tras la aprobación humana. Abre vistaPrevia para ver la copia en 3D. Las coordenadas están en mm y cada revisión parte del archivo de referencia. El resultado indica DRC no ejecutado.

## 1. Antes de usar las herramientas generales

1. Levanta la app en el puerto 3003 desde la raíz del repo: `npm run dev -- -p 3003`.
2. La app tiene que tener las rutas del contrato `piezas.v1`:

| Ruta | La usan |
|---|---|
| `GET /api/pcbqa/placas` | `listar_placas`, `revisiones` y la comprobación previa de `mostrar_revision` |
| `GET /api/pcbqa/placas/inventario?placa=&rev=` | `listar_bloques`, `buscar_piezas`, `ver_pieza` y la comprobación previa de `seleccionar`, `ocultar` y `mostrar_bloque` |
| `GET /api/pcbqa/vista?placa=&desde=` | `estado_vista` y la comprobación previa |
| `POST /api/pcbqa/vista` | todas las de vista |
| `POST /api/pcbqa/placas/revisiones` | todas las de edición |

> Al 2026-12-06 estas rutas **todavía no existen** en la rama `raspberry`: son de los carriles Inventario, Edición y Vista. Sin ellas, cada herramienta devuelve el error literal (`HTTP 404 en GET …` o `no se pudo conectar con http://localhost:3003 (ECONNREFUSED)`). No inventa respuestas.

### Variables de entorno

| Variable | Por defecto | Para qué |
|---|---|---|
| `PCBQA_URL` | `http://localhost:3003` | Dónde está la app. Solo acepta esta máquina (`localhost`, `127.0.0.1`, `[::1]`), sin usuario ni clave. Cualquier otra cosa devuelve un error de configuración en cada herramienta |
| `PCBQA_PLACA` | `pi4-completa` | Placa que usan las herramientas cuando no reciben `placa` |

## 2. Registrarlo

### Claude Code

El archivo `.mcp.json` de la raíz del repo ya lo registra para el proyecto:

```json
{
  "mcpServers": {
    "pcbqa-placa": {
      "type": "stdio",
      "command": "node",
      "args": ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "herramientas/mcp/servidor.mjs"]
    }
  }
}
```

- Abre `claude` **desde la raíz del repo** (o del worktree): la ruta es relativa.
- La primera vez, Claude Code pide aprobar el servidor del proyecto. `claude mcp get pcbqa-placa` muestra `Pending approval` hasta que se apruebe, y `/mcp` dentro de la sesión muestra si conectó.
- El flag `--disable-warning` solo calla un aviso de Node sobre el tipo de módulo de `piezas.ts`. Sin él también funciona.
- Para otra URL o placa, exporta `PCBQA_URL` o `PCBQA_PLACA` antes de abrir `claude`. El proceso del servidor hereda el entorno.

Para registrarlo a mano, en vez de usar el archivo: `claude mcp add --scope project pcbqa-placa -- node herramientas/mcp/servidor.mjs`.

### Codex

Codex no lee `.mcp.json`. Agrega el servidor a `~/.codex/config.toml` con la ruta absoluta de tu checkout:

```toml
[mcp_servers.pcbqa-placa]
command = "node"
args = ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "X:/agentic/drc-raspberry/herramientas/mcp/servidor.mjs"]
env = { PCBQA_URL = "http://localhost:3003", PCBQA_PLACA = "pi4-completa" }
```

También se puede hacer con el comando (Codex CLI 0.166):

```sh
codex mcp add pcbqa-placa --env PCBQA_URL=http://localhost:3003 -- node X:/agentic/drc-raspberry/herramientas/mcp/servidor.mjs
```

La skill vive en `.agents/skills/operar-placa/`, junto a las demás skills de este repo. En `.claude/skills/` cada skill es un enlace hacia `.agents/skills/`. El enlace de esta skill todavía no existe (ver pendientes en el informe del carril).

## 3. Herramientas

`placa` es opcional en todas: sin ella se usa `PCBQA_PLACA`. `rev` y `base` son opcionales: sin ellas se usa `'base'`.

| Herramienta | Entrada | Qué hace | HTTP |
|---|---|---|---|
| `listar_placas` | — | Placas con fuente, licencia y número de revisiones | `GET placas` |
| `listar_bloques` | `placa?, rev?` | Bloques funcionales: id, nombre, número de piezas y origen de la asignación | `GET inventario` |
| `buscar_piezas` | `placa?, rev?, ref?, valor?, bloque?, origen?, tipo?, red?, cara?, relleno?, limite?` | Tabla compacta (`columnas` + `filas`): ref, valor, tipo, cara, bloque, origen, relleno, x, y, pads. `*` es comodín en `ref`, `red` y `valor`; sin `*`, `ref` y `red` comparan el nombre entero y `valor` busca dentro del texto. No distingue mayúsculas. 50 filas por defecto, 500 como máximo | `GET inventario` |
| `ver_pieza` | `placa?, rev?, ref` | Detalle: valor, huella, cara, posición, bloque, origen de la pieza, de sus redes y de su bloque con su descripción, modelo 3D, campos, pads con su red y, por cada red, los pads y las piezas que conecta | `GET inventario` |
| `estado_vista` | `placa?, desde?` | Estado de la vista. Con `desde`, responde «sin cambios» si la versión no subió (204) | `GET vista` |
| `seleccionar` | `placa?, refs` | Reemplaza la selección (`[]` la limpia) | `POST vista` |
| `aislar` | `placa?, activo` | Activa o desactiva el aislamiento | `POST vista` |
| `mostrar_bloque` | `placa?, bloque \| null, aislar?` | Marca el bloque activo y, si se pide, aísla en el mismo cambio | `POST vista` |
| `ocultar` | `placa?, refs` | Reemplaza la lista de ocultos (`[]` muestra todo) | `POST vista` |
| `modo` | `placa?, modo: 2d \| 3d` | 2D o 3D | `POST vista` |
| `explotar` | `placa?, factor: 0..1` | Vista explotada | `POST vista` |
| `cortar` | `placa?, eje: x \| y \| null, pos?` | Plano de corte en mm (`null` lo quita) | `POST vista` |
| `estres` | `placa?, escenario` | `apagado`, `reposo`, `video`, `cpu`, `usb` o `maximo`. **Simulado** | `POST vista` |
| `resaltar_relleno` | `placa?, activo` | Resalta lo rellenado y devuelve «N de M piezas rellenadas» | `POST vista` |
| `mostrar_revision` | `placa?, rev` | La vista pasa a mostrar esa revisión (`'base'` para volver atrás). Comprueba antes que exista | `GET placas` + `POST vista` |
| `borrar_pieza` | `placa?, base?, ref, motivo?, mostrar?` | Revisión nueva sin la pieza | `POST revisiones` (+ `POST vista`) |
| `mover_pieza` | `… ref, x, y, rot?` | Revisión nueva con la pieza en (x, y) mm | ídem |
| `rotar_pieza` | `… ref, rot` | Revisión nueva con la rotación fijada | ídem |
| `cambiar_valor` | `… ref, valor` | Revisión nueva con el valor cambiado | ídem |
| `aplicar_plan` | `… ops[1..50]` | Varias operaciones en una revisión: todas o ninguna | ídem |
| `revisiones` | `placa?` | Historial: id, padre, fecha, sha256, autor, motivo y operaciones | `GET placas` |

Detalles:

- **Vista.** Todo cambio va con `origen: 'llm'`. `mostrar_revision` comprueba que la revisión exista. `seleccionar`, `ocultar` y `mostrar_bloque` comprueban primero contra el inventario de la revisión que muestra la vista. Si algo no existe, devuelven el error y **no** cambian nada. Si no pueden leer el inventario, siguen y avisan `sin comprobar contra el inventario: …`.
- **Edición.** Cada edición crea una revisión **nueva** en copia, con `autor: 'llm'`. El original y la base no cambian. La respuesta trae la revisión (id, padre, sha256), `cambios`, `conexionesRotas` y el `drc` del motor con su rótulo. Con `mostrar` (por defecto `true`) la vista pasa a esa revisión. Para encadenar, pasa `base` con el id que devolvió la edición anterior: si no, cada edición parte de `base`.
- **Validación.** Las entradas se validan con zod antes de llamar a la app: los patrones de referencia, placa, revisión y bloque del contrato, y `CrearRevision` / `CambioVista` completos. El cliente MCP recibe el mensaje tal cual (`Input validation error: … referencia inválida at refs[0]`, `plan inválido, no se envió: plan.ops.1.ref: C1 ya se borró…`). Las respuestas de la app también se validan con el contrato. Una respuesta fuera de contrato es un error, no un dato.
- **Límites.** Tiempo: 15 s por pedido corto, 120 s por inventario y 300 s por revisión, porque la app puede correr pcbnew y el DRC. Tamaño: 2 MB, 64 MB y 4 MB. Cada respuesta al modelo se corta a 120 000 caracteres. Los inventarios se guardan en memoria 5 minutos, 4 como máximo.
- **Mínima evidencia (RU-31).** Ninguna herramienta devuelve el inventario entero, las pistas ni la geometría: solo tablas filtradas, una pieza a la vez o el estado de la vista.

## 4. Ejemplos

**«Aislá el bloque usb3 y borrá TP3»**

```text
listar_bloques {}                                    → confirma que existe el id «usb3»
mostrar_bloque { "bloque": "usb3", "aislar": true }  → POST vista {placa, origen:"llm", bloque:"usb3", aislar:true}
ver_pieza { "ref": "TP3" }                           → qué es, origen, a qué red conecta
borrar_pieza { "ref": "TP3", "motivo": "pedido del usuario" }
  → POST revisiones {placa, base:"base", plan:{ops:[{op:"borrar",ref:"TP3"}], autor:"llm", motivo:"pedido del usuario"}}
  → POST vista {placa, origen:"llm", revisionId:"<nueva>"}
  ← revisión <nueva>, cambios, conexiones rotas (p. ej. TP3.1 en su red), DRC «de la reconstrucción, no de la placa real»
```

Si TP3 no está en la placa, la app responde 422 y el modelo recibe `HTTP 422 en POST /api/pcbqa/placas/revisiones: <motivo>`.

**«¿Qué conecta U9001 y de dónde sale ese dato?»** → `ver_pieza { "ref": "U9001" }`. En la reconstrucción comunitaria U9001 (BCM2711) no tiene pads. Si el generador de `pi4-completa` se los arma con el DXF, salen con origen `dxf_pads`, que es **relleno**, y la respuesta lo dice con su descripción.

**«Poné la placa a máxima carga y mostrámela explotada en 3D»** → `estres { "escenario": "maximo" }`, `modo { "modo": "3d" }`, `explotar { "factor": 0.7 }`. Las cifras de mA, V y °C las calcula la interfaz y son **simuladas**. Este servidor no las recibe.

**«Mové C5 a (130, 90) y después cambiale el valor a 1uF»** → `aplicar_plan { "ops": [{ "op": "mover", "ref": "C5", "x": 130, "y": 90 }, { "op": "cambiar_valor", "ref": "C5", "valor": "1uF" }] }`, o dos ediciones encadenadas pasando `base`.

## 5. Prueba

```sh
node herramientas/mcp/prueba.mjs
```

La prueba levanta en `127.0.0.1` una app **falsa** que responde con `src/contracts/piezas.ejemplo.ts`, la placa inventada «ejemplo» con `isSampleData`, y valida cada cuerpo con el contrato. Arranca `servidor.mjs` por stdio con un cliente MCP real y comprueba lo que llega al HTTP en 25 casos:

- la lista de 21 herramientas;
- `seleccionar`, con referencia inexistente e inválida;
- `buscar_piezas` por bloque, origen, red y comodín;
- `ver_pieza`;
- `mostrar_bloque`, con un bloque inexistente;
- `estres` y los demás cambios de vista;
- `borrar_pieza` y la vista en la revisión nueva;
- el 422 literal;
- `mover_pieza` encadenada;
- un plan inválido;
- `revisiones` y `mostrar_revision`, con una revisión inexistente;
- `PCBQA_URL` remota y la app apagada.

Sale con código 1 si algo falla. No prueba la app real.
