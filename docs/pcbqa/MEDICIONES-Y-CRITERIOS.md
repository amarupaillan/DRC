# Mediciones y criterios de evaluación

El parámetro de un ensayo define con qué se compara una observación. El informe registra esa comparación y su alcance; la función de la placa requiere evidencia adicional. Este criterio se aplica a referencias publicadas y a diseños generados.

## Tres registros separados

1. **Evidencia:** archivos con hash, versión y argumentos del motor, reporte original y resultado `pcbqa.v1`. Un código 5 de KiCad registra hallazgos, incluidas advertencias y exclusiones. Se conserva sin reinterpretarlo como fallo funcional.
2. **Evaluación:** vista derivada que distingue errores, avisos y exclusiones, agrupa los hallazgos por dominio y muestra los parámetros declarados con su fuente. Un valor declarado en el proyecto puede tener reglas locales que prevalezcan: no se presenta automáticamente como límite efectivo del hallazgo. Una medida que el reporte no proporciona de forma estructurada queda sin medir.
3. **Decisión:** la persona revisa la comparación y propone una revisión. El funcionamiento eléctrico, la fabricación y el ensayo de banco conservan sus estados pendientes cuando no hay evidencia que los establezca.

Los parámetros no se cambian para reducir el contador. Ajustar un requisito o perfil constituye una decisión explícita con fuente y una nueva comparación bajo ese perfil. El histórico conserva las reglas y los reportes anteriores. Tampoco se cambian severidades ni exclusiones para presentar una corrección.

## Cómo leer los dominios

| Dominio | Qué establece el reporte | Siguiente evidencia útil |
| --- | --- | --- |
| Entorno y bibliotecas | Falta una dependencia o existe una diferencia con una biblioteca | Recuperar la biblioteca de origen y comparar su hash y contenido |
| Metadatos y paridad | Placa y esquema difieren en campos, valores o identidades | Revisar las instancias y la procedencia de cada archivo |
| Geometría y fabricación | Una geometría incumple un criterio del motor | Contrastar el criterio aplicable, su alcance y el perfil de fabricación |
| Eléctrico por revisar | El motor reporta conectividad o compatibilidad de pines | Revisar objetos y redes concretos; contrastar esquema y mediciones |
| Otros | El clasificador no identifica un dominio suficientemente preciso | Leer el fragmento original y documentar el alcance |

El dominio ayuda a investigar; conserva la severidad original y no prueba que el hallazgo sea inocuo. Un aviso de biblioteca ausente tampoco prueba una huella incorrecta. Un `shorting_items` exige revisar sus objetos y redes antes de proponer una modificación.

## Caso de regresión: cámara circular

La candidata `d63d9319261eadd1eebc725a0404499494975e8aaf71cc225356e091dadd401c`, corrida `run-20261206133727-4bcc9f`, tiene 274 entradas DRC/paridad: **14 errores y 260 avisos**. ERC tiene **589 avisos y cero errores**. Los contadores agregados no son cantidades de fallos funcionales.

La comparación del proyecto publicado Seeed Sense v1.51 con la importación conserva las mismas entradas de DRC, paridad y ERC. Recuperar sólo la biblioteca estándar `power` en una copia reduce ERC de 589 a 588 sin cambiar el circuito. Las bibliotecas privadas restantes no están en el paquete de origen; el informe debe mostrar ese límite de cobertura.

La placa circular de 60 mm y la separación de cobre al borde usada en ese ensayo son decisiones de desarrollo documentadas en [la revisión de cámara](CAMARA-WIFI-BLE-REVISION.md). No constituyen un perfil universal de fabricación. Los ocho hallazgos asociados a anclajes USB se conservan para revisión; no se eliminan por existir en una referencia publicada.

Detalles reproducibles: [motores](AUDITORIA-VALIDACION-REFERENCIAS-MOTORES.md), [importación](AUDITORIA-VALIDACION-REFERENCIAS-IMPORTACION.md) y [métricas e interpretación](AUDITORIA-VALIDACION-REFERENCIAS-METRICAS.md).

## Implementación y límites de esta entrega

Base remota integrada: `origin/main 4dff446`. La lectura `GET /api/pcbqa/evaluacion?runId=…` verifica entradas y reportes contra sus hashes y vuelve a contrastar los hallazgos con el JSON original. No ejecuta motores ni reescribe corridas. La vista Testear conserva el registro original y añade esta evaluación, con parámetros y evidencia desplegables. Las exportaciones de netlist y las mediciones geométricas se nombran como tales.

El contexto del hueco 5 proyecta severidades, dominios y hasta 24 parámetros hacia el modelo, con contador de omitidos y fuente de la evaluación completa. Una prueba con la cámara real y objetivo de 1.200 caracteres produjo paquetes de 41.843 bytes para Testear y 48.391 para Modificar, dentro del límite de 65.536 bytes. Las bibliotecas privadas faltantes, la resolución del límite efectivo por objeto y los ensayos funcionales siguen pendientes: esta entrega mejora la lectura de la evidencia y no convierte esos pendientes en resultados positivos.

Aceptación local: páginas y evaluaciones DRC/ERC HTTP 200; identidad inválida y duplicada 400, corrida inexistente 404 y origen externo 403. El asistente real `gpt-6.1-sol` respondió con `cobertura_incompleta`, preservando el resumen 14 errores/260 avisos y la decisión funcional `no_evaluada`. La instantánea de 3.214 archivos CAD originales no presentó cambios ni ausencias. Los controles completos y logs quedan en `.pcbqa-state/mediciones-criterios-20261206/` del checkout que sirve la aplicación.
