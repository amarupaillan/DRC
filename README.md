# PCB QA: contexto del sistema de testeo y creación de hardware

Este repositorio guarda el contexto del proyecto: las reglas, los procesos de testeo, la arquitectura, el roadmap y las decisiones abiertas para la revisión automática de placas KiCad.

**Objetivo actual (2026-12-06):** diseñar la placa a partir de lo que describe el usuario, verificarla con motores reales y mostrarla en 2D y 3D. Empezar por [`docs/pcbqa/OBJETIVO-DISENO.md`](docs/pcbqa/OBJETIVO-DISENO.md) y el paso a paso en [`docs/pcbqa/ROADMAP-DISENO.md`](docs/pcbqa/ROADMAP-DISENO.md); el contexto previo está en [`docs/pcbqa/handoff/README.md`](docs/pcbqa/handoff/README.md).

## Revisar y ejecutar el proyecto

La [arquitectura y guía de revisión](docs/pcbqa/BASE-ARQUITECTURA-INDUSTRIAL.md) conecta las capas, contratos, persistencia y límites del producto. El foco de presentación es el desarrollo de prototipos industriales personalizados; la capacidad implementada es su electrónica en KiCad y sus comprobaciones CAD.

Con Node 24+, desde una copia limpia:

```sh
npm ci
npm test
npm run lint
npm run build
npm run typecheck
```

Para **crear PCB**, ejecutar `npm run demo -- --verificar` y después `npm run demo`. Abrir `http://127.0.0.1:3000/pcbqa/crear`. El verificador requiere KiCad 10 con sus bibliotecas/Python, Java 25, Freerouting 2.6.0 y Claude Code. Si Claude está en otra ruta, configurar `PCBQA_CLAUDE_BIN` con la ruta de su ejecutable. La guía detalla las variables y la alternativa VibeProxy.

Para **revisión DRC desde el build**, ejecutar `npm start` y, en otra terminal, `node pcbqa/scripts/demo-smoke.mjs http://localhost:3000`. Requiere KiCad 10. **Para habilitar creación y asistentes en el build local**, arrancar con `PCBQA_LOCAL_DESIGN=1 npm start -- -H 127.0.0.1`. Se conserva el control de origen local; el proveedor de IA y las herramientas CAD deben estar configurados. Sin ese indicador la API devuelve 503.

## Contenido

| Ruta | Qué es |
|---|---|
| `docs/pcbqa/handoff/` | Paquete de traspaso: reglas, sistema, testeo, carriles, roadmap y decisiones abiertas |
| `docs/pcbqa/` | Contrato de datos, propiedad por carril, plan de sprint, roadmap, pruebas de la IA, arquitectura de testeo y presentación |
| `docs/pcbqa/mockup/` | Maqueta de referencia del panel |
| `docs/backlog.md` | Estado vivo del backlog y de las fases de producto |
| `pcbqa/` | Datos: ejemplos, sonda real de KiCad 10.0.8, fixtures y evidencia |
| `pcbqa/cli/` | Banco ejecutable para comunicar con KiCad CLI y repetir el ciclo de pruebas |
| `agent_dispatch/` | Herramienta del equipo, no del producto: despachos privados entre los agentes de los colaboradores a partir de issues de este repo |

## Simulación de PCB

La skill [`$simular-pcb`](.agents/skills/simular-pcb/SKILL.md) incluye un ejemplo reproducible de Monte Carlo para un divisor de tensión, un resumen de corridas de otros motores y una predicción bayesiana a partir de ensayos de banco.

## Skills de diseño, verificación y simplificación de PCB

Para dirigir el ciclo completo desde Codex o Claude usa [`$aplicar-algoritmo-drc`](.agents/skills/aplicar-algoritmo-drc/SKILL.md). Por ejemplo, «Aplica el algoritmo al divisor de ejemplo, reduce los resistores y muéstrame qué variante conserva la salida bajo carga». El agente mide la base, ensaya cambios en copias y entrega la mejor revisión admisible con los resultados y el motivo de parada.

Los agentes en DRC pueden invocar [`$disenar-placa`](.agents/skills/disenar-placa/SKILL.md), [`$verificar-placa`](.agents/skills/verificar-placa/SKILL.md) y [`$simplificar-placa`](.agents/skills/simplificar-placa/SKILL.md). Aplican [Conocimiento práctico](docs/pcbqa/CONOCIMIENTO-PRACTICO.md), traído de `main` en `62ca472e`, junto con los ensayos de [knowledge/](knowledge/README.md).

