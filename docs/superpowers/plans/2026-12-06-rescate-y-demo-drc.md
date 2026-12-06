# Plan de integración y demo de DRC

**Objetivo** — Demostrar con KiCad una mejora medible entre dos revisiones y preparar una segunda escena en que DRC compone una placa a partir de bloques probados.

**Base auditada** — `amarupaillan/DRC`, `main` publicado en `773f587855f1d2b91d2c1050ba00728ef57cd744`. La web usa Next.js, TypeScript y Three.js. La plataforma de diseño ejecuta Node 24 y Python, con KiCad 10 para las mediciones reales.

## Estado comprobado

- El panel rediseñado (#16), el visor 3D, las referencias CM4 IO y CM5 IO, y la composición por bloques están en `main`. La composición se expone por CLI. El panel cuenta con carga de revisiones, inspección de hallazgos, decisiones y comparación. La edición de una corrida real admite recortar el contorno y crea una revisión con padre y hash.
- Instalación limpia en Windows con Node 24.19.0. Vitest dio **74/74** y pasaron lint, typecheck y build. El build avisó que el trazado de fixtures podría incluir todo el proyecto en el paquete.
- En el servidor de producción local, `GET /pcbqa` devolvió 200 y el estado detectó KiCad 10.0.8. Cargué A, B e inválida por HTTP. A dio tres hallazgos. B dio dos. La comparación marcó `clearance` como resuelto, un `track_dangling` persistente y otro desplazado. El original conservó su hash y la ruta de placa sirvió geometría y archivo CAD. Queda por ensayar la interacción visual y la edición desde el panel.
- La plataforma pasó 23 pruebas Node y omitió 2. De 7 casos Python, 2 pasaron, 1 se omitió y 4 fallaron con WinError 193 al lanzar el wrapper POSIX `pcbqa/pcb`. La sonda inválida dio `tool_error/unexpected_exit_code` con salida 3. GitHub no reportaba check runs para el SHA auditado.

## Inventario remoto

17 ramas contando `main`. Once ramas adicionales están contenidas en el historial o apuntan al mismo SHA: `app`, `ayudante/panel`, `feat/knowledge-drc-generaciones`, `feat/simular-pcb-monte-carlo`, `pcbqa/agent-dispatch`, `pcbqa/diseno-maestro`, `pcbqa/multiestacion-inversa`, `pcbqa/simplificacion-markov`, `pcbqa/skill-ingenieria-electrica`, `skill/automejora-drc` y `ux/panel-completo`.

| Rama pendiente | Detrás / delante de main | Disposición y criterio |
| --- | ---: | --- |
| `reglas/ultimo-push` · #10 | 11 / 1 | Recuperar la regla de sincronización en `AGENTS.md`. Merge simulado limpio. |
| `pcbqa/kicad-cli-test-loop` | 38 / 1 | Portar `7123fd4` con el banco `pcbqa/cli/`, manifest, comandos y evidencia original. Resolver `.gitignore` y `README.md` conservando la guía actual. |
| `ux/entrevista-estudio` · #15 | 7 / 7 | Portar entrevista, API y almacenamiento al panel publicado. Resolver conflictos en `PanelCorridas.tsx` e `iconos.tsx`. El PR apunta a `ux/panel-completo`. Integrar contra la base vigente y tratar los cambios de documentación y la propuesta de CLI local como entregas propias. |
| `propuesta/entrevista-ficha` · #11 | 8 / 3 | El núcleo de entrevista, su API y almacenamiento coincide con Estudio. Verificar que las pruebas y el paquete del agente queden cubiertos por el rescate de #15. El merge directo tiene conflicto en `src/app/pcbqa/page.tsx`. |
| `raspberry` | 1 / 9 | Rescatar las pruebas y la validación del motor en `src/server/runs/`. Los commits `125dcc9`, `e396501` y `fe7830c` traen un segundo almacén y rutas alternativas, aunque el merge simulado sale limpio. Evaluar Pi 4 por separado con `21ac93a`, `0eb738d` y `1afcb1a`. Revisar procedencia y licencia del PCB, esquema y librerías. |

## Sistema multiagente

Máximo cuatro sesiones, con la base como única integradora. Cada encargo empieza con el SHA remoto confirmado y termina con un informe que incluya rutas, SHA, evidencia, dependencias y bloqueo. Cada implementador trabaja en su rama y en su checkout. Antes de tocar contratos, configuración o rutas compartidas, pasa el cambio requerido a Base.

| Sesión | Encargo | Entrega verificable |
| --- | --- | --- |
| Base e integración | Actualizar referencias, mantener la rama `integracion/demo-drc`, resolver conflictos compartidos y aprobar cada lote. | Matriz rama → commit/PR → evidencia. Una rama candidata que pasa la suite completa y conserva los hashes de las revisiones. |
| Motores y plataforma | Recuperar E1 y portar las validaciones útiles a `src/server/runs/`. Corregir el lanzador Windows en `plataforma/test/test_multiestacion.py`. | Evidencia E1, clasificación de entrada inválida, coherencia entre reporte y códigos 0/5, pruebas de fallos y suite Python operativa en Windows. |
| Panel y ficha | Recuperar la entrevista de Estudio sobre el panel actual. Validar API `src/app/api/contexto/ficha/route.ts`, almacenamiento, interacción y paquete del agente. | Ficha persistente después de recargar, navegación por teclado, comparación y visores preservados. Informar el mapeo necesario hacia la ficha de diseño de la CLI. |
| QA y demo | Preparar fixture y guion, validar casos negativos y ensayar desde una instalación limpia. | A/B, SHA, versión del motor, IDs de corrida/comparación, resultados 2D/3D, ensayos y respaldo. QA reproduce el candidato de Base. |

Reutilizar el tablero de `AGENTS.md` o registrar los mismos cuatro campos en los informes de sesión: Ahora, Hecho, Ofrezco y Pido. Motores, Panel y QA pueden avanzar en paralelo. Base integra en serie, vuelve a ejecutar los controles y entrega los SHAs de los lotes a QA. Rechazar un lote que introduce regresiones y conservar su rama fuente para reintentar.

## Orden de ejecución

- [ ] **Base.** Ejecutar `git fetch --prune origin` y `git rev-parse origin/main`. Si avanzó, repetir la matriz con `git rev-list --left-right --count origin/main...origin/<rama>` y `git merge-tree --write-tree origin/main origin/<rama>`. Crear la rama candidata desde el SHA actualizado. Incorporar #10 como lote de documentación.
- [ ] **Motores, primer lote.** Recuperar E1 en la rama candidata conservando ambos bloques del README y las exclusiones vigentes de Git. Ejecutar `python -m unittest pcbqa.cli.test_runner`. Seguir `pcbqa/evidence/kicad-cli-2026-12-06/COMMANDS.md` para la reproducción real e identificar el sistema operativo y KiCad en cualquier evidencia nueva.
- [ ] **Motores, segundo lote.** Portar desde `raspberry` el mapeo de código 3 a entrada inválida y la validación de coherencia de 0/5 con la salida JSON. Usar el motor canónico y conservar su contrato, las rutas `/runs` y `/comparisons` y la ejecución sobre copias. En la prueba Python invocar `sys.executable` y `plataforma/src/estaciones/multiestacion.py` con los mismos argumentos. Confirmar que deja de aparecer WinError 193 y registrar los skips que aún dependan del entorno.
- [ ] **Panel.** Trasladar la entrevista de #15 sobre el `PanelCorridas.tsx` actual, preservando los datos y acciones existentes. Confirmar que el rescate cubre #11 antes de resolver la relación entre los PRs. Probar entrevista, recarga, persistencia y transferencia al paquete del agente. Validar la correspondencia de campos con el motor antes de mostrar la ficha como entrada de diseño.
- [ ] **QA.** Promover una A/B a fixture F2 en `pcbqa/fixtures/` con README, procedencia, regla cubierta y resultado esperado. Para el primer ensayo usar `pcbqa/examples/kicad-10.0.8-sonda/{A,B,invalido}/placa.kicad_pcb`. Mantener separado el control sin cobre de E1 y rotular los ejemplos en pantalla.
- [ ] **Base y QA.** Después de cada lote, ejecutar `npm ci` cuando cambie el lockfile, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` y `npm --prefix plataforma test` antes de promover el candidato. Confirmar arranque desde el build y reproducir la comparación A→B. Registrar fallos, skips y advertencias. Tras el ensayo, preparar PR a `main` con evidencia por lote y ensayar desde un clon limpio del SHA candidato.
- [ ] **Rescate posterior.** Tomar Pi 4 como lote independiente, validar que 2D y 3D muestran la misma selección, comprobar que CM4/CM5 siguen visibles y rotular la envolvente aproximada cuando falte `Edge.Cuts`. Mantener el código del banco E1 y los informes trazables. Revisar el tamaño del paquete local antes de decidir el destino de despliegue.

## Guion y criterios de salida

1. **Recorrido mínimo, 4 minutos.** Desde el build de producción con estado local limpio, abrir `/pcbqa`. Confirmar KiCad 10.0.8 en `/api/pcbqa/health`. Cargar A, elegir el `clearance` y mostrar la regla y su evidencia en 2D. Cargar B con el mismo ID de proyecto, comparar y mostrar un `clearance` resuelto y dos advertencias restantes. Abrir CM4 IO o CM5 IO en el visor para una escena 3D con geometría representativa. Si se muestra recorte, usar una copia ensayada y comprobar el vínculo con la revisión padre.
2. **Diseño por bloques, segundo acto.** Ensayar la ficha con bloques probados de CM4 IO, ejecutar `extraer-referencia`, `disenar`, `verificar-diseno` y `evaluar-diseno` desde `node plataforma/src/pcb/cli.ts` según la ayuda del comando. Mostrar la PCB exportada y cargarla al panel. Conservar la ficha, la PCB y los reportes juntos. Mostrar por separado las conexiones pendientes de rutear y los chequeos ejecutados. Incluirlo en vivo cuando la ejecución sea reproducible desde el SHA candidato. La automatización desde descripción libre hasta diseño verificado sigue en el roadmap.
3. **Controles de QA.** Cargar la placa inválida y confirmar `tool_error`. Repetir con el motor ausente en un entorno de ensayo y confirmar el diagnóstico. Verificar que los dos archivos fuente conservan su hash, que las corridas tienen IDs distintos y que la comparación registra el resultado real. Ensayar dos veces y conservar corridas reproducibles o ejemplos rotulados como respaldo.

El demo mínimo se puede ensayar con el `main` auditado. La salida del plan es un SHA candidato, guion reproducido, evidencia A/B, matriz de rescate y una revisión integrable. Las señales de KiCad describen los chequeos ejecutados y sus hallazgos. La aceptación del diseño sigue a cargo de una persona.

## Ejecución del candidato

- Se incorporaron E1, la regla de sincronización, la entrevista y la propuesta de CLI local. La entrevista usa los paneles existentes y conserva las acciones de edición, inspección y comparación. El motor activo registra la salida 3 como entrada inválida y rechaza discrepancias entre los códigos 0/5 y el reporte.
- En Windows con KiCad 10.0.8 pasaron las 16 pruebas de transporte E1 y las sondas reales. La app pasó 87 pruebas, lint, typecheck y build. La plataforma pasó 29 pruebas y omitió 3 por requisitos del entorno.
- El [smoke HTTP](../../../pcbqa/fixtures/demo-separacion/README.md) verificó A → B con `clearance` resuelto, dos avisos restantes y un archivo inválido que produjo `tool_error`. La fixture F2 con una B libre de hallazgos queda pendiente.
- En Chrome se comprobó la ficha con teclado, guardado y recarga a 1440 y 390 px, la comparación A → B desde el panel y la referencia CM4 IO en 3D sobre el build de producción.
- El ensayo de CM4 IO compuso la placa y conservó 247 redes, 151 posiciones y 6436 pistas frente a la referencia. El DRC de KiCad tras rellenar zonas devolvió código 5, 260 violaciones y 0 objetos no conectados. El bloque de diseño se puede mostrar como composición y diagnóstico de una referencia. La referencia Pi 4 queda pendiente de incorporar por separado.
