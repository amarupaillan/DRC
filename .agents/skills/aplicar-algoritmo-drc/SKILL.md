---
name: aplicar-algoritmo-drc
description: Aplica el algoritmo de cinco pasos de Elon Musk a una placa en DRC. Úsala cuando se pida partir de un diseño que funciona, quitar piezas o pasos y repetir ensayos de forma autónoma hasta encontrar la variante más simple que conserve la función.
---

# Simplificar desde una base que funciona

El orden importa. Primero cuestiona el requisito, después intenta eliminar lo que lo satisface, simplifica lo que aún hace falta, acorta el ciclo de ensayo y automatiza la secuencia demostrada. En DRC, «sigue funcionando» se decide mediante una prueba que también pueda fallar. [Entrevista de Starbase](https://www.youtube.com/watch?v=t705r8ICkRw&t=810s) · [Síntesis publicada por el entrevistador](https://everydayastronaut.com/starbase-tour-and-interview-with-elon-musk/)

1. **Define qué debe sobrevivir.** Parte del diseño y del objetivo del usuario. Vincula cada función afectada con su origen, condición de ensayo y umbral. Distingue un requisito del producto de una decisión de implementación. Por ejemplo, mantener VOUT bajo carga puede ser obligatorio aunque el número de resistores sea libre. Elige una métrica primaria con unidad. Si falta una base, constrúyela con [diseñar placa](../disenar-placa/SKILL.md). Si existe, mídela con [verificar placa](../verificar-placa/SKILL.md) o con el optimizador que ya mide su propia base. Si la base falla una prueba obligatoria, informa qué falló antes de ensayar reducciones.
2. **Intenta quitar.** Elige una pieza, unión u operación cuya función pueda desaparecer o quedar cubierta por otra. Predice qué medición revelaría que hacía falta. Clasifica el cambio con C2 y selecciona sus ensayos C3 antes de editar. Crea las variantes de nivel A en copias. Para nivel B entrega una propuesta para revisión, y para C prepara el análisis y las pruebas. [Criterios C2 y C3](../../../docs/pcbqa/CONOCIMIENTO-PRACTICO.md#c2-autonomía-del-agente-por-tipo-de-cambio)
3. **Mide y repite.** Usa la ruta de la tabla. Acepta una candidata cuando mejora la métrica y satisface todos los umbrales bajo las mismas condiciones. Ante una regresión registra el motivo, conserva la última revisión admisible y ensaya la siguiente candidata elegible. Si una prueba obligatoria queda inconclusa o cambian las condiciones, detén esa comparación. Si ya probaste las eliminaciones elegibles, considera una simplificación de lo que queda que aún mejore el objetivo.
4. **Acorta el ensayo.** Empieza por el cálculo o comprobación barata que pueda descartar la hipótesis. Reutiliza el inventario de variantes para evitar repetir intentos. Para aceptar una variante ejecuta todas las pruebas exigidas por el cambio.
5. **Automatiza la repetición.** Para las familias de la tabla usa directamente los ciclos que ya ofrece DRC. Para un operador nuevo comprueba primero que el ensayo admite una revisión conocida y detecta una regresión pertinente. Fija un presupuesto antes de iterar. Termina al alcanzar el objetivo, agotar candidatos o presupuesto, o perder la capacidad de medir. Trabaja hasta ese punto sin pedir decisiones entre intentos de nivel A.

## Elegir el ensayo

En el divisor y el ruteo, la CLI usa un modelo de Markov para elegir la siguiente fusión a partir de los ensayos anteriores y explorar alternativas. Consulta [automejora DRC](../automejora-drc/SKILL.md) para incorporar una corrección del usuario, interpretar una decisión o conservar una observación aplicable a otras placas. La admisión de una candidata sigue dependiendo de la medición actual.

Ejecuta desde la raíz de DRC. Usa directorios de salida nuevos fuera del proyecto medido. La [skill de simplificación](../simplificar-placa/SKILL.md) detalla las operaciones admitidas y los archivos de evidencia.

| Objetivo y entrada | Acción del agente | Qué permite concluir |
|---|---|---|
| Menos resistores en un divisor representado por una ficha | Ejecuta `./pcbqa/pcb optimizar FICHA.json SALIDA 12`. Para una demostración genera la ficha con `./pcbqa/pcb ejemplo`. | Lee `revisionRecomendada`, `parada` e `historial` en `optimizacion.json`. Solo `minimo_de_la_familia` acredita el límite inferior de esta topología. |
| Menos segmentos CAD en una red lenta identificada | Ejecuta `./pcbqa/pcb optimizar-pistas PLACA.kicad_pcb RED SALIDA 12`. | Lee `baseAdmisible`, `mejor`, `historial` y `parada` en `pistas.json`. La métrica es el número de segmentos. |
| Menos piezas en una placa completa del panel | En `/pcbqa`, hoja **Simplificar** (o `POST /api/agente/simplificar` con `runId` y `protegidas`; `GET` con `runId` devuelve la anatomía). La persona marca qué debe sobrevivir; el resto se intenta quitar de menor a mayor riesgo, con poda del cobre suelto. | Cada generación que quita algo es una revisión hija medida con el DRC. Un intento se acepta solo sin hallazgos nuevos (incluye pads sin unir) y sin cortar la señal entre dos protegidas. La función eléctrica de cada pieza quitada queda pendiente de banco o simulación. |
| Otro circuito, métrica o revisión del panel | Usa las skills de diseño y verificación. Para KiCad ejecuta `comparar-proyectos` sobre las dos revisiones. Para el módulo del panel evalúa padre e hija y ejecuta `modulo-comparar` con el ID de la hija. | Adjunta la prueba funcional o física que exige el objetivo. Una comparación de reglas, pines y BOM por sí sola deja la función pendiente. |

Al cerrar, identifica la base y la revisión elegida, el valor antes y después, el motivo de cada rechazo y la causa de parada. Enlaza el registro existente y señala las condiciones que faltan para usar el diseño en hardware. Si ninguna variante mejora la base, conserva la base. Si la base tampoco fue admisible, entrega el diagnóstico. La incorporación al diseño de trabajo sigue el proceso de revisión de DRC.
