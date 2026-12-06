---
name: automejora-drc
description: Aprende de las simplificaciones verificadas en DRC y de las preferencias del usuario. Usa el modelo de Markov local para ordenar ensayos de divisores y pistas, y notas con evidencia para otros patrones.
---

# Aprender de las simplificaciones

Antes de proponer un cambio, busca por operación, componente o fallo en [notes/](notes/). Si encuentras un caso comparable, usa su nota para elegir qué probar primero. Verifica en el caso actual que se cumplen sus condiciones.

## Aprender durante el ensayo

`./pcbqa/pcb optimizar` y `optimizar-pistas` consultan y actualizan el historial local en cada intento comparable. El estado es la cantidad actual de resistores o segmentos. La acción describe la fusión. Una aceptación lleva al estado con una unidad menos y un rechazo conserva el estado del padre. La elección depende del estado, la acción y las condiciones registradas. Es una aproximación de un paso para ordenar ensayos. [Modelo de decisión de Markov, Sutton, Precup y Singh](https://incompleteideas.net/609%20dropbox/other%20readings%20and%20resources/Options.pdf)

Lee `decision` en cada variante para explicar el orden. Con `n` ensayos y `a` avances, la estimación de avance es `(a + 1) / (n + 2)`. Con historial vacío empieza en 0,5. El orden añade un incentivo a explorar acciones poco probadas y la preferencia explícita del usuario. Una repetición en una corrida nueva cuenta como otro ensayo, incluso sobre el mismo diseño. Estas frecuencias describen el historial CAD y simulado. La evidencia de hardware se registra aparte.

El divisor agrupa las fusiones por valores del par, cantidad de resistores, resistencia superior total, ficha restante y firma de verificación. El ruteo agrupa por orientación y perfil del tramo, cantidad de segmentos, placa de origen, red y condiciones de verificación. Una variante incompleta o incomparable queda sin `observacion`. Conserva `DRC_STATE_DIR` entre sesiones para reutilizar lo aprendido. Los ejercicios y las pruebas usan un directorio de estado propio.

## Incorporar lo que dice el usuario

- Si indica «prueba primero esa fusión» o «déjala para después», identifica la variante a la que se refiere y toma su `observacion` de `optimizacion.json` o `pistas.json`. Ejecuta `./pcbqa/pcb preferencia ID priorizar` o `postergar`. `neutral` retira el ajuste. La preferencia más reciente se aplica al patrón en ese estado y contexto. El historial eléctrico conserva sus mediciones originales.
- Si fija un límite obligatorio, tradúcelo a la ficha o al ensayo funcional correspondiente y vuelve a medir la base. Por ejemplo, «máximo 0,75 mW por resistor» corresponde a `potencia_max_W = 0.00075`. Si cambia la métrica, compara las variantes con esa métrica. Ante una petición ambigua, aclara solo la distinción que cambiaría el resultado.
- Para otras variables, enumera los valores permitidos y las restricciones conjuntas, elige un presupuesto y mide las combinaciones elegibles en copias. Si hay varios objetivos sin prioridad explícita, muestra las variantes admisibles entre las que existe un intercambio medido. Registra qué combinaciones se exploraron y qué quedó abierto. Reserva la afirmación de óptimo para una cota alcanzada o un espacio definido y comprobado por completo.

## Conservar el razonamiento

Al cerrar un ensayo, pregúntate qué harías distinto la próxima vez y qué resultado justifica ese cambio. Si hay una respuesta concreta, guárdala en esta misma skill, en `notes/<patron>.md`. Elige un nombre que describa la decisión. Si ya existe una nota sobre ella, actualízala con la evidencia nueva. Si el ensayo solo repite lo conocido en las mismas condiciones, basta con citar la nota existente.

Escribe cada nota para quien deba tomar esa decisión después. Incluye cuándo aplica, qué conviene hacer, qué cambió respecto de la base y dónde comprobarlo. Registra las condiciones bajo las cuales falló. Si solo tienes una explicación tentativa, márcala como hipótesis e indica la prueba que la distinguiría de otras explicaciones. Si un ensayo posterior la contradice, corrige el alcance de la misma nota y conserva los enlaces a ambos casos.

Aplica el mismo criterio a esta skill. Cuando las notas muestren que una instrucción del procedimiento se puede acortar o mejorar, anota la redacción propuesta y el caso que la justifica. Con aprobación del usuario, incorpora la mejora a este archivo y conserva el detalle del ensayo en su nota.
