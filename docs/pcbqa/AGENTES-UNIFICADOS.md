# Chat, agentes e identificación de componentes

Base de esta intervención: `origin/main` `efbf65e`, conservando los commits locales hasta `ef482c5`. Encargo: reunir chat, testeo, modificación y reparación en el contenedor izquierdo; corregir el diagnóstico de conexión e identificar los componentes en la PCB.

## Recorrido

En `/pcbqa/agentes` y en el visor, el contenedor izquierdo reúne Chat, Testear, Modificar y Arreglar. La selección conserva la revisión y su SHA-256. Cambiar de tarea conserva el borrador; cambiar de placa exige resolver los cambios pendientes. La PCB permanece a la derecha.

El diagnóstico distingue configuración del proveedor de una respuesta real del modelo. El asistente usa el transporte configurado del diseñador y recibe el paquete de contexto del hueco 5. No disponer de hallazgos, protocolo u operación compatible se explica como límite de la revisión, sin atribuirlo a una desconexión. Las modificaciones siguen exigiendo propuesta revisable, aprobación humana y hashes; se aplican en una revisión nueva.

Las etiquetas del visor 2D muestran referencias y valores declarados por el CAD. La selección permite consultar el componente. Una referencia o valor ausente se mantiene desconocido; el visor no inventa la función de una pieza.

## Suite y cobertura

`POST /api/pcbqa/ensayos` recibe una corrida o producto y su hash, devuelve un trabajo y permite consultar su progreso por ID. Se limita a dos trabajos simultáneos. El registro persiste; una interrupción se muestra como error, sin dar la tarea por completada ni reintentarla silenciosamente.

| Etapa | Entrada y alcance |
| --- | --- |
| DRC | PCB y reglas conservadas; motor KiCad real. |
| ERC y paridad | Proyecto completo con esquema y bibliotecas disponibles. DRC y paridad comparten una ejecución. |
| Netlist | Exportación real de conexiones declaradas por KiCad; no demuestra funcionamiento. |
| Inspección estática | Pads, netlist y protocolo documentado aplicable a la topología. |
| Geometría | Contorno del CAD y espesor declarado; sin inventar altura de piezas. |
| Encaje | Ficha guardada de la misma revisión y hash, con fuentes y tolerancias. |
| SPICE y Monte Carlo | Pendientes mientras no haya modelo y escenarios conectados a esa revisión. No se usa una fixture de otra placa. |
| Banco | Pendiente de placa física, instrumentos, protocolo y mediciones. |

Cada etapa conserva estado, evidencia y pendientes. `no_findings` significa ausencia de hallazgos dentro del alcance medido. La suite no declara aprobación ni funcionamiento físico. Corridas de distinto alcance no se comparan como si verificaran lo mismo.

La suite trabaja con copias, conserva manifiestos y verifica hashes de las entradas originales. No altera fases ni reportes previos del producto. La evidencia local de esta intervención se conserva en `.pcbqa-state/agentes-unificados-20261206/`; los controles de cierre se registran en el tablero local del equipo.

## Comprobación de la integración

- `npm test`: 311 pruebas pasaron y una integración optativa omitida, incluidos importación completa y círculo nativo. Typecheck, lint y build terminaron con código 0; lint conservó dos avisos anteriores en scripts locales de evidencia. Un control de cuatro planes con catálogo real excedió inicialmente los 5 s bajo concurrencia; se acotó a 15 s y la suite completa pasó conservando sus aserciones.
- Build local en 3004: seis páginas respondieron HTTP 200 y el origen externo fue rechazado con 403. El modelo respondió realmente; una petición de contorno produjo una propuesta y previsualización, y su aplicación sin aprobación fue rechazada con 400.
- Suite real sobre producto de ensayo: DRC, ERC, paridad, netlist, inspección estática y geometría ejecutados; ficha de encaje incompleta informada con sus ocho datos faltantes. SPICE, Monte Carlo y banco quedaron sin ejecutar con motivo.
- Instantánea de 5970 archivos previos: ninguno cambiado ni ausente. La comprobación fue mediante procesos y HTTP; no se hizo una inspección visual nueva en navegador.
