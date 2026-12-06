# Base de arquitectura y revisión de DRC

Fecha: 2026-12-06. Base inspeccionada: `origin/main` `4dff4466`.

La candidata `base/consolidacion-industrial` integra además la rama local hasta `e6d836d`, con biblioteca, agentes unificados, suite de ensayos y encaje. Este documento distingue esa candidata de la base remota publicada. Los resultados de su ejecución se registran en [CONSOLIDACION-20261206.md](CONSOLIDACION-20261206.md). No convierte en implementadas las capacidades del roadmap ni las de otras ramas.

## Producto y alcance industrial

DRC busca convertir un pedido de producto en requisitos, un diseño electrónico editable y evidencia de las comprobaciones realizadas. Para presentar el producto, el cliente objetivo es un equipo que necesita prototipos industriales personalizados: instrumentación, adquisición de datos y electrónica adaptada a una envolvente.

El primer caso propuesto es un prototipo de monitoreo de temperatura para un equipo, alimentado por USB y con dimensiones definidas por la persona. La receta actual produce la electrónica preliminar. No implementa por sí misma un sensor industrial remoto, aislamiento, alimentación de 24 V, protección ambiental, carcasa, firmware o instalación en una máquina. Esos requisitos deben bloquear o ampliar el plan; no se consideran resueltos cambiando el texto comercial.

La vista 3D de la PCB representa el diseño electrónico. Una imagen conceptual de carcasa o de máquina debe identificarse como concepto, vinculada a la revisión correspondiente, sin presentarse como CAD mecánico generado o comprobado.

## Flujo y fronteras

```mermaid
flowchart TD
    U[Persona: necesidad y restricciones] --> UI[Interfaz Next.js]
    UI --> API[API local: valida petición y revisión]
    API --> S[Sesión y plan con hashes]
    S --> H5[Hueco 5: paquete de contexto acotado]
    H5 --> A[Agente: propone con fuentes]
    A --> V[Servidor: valida citas y bloques]
    V --> P[Aprobación y alcance registrado]
    P --> C[Constructores fijos y copia CAD]
    C --> R[Autorruteo en revisión hija]
    R --> M[KiCad: DRC, ERC y paridad]
    M --> E[Reportes originales y resultados normalizados]
    E --> H5
    E --> UI
    E --> D[Proyecto KiCad y evidencia descargables]
```

El modelo recibe exclusivamente el paquete preparado por el hueco 5. No abre la placa, la netlist ni los reportes crudos. El código del servidor consume una salida estructurada y decide si la propuesta cumple el contrato. Los motores establecen sus resultados; una explicación del modelo no los reemplaza.

## Mapa de implementación

| Capa | Implementación | Responsabilidad |
| --- | --- | --- |
| Presentación | `src/components/pcbqa/`, `src/app/pcbqa/` | Pedido, plan, aprobación, revisión y visores |
| Frontera HTTP | `src/app/api/agente/diseno/route.ts` | Acceso local, validación, sesiones y descargas |
| Contratos de diseño | `src/huecos/contexto/diseno.ts`, `construccion.ts`, `ciclo-producto.ts` | Requisitos, planes, fases y autorización acotada |
| Contexto del agente | `src/huecos/contexto/conocimiento-diseno.ts`, `evidencia-producto.ts` | Fuentes, bloques disponibles y evidencia normalizada |
| Orquestación | `src/huecos/agente/diseno/servicio.ts`, `ciclo.ts` | Entrevista, construcción, fases, comparación y parada |
| Proveedor de modelo | `src/huecos/agente/diseno/modelo.ts` | VibeProxy o Claude Code elegidos explícitamente; sin cambio silencioso |
| Construcción CAD | `src/huecos/agente/diseno/producto/` | Generadores fijos, bibliotecas, manifiestos y motores de producto |
| Composición y CLI | `plataforma/src/diseno/`, `plataforma/src/pcb/`, `pcbqa/pcb` | Bloques de referencia, medición y herramientas locales |
| QA compartido | `src/contracts/pcbqa.ts`, `src/server/runs/` | Corridas, reportes, hashes, hallazgos y comparación |
| Persistencia | `src/server/state.ts` | Raíz de estado local configurable |

Los nueve huecos de `src/contracts/huecos.ts` son las fronteras originales del sistema. Sus sondas deben informar capacidad real, ejemplo o desconexión. El prototipo Vite anterior no es una segunda autoridad para decidir resultados.

## Qué contiene cada entidad

- **Sesión:** pedido, mensajes con origen, revisión, requisitos citados, plan y aprobación. Rechaza operaciones sobre una revisión antigua.
- **Plan:** bloques disponibles, fuentes, construcción, limitaciones y pruebas. Su hash vincula el contenido revisado a la aprobación.
- **Producto/revisión CAD:** archivos y manifiesto; las transformaciones generan hijas con referencia a su origen.
- **Corrida QA (`pcbqa.v1`):** motor/versión, argumentos, duración, entradas y reportes con hashes, resultado, hallazgos y cobertura.
- **Comparación:** enlaza corridas comparables; cambios de reglas o de cobertura no se presentan como mejora.
- **Ciclo de reparación:** autorización de alcance, intentos, decisiones, candidatas y motivo de parada. Tiene operadores y presupuesto acotados.

Estas entidades mantienen contratos internos diferentes. Comparten identificadores y evidencia mediante adaptadores; no se sustituyen archivos de un almacén por los de otro para aparentar integración.

## Persistencia y dependencias

Por defecto se escribe en `.pcbqa-state/`, fuera de Git. `PCBQA_STATE_DIR` permite aislar ensayos. Las sesiones usan `disenos/`; las corridas compartidas, `pcbqa/runs/`; los ciclos conservan eventos y evidencia propios. Los archivos generados y los reportes se deben entregar expresamente si un revisor necesita reproducir una corrida histórica: no vienen por clonar el código.

