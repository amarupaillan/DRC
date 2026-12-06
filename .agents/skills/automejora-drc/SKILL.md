---
name: automejora-drc
description: Recupera y registra patrones al simplificar placas o el propio proceso de DRC. Úsala al elegir un ensayo con antecedentes, al descubrir una simplificación reutilizable o cuando un rechazo o una corrección cambie cómo conviene trabajar.
---

# Aprender de las simplificaciones

Antes de proponer un cambio, busca por operación, componente o fallo en [notes/](notes/). Si encuentras un caso comparable, usa su nota para elegir qué probar primero. Verifica en el caso actual que se cumplen sus condiciones.

Al cerrar un ensayo, pregúntate qué harías distinto la próxima vez y qué resultado justifica ese cambio. Si hay una respuesta concreta, guárdala en esta misma skill, en `notes/<patron>.md`. Elige un nombre que describa la decisión. Si ya existe una nota sobre ella, actualízala con la evidencia nueva. Si el ensayo solo repite lo conocido en las mismas condiciones, basta con citar la nota existente.

Escribe cada nota para quien deba tomar esa decisión después. Incluye cuándo aplica, qué conviene hacer, qué cambió respecto de la base y dónde comprobarlo. Registra las condiciones bajo las cuales falló. Si solo tienes una explicación tentativa, márcala como hipótesis e indica la prueba que la distinguiría de otras explicaciones. Si un ensayo posterior la contradice, corrige el alcance de la misma nota y conserva los enlaces a ambos casos.

Aplica el mismo criterio a esta skill. Cuando las notas muestren que una instrucción del procedimiento se puede acortar o mejorar, anota la redacción propuesta y el caso que la justifica. Con aprobación del usuario, incorpora la mejora a este archivo y conserva el detalle del ensayo en su nota.
