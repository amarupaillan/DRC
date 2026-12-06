# PCB QA: contexto del sistema de testeo y creación de hardware

Este repositorio guarda el contexto del proyecto: las reglas, los procesos de testeo, la arquitectura, el roadmap y las decisiones abiertas para la revisión automática de placas KiCad.

Empezar por [`docs/pcbqa/handoff/README.md`](docs/pcbqa/handoff/README.md).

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

## Qué no está aquí

Este repositorio no contiene el código de la aplicación. La herramienta que se usó para escribir el código no es parte del proyecto.

## Probar la comunicación con KiCad CLI

Con Python 3.10+ y KiCad 10.0.8 instalado, desde esta carpeta:

```sh
python3 -m pcbqa.cli verify
```

Ejecuta mediciones reales y pruebas de fallos, sin modificar las entradas.
Guarda reportes y hashes en una carpeta nueva de `.pcbqa-cli/`.
Ver [comandos, ciclo y alcance](pcbqa/cli/README.md).