Usa [`$automejora-drc`](.agents/skills/automejora-drc/SKILL.md) para consultar lo aprendido antes de un ensayo y guardar al cierre los patrones que puedan cambiar la siguiente decisión. Las [notas](.agents/skills/automejora-drc/notes/) incluyen los casos en que una simplificación falló.

Los optimizadores de resistores y pistas aprenden el orden de ensayo con un modelo de Markov local. Cada variante incluye la acción probada, sus antecedentes y un identificador de observación cuando la medición fue comparable. Si indicas que prefieres una fusión, el agente puede registrarla con `./pcbqa/pcb preferencia ID priorizar`. También admite `postergar` y `neutral`. El historial se guarda en `DRC_STATE_DIR` (por defecto, `plataforma/.estado/`).

La demo web incorpora [cámaras CM4/CM5, encaje y priorización por regresión](docs/pcbqa/CAMARAS-ENCAJE-APRENDIZAJE.md). Crear ofrece un caso de Camera Module 3 Standard con bloques CSI conservados y esquema nativo; continúa con hallazgos eléctricos abiertos. Encaje compara contorno KiCad y alturas declaradas con intervalos y fuentes, conservando historial por revisión. La regresión registra evidencia y sólo puede ordenar intentos tras superar sus referencias en proyectos separados; actualmente informa datos insuficientes.

Desde la raíz, con Node 24+, Python 3 y KiCad 10 con sus bibliotecas, este ejemplo crea esquema, PCB ruteada y variantes. La simulación del divisor utiliza libngspice, incluida en KiCad para Mac. En otras instalaciones puedes indicar `KICAD_CLI`, `KICAD10_SYMBOL_DIR`, `KICAD10_FOOTPRINT_DIR` y `NGSPICE_LIBRARY`.

```sh
ensayo=$(mktemp -d)
./pcbqa/pcb ejemplo > "$ensayo/ficha.json"
./pcbqa/pcb optimizar "$ensayo/ficha.json" "$ensayo/variantes" 12
```

Abre `optimizacion.json` en la carpeta de variantes. Cada revisión contiene sus archivos CAD, ERC, DRC con paridad y relleno, netlist, límites de potencia y tres puntos DC de ngspice. El ejemplo usa valores nominales y un perfil geométrico ilustrativo. La aceptación industrial necesita datos de las piezas y del fabricante elegidos.

Para evaluar un proyecto propio usa `./pcbqa/pcb verificar ruta/producto.kicad_pro salida-nueva`. Para simplificar segmentos de una red lenta usa `./pcbqa/pcb optimizar-pistas ruta/producto.kicad_pcb '/VIN' salida-nueva 12`. Los ensayos conservan el proyecto fuente. `./pcbqa/pcb --help` detalla las demás operaciones, incluidas las revisiones del módulo STM32.

### Multiestación e ingeniería inversa

Desde la raíz, `./pcbqa/pcb multiestacion ENTRADA SALIDA [PLAN.json]` analiza un archivo o un lote, ejecuta los simuladores disponibles y cruza las señales que declara el plan. Con una netlist o PCB reconstruye redes y patrones de pasivos. Un divisor compatible puede pasar directamente al ciclo de simplificación con ERC, DRC, paridad y ngspice. `./pcbqa/pcb tareas listar asignada` muestra los recursos faltantes y el responsable local. La [skill de multiestación](.agents/skills/multiestacion-drc/SKILL.md) y los [planes de ejemplo](.agents/skills/multiestacion-drc/references/operacion.md) describen los lectores, perfiles adaptativos y límites de interpretación.

## Banco de pruebas de KiCad CLI

Con Python 3.10+ y KiCad 10.0.8, ejecuta `python3 -m pcbqa.cli verify` desde la raíz. Los reportes y hashes se guardan en una carpeta nueva de `.pcbqa-cli/`. Consulta los [comandos y el alcance](pcbqa/cli/README.md).

En Windows, si KiCad no está en el PATH, pasa la ruta de `kicad-cli.exe` antes del subcomando, con `python -m pcbqa.cli --kicad-cli RUTA verify`.

## Demo de revisión

Con Node 24 y KiCad 10.0.8, ejecuta `npm ci`, `npm run build` y `npm start`. Desde otra terminal, ejecuta `node pcbqa/scripts/demo-smoke.mjs http://localhost:3000` y abre `/pcbqa` para inspeccionar las corridas. El [guion de la fixture A/B](pcbqa/fixtures/demo-separacion/README.md) identifica la regla resuelta y los avisos que quedan.
