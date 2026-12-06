# Plan del explorador de PCB

**Objetivo.** Recorrer una placa por capas, entender la función y las relaciones de cada componente, y editar una revisión con una explicación verificable de sus efectos.

**Primer demo.** CM4 IO para inspección, clasificación y materiales. Una placa controlada con KiCad para mover, girar o editar un valor y verificar A → B. La reconstrucción de Pi 4B sigue en [#13](https://github.com/amarupaillan/DRC/issues/13) y puede consumir el mismo modelo.

**Punto de partida.** `b1bdf79` ya tiene render 3D paramétrico, selección 2D de hallazgos, datos de redes en el motor de diseño y una edición de contorno que crea revisión hija. La escena visual actual estima geometría por huella y el editor todavía carece de operaciones por componente.

## Un modelo compartido por revisión

- **Inventario.** Identidad por UUID de KiCad y clave documentada cuando un archivo anterior no trae UUID. Componentes, pads, nets, pistas, vías, zonas, orden de capas y cara se extraen al mismo snapshot. El ID de pieza se conserva en vistas y revisiones. La clave de caché combina hash CAD y versión del inventario.
- **Clasificación.** Toda huella tiene registro, estado y procedencia. Una pieza puede cumplir varias funciones. La clasificación considera corrección humana, esquema/BOM, catálogo y topología en ese orden. En la ficha se ve qué dato sostiene el rol y si es confirmado, inferido o desconocido. Una corrección persiste y se vuelve revisable si cambia su evidencia.
- **Render.** Máscara, cobre, pads, serigrafía, polímeros y metal con materiales acordes. Se conservan escala, cara y giro en el montaje de GLB. La representación paramétrica aparece cuando falta el asset, con su origen visible. Cargar modelos bajo demanda y compartir materiales evita duplicar memoria.
- **Capas y piezas.** El panel inferior izquierdo lista todas las capas declaradas por KiCad en el orden real, con ocultar, aislar y ajustar opacidad. Seleccionar una huella muestra referencia, valor, funciones, pads, redes y bloque. La selección se sincroniza entre inventario, 2D, 3D y grafo. En móvil, el panel inferior se puede abrir y cerrar con teclado o toque.

## Grafo y decisiones

El grafo abre por bloques, con expansión por vecindad y búsqueda por componente, red o función. Una red es un nodo compartido conectado a sus pads. Así un plano GND no produce miles de aristas por pares de componentes. Las conexiones de KiCad, la pertenencia a bloques y las inferencias se dibujan con códigos visuales distintos y se pueden filtrar. Cada relación lleva la evidencia que se lee en el inspector.

```mermaid
flowchart LR
    K["Revisión KiCad + hash"] --> I["Inventario y topología"]
    I --> C["Clasificación con evidencia"]
    I --> V["Capas y visor 2D/3D"]
    I --> G["Grafo navegable"]
    C --> G
    C --> V
    V <-->|Selección de pieza| G
    G --> P["Propuesta y alcance del cambio"]
    P --> A["Vista previa y aprobación humana"]
    A --> B["Revisión hija"]
    B --> D["DRC y comparación A → B"]
    D --> G
```

Cada propuesta conecta **pieza → pads y redes → restricciones → efecto medido**. Por ejemplo, al mover un capacitor de desacoplo, el panel muestra su riel, circuito asociado, distancia antes/después y pistas que se deben volver a verificar. Un puntaje opcional explica métrica, unidad y peso. Si distancia, área y riesgo empujan en direcciones distintas, muestra las alternativas y el costo de cada una. Una medición ausente queda como sin medir.

## Edición y verificación

1. Elegir una operación sobre la huella. Primer incremento: mover, rotar y editar valor.
2. Mostrar el cambio en 2D/3D, las conexiones potencialmente afectadas y el hash base. Cancelar descarta la previsualización.
3. Confirmar la edición. El servidor valida operación, identidad y hash, guarda una revisión hija y conserva los originales. Si el proyecto ya avanzó, pide recalcular la vista previa.
4. Ejecutar KiCad y comparar revisiones con reglas congeladas. Indicar paridad pendiente cuando una edición de valor solo actualice el PCB. Eliminar, sustituir y editar ruteo entran después de validar la equivalencia eléctrica y el modelo de operaciones.

## Tareas y orden de integración

La [épica #17](https://github.com/amarupaillan/DRC/issues/17) mantiene el estado de los carriles. Cada tarea incluye rutas, dependencias y comprobaciones.

| Orden y carril | Tarea | Depende de |
| --- | --- | --- |
| 1 · Datos | [#18 Inventario canónico](https://github.com/amarupaillan/DRC/issues/18) | Base publicada |
| 2 · Datos | [#21 Clasificación funcional](https://github.com/amarupaillan/DRC/issues/21) | #18 |
| 2 · 3D | [#20 Materiales y modelos](https://github.com/amarupaillan/DRC/issues/20) | #18 |
| 2 · CAD | [#19 Edición en copia](https://github.com/amarupaillan/DRC/issues/19) | #18 |
| 3 · UI | [#22 Capas e inspector](https://github.com/amarupaillan/DRC/issues/22) | #18, #21 |
| 3 · Grafo | [#23 Grafo interactivo](https://github.com/amarupaillan/DRC/issues/23) | #18, #21 |
| 4 · Grafo | [#24 Alternativas y decisiones](https://github.com/amarupaillan/DRC/issues/24) | #19, #23 |
| 5 · QA | [#25 Demo y verificación](https://github.com/amarupaillan/DRC/issues/25) | #19, #20, #22, #23, #24 |

Datos fija el contrato y publica una fixture mínima. 3D, CAD y clasificación avanzan en paralelo sobre esa interfaz. UI y Grafo pueden preparar sus vistas con la fixture de contrato. Base integra en orden de dependencias y valida selección, edición y comparabilidad sobre el mismo SHA.

## Criterios del demo

- Inventario con cobertura del 100 % de huellas leídas, incluidos desconocidos identificados. La ausencia de un rol confirmado se reconoce en la ficha.
- Misma pieza seleccionada desde el grafo, la lista y las vistas 2D/3D. Capas internas y del reverso se pueden inspeccionar.
- Cambio aprobado con hashes base/hija y una explicación que enlaza restricciones, redes y mediciones. Se comprueba qué ocurre al cancelar, aplicar un hash obsoleto y recibir un fallo de KiCad.
- Evidencia en dos ensayos desde un clon limpio. Capturas de 390 y 1440 px, tiempo a primera escena, rendimiento en CM4 IO y resultados DRC reproducibles. Registrar presupuesto y método de medición en el ticket 3D.

## Asignación desde GitHub

Las etiquetas `agent:data`, `agent:3d`, `agent:ui`, `agent:cad`, `agent:graph` y `agent:qa` indican la especialidad. Los responsables se pueden asignar desde cada issue. Cuando el workflow esté en la rama predeterminada, **Actions → Asignar tarea del explorador PCB → Run workflow** asigna un usuario elegible de GitHub mediante el número de tarea. El workflow registra la asignación en el resumen de la corrida. La ejecución de cada agente se inicia desde su entorno con el enlace a la tarea. [Sintaxis de GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onworkflow_dispatch)
