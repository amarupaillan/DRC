# Demo: biblioteca, creación, pruebas y modificaciones

Base revisada: `origin/main` `efbf65e`, conservando los commits locales previos hasta `97bda0b`. Encargo del 6 de diciembre de 2026: limpiar los diseños y revisiones visibles, completar los recorridos de creación, pruebas y modificación y ampliar el alcance solo después de comprobar su factibilidad.

## Entrega y límites

La biblioteca agrupa por proyecto y mantiene las revisiones y corridas originales. Archivar cambia un índice de visibilidad independiente; restaurar recupera el proyecto en el listado. No elimina CAD, sesiones, bibliotecas ni reportes. Los datos antiguos sin `isSampleData` se tratan como reales para decidir su conservación; un proyecto mixto no se clasifica como ejemplo por tener una corrida de ensayo.

Las entradas de trabajo son:

- `/pcbqa/biblioteca`: proyectos activos, archivo recuperable e historial.
- `/pcbqa/crear?nueva=1`: empezar una entrevista nueva; reanudar una sesión es una acción distinta.
- `/pcbqa/agentes`: espacio compartido de Chat, Testear, Modificar y Arreglar, en el contenedor izquierdo del visor. Acepta `runId` o `productoId` para conservar la revisión exacta.

El asistente de pruebas identifica los ensayos disponibles y explica su cobertura. Una repetición crea una corrida nueva con evidencia propia. No modifica el circuito. El asistente de modificación selecciona operaciones soportadas, exige aprobación y hash de la revisión, trabaja sobre una copia y repite los controles aplicables. No puede relajar reglas ni afirmar que el producto funciona.

El centro usa `/api/pcbqa/ensayos`: ejecuta DRC, ERC, paridad, exportación de netlist, inspección estática y medidas cuando existen las entradas y el protocolo aplicables. Repite encaje si hay una ficha guardada para esa revisión y hash. SPICE, Monte Carlo y banco muestran qué modelo, escenario o medición falta; no se contabilizan como ejecutados. La repetición DRC de compatibilidad sigue siendo únicamente DRC. Más detalles en [Chat y agentes unificados](AGENTES-UNIFICADOS.md).

La IA recibe el paquete del hueco 5. La ejecución de motores y las herramientas CAD mantienen sus adaptadores existentes. Los agentes de desarrollo utilizados para implementar esta entrega son distintos de los asistentes del producto.

## Arranque local

Se requiere Node 24 para las herramientas TypeScript locales, Python/KiCad y las bibliotecas indicadas por los adaptadores. Los asistentes reutilizan por defecto el VibeProxy local del diseñador: `gpt-6.1-sol`, esfuerzo `high`, con modelo exacto, ID de respuesta y uso registrados. `PCBQA_ASISTENTE_PROVEEDOR=claude` selecciona expresamente Claude CLI; `PCBQA_CLAUDE_BIN` fija su ejecutable. No se cambia de proveedor ni se usa una respuesta de ejemplo ante un error. La aplicación muestra cuándo no está conectado.

En desarrollo:

```sh
npm run dev -- -p 3002 -H 127.0.0.1
```

La creación local no se expone públicamente. Para probar el build local con `npm start`, el adaptador de diseño admite habilitación explícita mediante `PCBQA_LOCAL_DESIGN=1`, junto con las comprobaciones de origen local:

```sh
npm run build
PCBQA_LOCAL_DESIGN=1 npm start -- -p 3004 -H 127.0.0.1
```

El flag no elimina la comprobación de origen ni autoriza despliegues, compras o fabricación.

## Criterios de aceptación

1. Crear nuevo no recupera silenciosamente la entrevista anterior. Reanudar conserva su sesión y artefactos.
2. Un proyecto aparece una vez en la biblioteca activa. Su historial mantiene todas las revisiones y los enlaces explícitos siguen abriendo la revisión pedida.
3. Archivar/restaurar no altera ningún hash del diseño o de sus reportes. Se puede acceder a un archivo mediante su enlace conservado.
4. El asistente de pruebas no dispone de operaciones de modificación. Una herramienta ausente o fallida conserva su estado y motivo.
5. El asistente de modificación rechaza una aprobación ausente, propuesta caducada o hash diferente. Conserva el original y no incorpora una hija idéntica como mejora.
6. Se comprueban por separado el acceso local y el estado del modelo; un planificador determinista no se presenta como llamada a un LLM.
7. Pasan `npm test`, `npm run typecheck`, `npm run lint` y `npm run build`. Se recorren las páginas y sus API con la app corriendo y se conservan los resultados reales de KiCad.

## Ampliación por incrementos

### Primer incremento: dimensiones explícitas en portadoras

El plan Raspberry debe utilizar las medidas compatibles que pidió la persona, en lugar de fijar siempre 140 × 90 mm. Se conservan el catálogo y las cotas admitidas por el constructor; una medida fuera del alcance, ambigua o sin cobertura no se sustituye por otra. La aceptación requiere casos en mm/cm, conversión de unidades, medidas imposibles y el enlace entre plan y CAD.

Las pruebas del primer incremento comprueban que `16 × 10 cm` produce un plan de `160 × 100 mm`, que cotas insuficientes, signos negativos, unidades ambiguas, una tercera medida y una precisión excesiva bloquean el plan. Se generó además una composición CM4 de dos bloques y se midieron 160 × 100 mm en los ocho elementos de su contorno CAD. Conserva una red por rutear y otra dependiente de zona; no constituye una portadora terminada. Esto solo demuestra interpretación y factibilidad nominal dentro del alcance rectangular existente. No demuestra encaje en una carcasa de altura desconocida, tolerancias de fabricación, espacio para flexibles ni funcionamiento de cámaras.

