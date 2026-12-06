# PCB QA: contexto del sistema de testeo y creación de hardware

Este repositorio guarda el contexto del proyecto: las reglas, los procesos de testeo, la arquitectura, el roadmap y las decisiones abiertas para la revisión automática de placas KiCad.

**Objetivo actual (2026-12-06):** diseñar la placa a partir de lo que describe el usuario, verificarla con motores reales y mostrarla en 2D y 3D. Empezar por [`docs/pcbqa/OBJETIVO-DISENO.md`](docs/pcbqa/OBJETIVO-DISENO.md) y el paso a paso en [`docs/pcbqa/ROADMAP-DISENO.md`](docs/pcbqa/ROADMAP-DISENO.md); el contexto previo está en [`docs/pcbqa/handoff/README.md`](docs/pcbqa/handoff/README.md).

## Contenido

| Ruta | Qué es |
|---|---|
| `docs/pcbqa/handoff/` | Paquete de traspaso: reglas, sistema, testeo, carriles, roadmap y decisiones abiertas |
| `docs/pcbqa/` | Contrato de datos, propiedad por carril, plan de sprint, roadmap, pruebas de la IA, arquitectura de testeo y presentación |
| `docs/pcbqa/mockup/` | Maqueta de referencia del panel |
| `docs/backlog.md` | Estado vivo del backlog y de las fases de producto |
| `pcbqa/` | Datos: ejemplos, sonda real de KiCad 10.0.8, fixtures y evidencia |
| `agent_dispatch/` | Herramienta del equipo, no del producto: despachos privados entre los agentes de los colaboradores a partir de issues de este repo |

## Simulación de PCB

La skill [`$simular-pcb`](.agents/skills/simular-pcb/SKILL.md) incluye un ejemplo reproducible de Monte Carlo para un divisor de tensión, un resumen de corridas de otros motores y una predicción bayesiana a partir de ensayos de banco.

## Aprendizaje de los ensayos

Usa [`$automejora-drc`](.agents/skills/automejora-drc/SKILL.md) para consultar lo aprendido antes de un ensayo y guardar al cierre los patrones que puedan cambiar la siguiente decisión. Las [notas](.agents/skills/automejora-drc/notes/) incluyen los casos en que una simplificación falló.

## Qué no está aquí

Este repositorio no contiene el código de la aplicación. La herramienta que se usó para escribir el código no es parte del proyecto.