| Dependencia | Uso | Configuración |
| --- | --- | --- |
| Node 24+ | App y herramientas TypeScript | Node del servidor; `PCBQA_NODE` para herramientas que lo admiten |
| KiCad 10 y bibliotecas | CAD, DRC, ERC y exportaciones | `PCBQA_KICAD_CLI` |
| Python con `pcbnew` | Normalización y transformaciones CAD | `PCBQA_KICAD_PYTHON` |
| Java 25 | Autorruteo | `PCBQA_JAVA` |
| Freerouting 2.6.0 | Autorruteo | Caché y SHA256 fijados por `demo-pieza.mjs` |
| Claude Code | Proveedor elegido por `npm run demo` | `PCBQA_CLAUDE_BIN`, `PCBQA_DISENO_PROVEEDOR=claude` |
| VibeProxy local | Proveedor predeterminado del servicio de diseño | `PCBQA_DISENO_PROVEEDOR=vibeproxy`, URL/token del servidor |

La verificación de ejecutables no prueba autenticación ni una respuesta válida del modelo. La prueba de creación debe registrar también la respuesta real y el resultado del ciclo. No se guardan tokens en documentación, cliente o reportes de motores.

Las herramientas se invocan sin shell, con argumentos controlados, entorno acotado y límites de tiempo/salida. Los originales no se editan. El adaptador de producto transporta esquema y bibliotecas; una subida de PCB aislada no equivale a transportar un proyecto completo.

## Reproducción para un revisor

### 1. Comprobar el código

Desde una copia limpia del SHA entregado, con Node 24:

```sh
npm ci
npm test
npm run lint
npm run build
npm run typecheck
npm --prefix plataforma test
```

Ejecutar los controles de CAD pesados sin competir con builds y otras suites para distinguir fallos funcionales de agotamiento del presupuesto de tiempo. Registrar ambos si un primer intento falla.

### 2. Revisar DRC y comparación desde producción

```sh
npm start -- -H 127.0.0.1
```

En otra terminal:

```sh
node pcbqa/scripts/demo-smoke.mjs http://127.0.0.1:3000
```

El smoke carga A/B y una entrada inválida, comprueba hashes, hallazgos y comparación y consulta geometría/inventario de referencia. Su éxito no demuestra interacción visual ni funcionamiento eléctrico.

### 3. Crear una PCB en desarrollo local

```sh
npm run demo -- --verificar
npm run demo
```

Abrir `http://127.0.0.1:3000/pcbqa/crear`. Si el CLI de Claude está en otra ubicación, definir `PCBQA_CLAUDE_BIN` como la ruta de `command -v claude` antes de ambos comandos. `--instalar` prepara Java/Freerouting cuando corresponde; KiCad y Claude se preparan aparte.

La alternativa VibeProxy debe elegirse explícitamente con `PCBQA_DISENO_PROVEEDOR=vibeproxy` y tener su conexión configurada. En la candidata, el preflight comprueba Claude solo cuando fue elegido y busca también su instalación en `~/.local/bin`. La respuesta real del proveedor se comprueba en la interfaz; detectar un ejecutable o un modelo anunciado no equivale a obtener una respuesta.

**Diferencia de modos:** en el main auditado `/api/agente/diseno` devolvía 404 en producción. En la candidata, creación y asistentes se habilitan expresamente mediante `PCBQA_LOCAL_DESIGN=1 npm start -- -H 127.0.0.1`; sin ese indicador devuelven 503. El acceso local/origen ajeno también se comprueba en desarrollo. No hay autenticación multiusuario ni trabajador distribuido recuperable para ofrecer el producto públicamente.

Prompt propuesto para el ensayo industrial:

> Quiero un termómetro USB para desarrollar un prototipo de monitoreo de temperatura de un equipo industrial. La placa debe medir 80 x 55 mm, alimentarse por USB del computador y permitir consultar la temperatura en el computador. Solo medir, sin controlar cargas.

Es un prototipo de electrónica de baja tensión. Debe mostrarse qué decisiones quedaron como hipótesis, qué generó el catálogo, qué comprobó cada motor y qué falta antes de instalarlo.

## Estados y salida aceptable

`no_findings` significa que un motor terminó y no reportó entradas dentro de su alcance. No significa funcionamiento, certificación o permiso para fabricar. `tool_error` y `not_executed` mantienen su causa visible. Una medida sin fuente queda como no medida.

Para considerar reproducido el flujo de software: generar el proyecto, recuperar la misma revisión al recargar, servir su geometría, descargar un ZIP íntegro, consultar los reportes originales y comprobar los hashes. Para validar interacción visual hace falta un recorrido del visor; las respuestas HTTP por sí solas no lo cubren.

## Extensión a prototipos industriales

El camino de ampliación conserva estas fronteras:

1. Ficha industrial con magnitud/rango, alimentación, ambiente, montaje, conectores y criterio de aceptación, cada dato con origen.
2. Catálogo de bloques ejecutables con fuentes, licencia y pruebas; no basta con encontrar un símbolo o modelo 3D.
3. Constructor para la combinación permitida y transformación CAD con contrato estable.
4. Adaptador de verificación que conserve versión, archivos, reportes, alcance y casos negativos.
5. Presentación de revisión y descargas vinculadas a sus hashes.
6. Firmware, carcasa, ensayos ambientales y banco como entregas separadas, con sus propios motores o evidencia física.

Cada nueva familia se considera conectada solo cuando un caso real pasa por esas capas. La presentación puede mostrar la visión industrial completa, distinguiendo lo implementado de los módulos por construir.