### Segundo incremento: módulo de cámaras

Elegir una referencia CM4 o CM5 y un módulo de cámara exacto. Conectar la selección de cámaras a los bloques CSI disponibles, comprobar mapa de pines y alimentación y generar el esquema por composición. Antes de ampliar el catálogo, cerrar un caso con ruteo, ERC/DRC/paridad, medidas del CAD y límites declarados. Las interfaces rápidas conservan su bloque probado; cualquier adaptación requiere sus comprobaciones.

Implementación del siguiente recorrido: Camera Module 3 Standard, CSI CAM0 y cable Standard-Mini sobre CM4/CM5, con configuración explícita en Crear, plan revisable, esquema nativo por subconjunto y verificación real. Ambos contornos miden 160 × 100 mm y conservan las seis señales CSI; CM5 no tiene diferencias de paridad. Continúan abiertos hallazgos DRC/ERC y la paridad de CM4. El alcance de generación y comprobación está integrado; el criterio de una portadora terminada no se declara satisfecho. Detalle y evidencia en [Cámaras, encaje y aprendizaje](CAMARAS-ENCAJE-APRENDIZAJE.md).

### Tercer incremento: encaje y aprendizaje

Conectar las mediciones del CAD con una envolvente rectangular, alturas de componentes, conectores y tolerancias con fuente. Registrar los resultados de variantes comparables. Una regresión puede estimar el orden de los intentos cuando supere una referencia heurística sobre diseños separados del entrenamiento. Las hijas de un mismo diseño pertenecen al mismo grupo de evaluación. La predicción no sustituye los verificadores geométricos, eléctricos ni el laboratorio.

Implementado en `/pcbqa/encaje` por revisión/hash: intervalos y fuentes, contorno KiCad, alturas declaradas, cables/conectores, márgenes e historial exacto. La priorización admite CAD nuevos sin DRC con una referencia explícita del mismo proyecto y reglas. La regresión se mantiene desactivada con `insuficiente_datos`; los ejemplos no entrenan. Hay comprobaciones positivas, límites incumplidos y datos faltantes, sin afirmar encaje de cuerpos XY ni montaje físico completo.

No se promete ahorro, capacidad de diseño universal ni funcionamiento físico sin las mediciones correspondientes. Los criterios pendientes de cámaras y de validación de la regresión permanecen abiertos; la interfaz muestra esas limitaciones.

## Evidencia de esta intervención

Los registros locales y la instantánea de hashes se conservan en `.pcbqa-state/limpieza-flujos-20261206/`. Los datos de ensayo nuevos deben rotularse como tales y archivarse al terminar el recorrido. El tablero local Base/Motores/Panel registra los comandos y resultados finales.

### Resultados observados del cierre

- Se archivaron reversiblemente 19 proyectos anteriores de ensayo y se conservaron activos los tres proyectos personales/legacy. Las pruebas nuevas de esta intervención también se archivaron. Restaurar y volver a archivar se ejercitó por HTTP.
- Instantánea de 750 archivos originales: ningún hash cambiado y ningún archivo ausente después de la limpieza y los ensayos.
- Dos consultas reales del nuevo asistente a `gpt-6.1-sol/high`, una por rol, con sus IDs y uso registrados. Sobre fixture propia: previsualización, rechazo sin aprobación, hija con reglas conservadas y comparación comparable; un reensayo crea otra corrida del mismo CAD.
- Crear una entrevista nueva obtuvo una pregunta real del agente. Otra prueba de termómetro USB generó CAD y completó DRC y ERC. Su primera respuesta de entrevista fue rechazada por una recomendación numérica sin respaldo; se conserva ese rechazo y el plan se preparó mediante la acción explícita del catálogo, sin relajar el validador ni atribuir una respuesta aceptada al modelo.
- Pruebas globales: 251 pasaron y una integración optativa quedó omitida. Typecheck, lint y build terminaron con código 0. Lint conserva un aviso previo de una rutina de auditoría local; no hay errores.
- Las evidencias locales están en `limpieza.json`, `originales-despues.json`, `recorrido.json`, `crear-demo.json`, `entrevista-inicial.json`, `contorno-medido.json` y los logs de comprobación. Los ensayos se rotulan como desarrollo y no autorizan fabricación.

- Build local probado con `PCBQA_LOCAL_DESIGN=1 npm start -- -p 3004 -H 127.0.0.1`: cinco entradas de página respondieron HTTP 200, API de biblioteca y diseñador 200 y origen externo rechazado con 403. El puerto temporal se detuvo al cerrar; desarrollo existente en 3002 se conservó.
- Reensayo real de un producto generado: 15 archivos transportados, incluidos esquema y tablas de bibliotecas; corrida nueva, mismo hash del CAD, DRC `no_findings` y comparación comparable. La repetición no ejecutó ERC ni paridad nuevos. Evidencia `reensayo-producto.json`.
- Estado final local: tres proyectos personales/legacy activos y 22 proyectos de ensayo archivados (19 anteriores y tres creados durante este recorrido). La limpieza es local; el código y los metadatos operacionales permanecen separados.
