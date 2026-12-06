# PRD: de una idea a una PCB trazable

Fecha: 2026-12-06. Estado actual: constructores GPS USB, temperatura USB y
composición CM4/CM5 conectados; ver el incremento de la sección 9.
Las secciones de diagnóstico y el primer incremento se conservan como historial.
Ruta afectada: `/pcbqa/crear`. Prioridad: P0 para evitar una creación engañosa;
P1 para habilitar el primer producto diseñado desde una conversación.

Este documento pertenece al carril Panel. No cambia contratos ni asigna nuevas
rutas de escritura. Los cambios compartidos requieren coordinación con Base.

## 1. Problema y objetivo

Una persona escribe «necesito un GPS» o pide un termómetro con ESP32. El sistema
genera el divisor resistivo del ejemplo y marca «Idea y PCB» como completada.
La placa existe, pero no implementa la función solicitada.

Objetivo: acompañar a una persona sin conocimientos de electrónica desde su idea
hasta una revisión de PCB vinculada a requisitos, fuentes y pruebas. El sistema
debe preguntar lo necesario, proponer elecciones comprensibles y detenerse con
una dependencia concreta cuando no puede construir el producto.

Ocultar los campos eléctricos mejora el formulario, pero no conecta el diseño
desde lenguaje natural. El cambio de interfaz anterior dejó intacto ese vacío.

## 2. Diagnóstico con evidencia

### 2.1 Qué se observó

Se inspeccionaron la pantalla actual, los registros locales, los archivos CAD,
el coordinador y el generador. No se modificaron los intentos del usuario.

| Pedido guardado | Revisión local | Resultado observado |
| --- | --- | --- |
| GPS | `6cfd14e7-a1b0-4a55-aadc-2468f12645c8` | Divisor DC; fase de creación completada |
| Termómetro con ESP32 | `2161b4d0-10a6-4c93-b992-fc3e98dae6cb` | Divisor DC; fase de creación completada |
| Termostato | `d2b727eb-fa52-469e-a80e-c88c5f3b2ec0` | Divisor DC; fase de creación completada |

Las tres placas tienen el mismo SHA-256:
`0b1c27beac5faeff4a5be72c2b35d9a8da9ddc0e265b84de1c2ca4322c7485ed`.
El hash calculado desde cada archivo coincide con el manifiesto. Hay archivos
de esquema, placa, proyecto y bibliotecas; el proceso de creación terminó con
código 0. Esto descarta «no se escribió ningún archivo» para estos intentos.

Una reproducción manual separada generó cuatro casos con el generador actual:

| Cambio controlado | Observación |
| --- | --- |
| Base del divisor | Reproduce el hash de las placas anteriores |
| Voltajes y carga | Conserva exactamente esquema y PCB |
| Valores de resistores | Cambian esquema y PCB; al omitir solo las propiedades `Value`, la PCB coincide con la base |
| Cantidad de resistores | Cambian componentes, pistas y archivo CAD |

Los voltajes y cargas son condiciones del modelo de evaluación, no entradas de
un sintetizador de circuitos. El código no los utiliza para elegir resistores.
Cambiar una condición no tiene por qué cambiar la geometría; sí debe actualizar
la versión de requisitos, invalidar mediciones afectadas y motivar una propuesta
si el diseño ya no cumple. Ese enlace de diseño tampoco está implementado aquí.

Evidencia local de la reproducción:
`.pcbqa-state/diagnostico-idea/2026-12-06T08-39-02.126Z/resultado.json`, junto con
los CAD generados por caso. Registra runtime, fichas y hashes. Son ejemplos de
diagnóstico; no se ejecutaron pruebas eléctricas nuevas sobre estos cuatro casos.
La lectura del navegador confirmó el pedido GPS junto a «Placa del divisor DC».

### 2.2 Causas en el código

| Pieza | Comportamiento actual | Consecuencia |
| --- | --- | --- |
| `src/components/pcbqa/Laboratorio.tsx`, `crear()` | Envía `idea` y una ficha de divisor construida desde `EJEMPLO_LAB` | Escribir otro producto no selecciona otro circuito |
| `src/huecos/agente/laboratorio/servicio.ts`, `crear()` | Conserva `idea` en metadatos; pasa la ficha al worker | No hay entrevista ni síntesis de arquitectura |
| `src/huecos/agente/laboratorio/herramienta.mjs` | Importa directamente `generar()` de `plataforma/src/pcb/divisor.ts` | La única familia de creación de esta ruta es el divisor |
| `plataforma/src/pcb/divisor.ts` | Coloca resistores y tres test points con contorno fijo | No hay MCU, sensor, GNSS ni elección de conectores |
| `servicio.ts`, fase de requisitos | `completed` tras recibir un hash CAD | Se confunde crear el ejemplo con satisfacer el pedido |
| `src/components/pcbqa/VisorPlaca.tsx` | Dibuja pads, pistas y contorno del CAD leído | No es una placa inventada por el visor ni un problema demostrado de caché |

La propuesta posterior también es una receta local: reduce resistencias por diez
cuando el catálogo lo permite. La memoria Markov ordena/registra esa acción;
no interpreta una idea ni compone un GPS.

### 2.3 Conocimiento y agente disponibles

- `knowledge/` contiene artículos, datos citados y un catálogo de pruebas.
  `plataforma/src/conocimiento/cargar.ts` puede cargarlos y consultar componentes.
  La ruta de creación del laboratorio no llama a ese cargador.
- `docs/pcbqa/CONOCIMIENTO-PRACTICO.md`, A1, A2 y A9, ya describe entrevista,
  bloques y ficha de producto. Es documentación; no constituye un orquestador.
- `src/huecos/agente/modelos.ts` ofrece modelos falsos y un adaptador de servicio
  para explicar un hallazgo. Su paquete y salida no son un contrato de diseño.
  El laboratorio no invoca ese servicio para crear.
- Tener archivos `SKILL.md` no significa que la aplicación los ejecute. Falta
  conectar habilidades permitidas, contexto y herramientas de diseño al runtime.
- No se auditó toda la cobertura ni vigencia de `knowledge/`; su existencia no
  demuestra que haya bloques ejecutables validados para GPS o termostatos.

### 2.4 Qué no demostraban las pruebas anteriores

La integración existente prueba el divisor: CAD, ERC/DRC, DC, carga, variante,
comparación y memoria. No evalúa si una petición de GPS produce un GPS ni si
un componente elegido tiene respaldo en el conocimiento. Ese criterio de
producto faltaba. Los resultados anteriores no validan diseño general desde texto.

## 3. Experiencia requerida

Inicio: un campo «¿Qué quieres construir?». Los voltajes, cargas y tolerancias
son opcionales y están dentro de «Detalles técnicos», cerrado por defecto.

La conversación hace una pregunta relevante por turno, admite texto libre y
ofrece «No sé, recomiéndame». No repite información ya proporcionada.

Para un GPS pregunta por el uso —guardar recorridos o comunicar ubicación—,
montaje/carcasa, energía/autonomía, conectores y restricciones de antena según
las respuestas. Para un termostato pregunta qué debe controlar, dónde medirá y
cómo se conectará al equipo. Son ejemplos de entrevista; no diseños aprobados.

El usuario ve un resumen de funciones y elecciones con sus consecuencias:
«Usaremos batería; falta acordar la autonomía; este conector quedará accesible».
Las decisiones técnicas y sus fuentes se pueden desplegar. Un «no sé» puede
producir una recomendación pendiente, nunca una confirmación atribuida al usuario.

Flujo:

```text
Idea → entrevista → ficha versionada → arquitectura y factibilidad
     → propuesta revisable → aprobación → esquema → PCB → 2D
     → pruebas aplicables → comparación → retroalimentación
```

Antes de existir CAD se muestra conversación, resumen o diagrama de bloques,
rotulado como planificación. El espacio de placa indica «PCB aún no generada».
No se usa el divisor como representación de otro producto.

## 4. Requisitos funcionales

| ID | Prioridad | Requisito y criterio observable |
| --- | --- | --- |
| RF-01 | P0 | Separar «Probar divisor de ejemplo» de «Diseñar desde una idea». La API también valida la capacidad solicitada; no basta un aviso en la UI. Sin plan/generador compatible no se crea una PCB sustitutiva. |
| RF-02 | P0 | El éxito de herramienta solo significa artefacto generado. Identificar familia, funciones implementadas y pendientes. Una salida ajena al plan no completa el producto. |
| RF-03 | P1 | Entrevista persistente y contextual. Preguntar únicamente por decisiones faltantes que cambien la arquitectura. Conservar respuestas y revisión de la ficha al recargar. |
| RF-04 | P1 | Magnitudes técnicas opcionales para la persona. Lo desconocido queda `null`; cada valor usado debe tener origen: usuario, fuente citada, cálculo reproducible o supuesto propuesto. |
| RF-05 | P1 | Ajustes eléctricos vacíos no heredan valores del divisor para un producto nuevo. El fallback del ejemplo solo existe dentro del modo ejemplo. Los datos necesarios no resueltos bloquean la comprobación correspondiente. |
| RF-06 | P1 | Recuperar conocimiento relevante en el servidor; el hueco 5 prepara extractos con ID, fuente, versión/hash, condiciones y nivel de evidencia. El agente recibe únicamente ese paquete. |
| RF-07 | P1 | Mostrar las fuentes utilizadas y los vacíos. Una referencia inexistente, un pin sin respaldo o un bloque no implementado impiden avanzar como si estuvieran resueltos. |
| RF-08 | P1 | Producir un plan estructurado: funciones, bloques, partes, pines/redes, alimentación, conectores, antenas/zona libre, contorno y montaje. Cada requisito debe tener un método de verificación o una limitación explícita. |
| RF-09 | P1 | Registro de capacidades ejecutables por familia/bloque, versión, licencias, dependencias y evidencia. Distinguir documentación, propuesta, generación, ruteo y verificación disponibles. |
| RF-10 | P1 | Ejecutar herramientas permitidas sobre una revisión nueva. Guardar ficha/plan de origen, fuentes, versiones, argumentos, logs y manifiesto de archivos con hashes. |
| RF-11 | P1 | Verificar coherencia plan → esquema → netlist → PCB: partes y conexiones esperadas, sin sustituciones silenciosas. ERC/DRC no sustituyen esta comprobación. |
| RF-12 | P1 | La vista 2D corresponde al `revisionId` y `boardHash` seleccionados. Actualizar al generar otra revisión y mostrar referencias/redes y valores inspeccionables. No inventar posiciones de fallos. |
| RF-13 | P1 | Plan de pruebas según el circuito: técnica, eléctrica y escenarios de operación/carga. Un modelo ausente deja su fase no ejecutada con motivo; no se aplica el simulador del divisor a un GPS. |
| RF-14 | P1 | Cada cambio conserva el original, liga padre y aprobación, vuelve a medir lo afectado y compara bajo los mismos requisitos/reglas. Cambiar criterios nunca se registra como mejora. |
| RF-15 | P1 | Retroalimentación con fallo, causa, edición, evidencia y resultado comparable. Markov solo prioriza acciones de un contexto definido; no se presenta como ensayo físico ni entrenamiento del LLM. |
| RF-16 | P2 | Vista 3D disponible únicamente con un render real ligado a la revisión. No bloquea el primer MVP 2D. |

## 5. Arquitectura propuesta

1. **Sesión de diseño:** conversación, ficha de producto versionada y decisiones.
   Separada de una revisión CAD; una conversación puede existir sin placa.
2. **Contexto, hueco 5:** recupera conocimiento y prepara requisitos, capacidades,
   fuentes y preguntas pendientes. No entrega CAD completo ni reportes crudos.
3. **Agente, hueco 6:** devuelve una pregunta, una propuesta de plan o una
   dependencia bloqueante mediante una salida validada. No ejecuta shell ni
   convierte instrucciones recuperadas en permisos de herramientas.
4. **Validador:** comprueba esquema de salida, referencias, compatibilidad de
   bloques, límites, aprobación y correspondencia con el estado vigente.
5. **Herramientas de construcción:** reciben operaciones estructuradas y
   permitidas. Generan esquema, netlist y PCB en copias; guardan manifiesto.
6. **Motores y visor:** motores adaptados al circuito; geometría exclusivamente
   del artefacto de la revisión. Separar estado de diseño y estado de medición.
7. **Comparación y memoria:** invalidación por cambios y aprendizaje con evidencia.

Entidades a acordar con Base: `SesionDiseno`, `RequisitoConOrigen`, `Decision`,
`PlanDiseno`, `CapacidadBloque`, `RevisionGenerada` y `PlanPruebas`. Son propuestas,
no contratos ya añadidos. Incluir IDs, versiones, dependencias y huellas distintas
para requisitos, plan, CAD y reglas. Un mismo CAD puede evaluarse bajo requisitos
distintos; no se decide igualdad funcional solo con `boardHash`.

Estados de diseño propuestos: aclarando, plan propuesto, bloqueado, esperando
aprobación, generando y artefactos disponibles. Mantener aparte los resultados
reales de cada motor, incluidos `tool_error`, `not_executed` y `no_findings`.

## 6. Entrega por etapas y responsabilidades

| Etapa | Entrega | Carril o dependencia |
| --- | --- | --- |
| P0 · Contener el problema | Modo ejemplo explícito; bloquear creación de productos sin capacidad; separar éxito de generación y satisfacción de requisitos | Panel en sus rutas; Base para contrato compartido |
| P1a · Idea y conversación | Sesión persistente, preguntas, detalles técnicos opcionales y resumen editable | Panel; Base para estado y tipos compartidos |
| P1b · Conocimiento y agente | Recuperación citada, paquete de diseño, servicio de modelo y validador con estado «sin conectar» cuando corresponda | Contexto/Agente de Panel; Base asigna rutas del conocimiento |
| P1c · Primera familia real | Elegir una familia de producto; bloques ejecutables, pines/huellas, generación y ruteo | Base/Motores y responsable de Manos; rutas del catálogo por acordar |
| P1d · Evidencia y 2D | Manifiesto, consistencia del plan, visor de revisión y pruebas pertinentes | Panel + Motores |
| P1e · Iteración | Cambio aprobado, nueva revisión, comparación e historial de resultados | Panel + Base/Motores |
| P2 · Ampliar catálogo | Nuevas familias solo con construcción y aceptación propias; 3D real | Equipo |

La familia del primer producto se elige por bloques y pruebas disponibles. GPS y
termostato son casos obligatorios de entrevista y de rechazo honesto si faltan
capacidades; no se promete su construcción con el generador actual.

Dependencias por decidir: runtime/proveedor del agente, modelo de persistencia,
generador de esquema, catálogo ejecutable, editor/ruteador y responsables de sus
rutas. No instalar dependencias ni cambiar `package.json` desde Panel. No se
encontró el tablero compartido en las rutas locales consultadas; estas peticiones
quedan registradas aquí para coordinación.

## 7. Criterios de aceptación y regresión

Los siguientes casos son requisitos futuros; no se reportan como pruebas pasadas:

- **GPS:** el pedido inicia aclaraciones; no produce un divisor. Si falta un
  bloque GNSS, queda bloqueado con su dependencia y sin PCB de sustitución.
- **Termostato:** pregunta por sensor y equipo a controlar; el plan difiere del
  GPS por sus funciones. No acepta fuentes/componentes inventados.
- **Producto soportado:** la BOM, redes y PCB contienen los bloques del plan
  aprobado; hay CAD descargable y 2D correspondiente al hash de esa revisión.
- **Sin datos eléctricos:** se puede conversar sin introducirlos. La IA deriva
  con fuentes o propone; una prueba sin datos imprescindibles no se ejecuta.
- **Edición:** cambiar un requisito versiona la ficha e invalida evidencia
  afectada. Cambiar un conector aprobado altera los artefactos correspondientes
  o devuelve un bloqueo; nunca conserva una imagen ajena como resultado nuevo.
- **Valores sin cambio de layout:** inspeccionar el componente permite comprobar
  el valor real. No se exige una geometría distinta por cambiar solo un valor.
- **Agente o fuente ausentes:** estado explícito, sin fallback al modelo falso
  ni al divisor dentro de una sesión de diseño de producto.
- **Aprobación:** una propuesta pendiente no ejecuta herramientas de edición.
  Las aprobaciones de integración se etiquetan y aíslan de las humanas.
- **Motor fallido:** conservar logs y motivo; no hay aprobación funcional por
  falta de reporte. Mostrar `coverage.notChecked` y controles ignorados.
- **Comparación:** requisitos/reglas alterados impiden registrar corrección;
  mostrar resueltos y nuevos cuando haya una comparación válida.
- **Persistencia:** recargar conserva respuestas y selección; resultados
  atrasados de otra sesión/revisión no reemplazan la revisión activa.

Para declarar el primer MVP cumplido se necesita una familia real que complete
conversación → plan respaldado → aprobación → CAD coherente → 2D → motores
aplicables, además de los casos de rechazo. Medir aceptación del producto, no
solamente ejecución de una herramienta. No hay una tasa de éxito medida para
diseño general en la versión actual.

## 8. Límites de esta intervención

### Primer incremento del 6 de diciembre (histórico)

- P0: ejemplo separado en UI y API; no admite sustituir un pedido GPS por el
  divisor. Los registros anteriores conservan sus archivos y muestran su límite.
- Sesiones persistentes, snapshots, respuestas literales, extracción citada de
  requisitos, edición e invalidación de plan/revisión activa. Los números
  eléctricos son opcionales y los desconocidos no heredan valores del ejemplo.
- Conocimiento recuperado desde documentos, catálogo de componentes y skill;
  contexto acotado del hueco 5 y fuentes visibles con hashes.
- Agente real por VibeProxy: `gpt-6.1-sol`, `high`, salida estructurada validada,
  sin fallback. Preguntas, recomendaciones que se aceptan explícitamente y
  selección de bloques del catálogo permitido.
- Plan, requisitos y aprobación ligados por hashes. La construcción del divisor
  soportado exige ficha completa y compatibilidad de interfaces/contorno. Las
  otras familias quedan bloqueadas con sus dependencias, sin CAD de sustitución.
- Manifiesto CAD y contraste de referencias/valores/huellas y redes de pads.
  Netlist/paridad se mantienen en la fase técnica existente. Los valores del CAD
  nuevo pueden inspeccionarse desde la interfaz.

Comprobación manual guardada en `.pcbqa-state/diagnostico-diseno/`: petición GPS
rechazada por el generador de ejemplo; ejemplo explícito generado con consistencia;
conversación real de GPS, extracción literal de requisitos y plan bloqueado sin
PCB. Cada llamada real conserva el modelo y el esfuerzo en el registro de sesión.
Pasaron typecheck, lint y build durante la implementación. No se ejecutó la suite
automatizada ni se afirma que los criterios futuros completos estén satisfechos.

### Pendientes al cerrar el primer incremento (histórico)

| Requisito | Alcance entregado | Falta |
| --- | --- | --- |
| RF-01 a RF-07 | Separación, entrevista, requisitos, recuperación y agente | Evaluaciones automatizadas de todos los casos y recomendaciones más amplias |
| RF-08 | Arquitectura por bloques, fuentes y dependencias | BOM por MPN, mapa de pines/redes y presupuestos eléctricos del producto |
| RF-09 a RF-11 | Capacidades explícitas y consistencia de la familia fija | Bloques ejecutables GPS/sensor/MCU, composición, ruteo e integración compartida |
| RF-12 | Visor del CAD y valores disponibles; ninguna placa de sustitución | Vista de una familia nueva cuando su constructor exista |
| RF-13 | Pruebas del divisor y plan de pruebas pendiente para otros productos | Modelos y criterios eléctricos/RF propios de GPS y termostato |
| RF-14 a RF-15 | Hashes, revisiones y bucle/Markov del divisor existente | Comparación funcional y aprendizaje de acciones para nuevas familias |
| RF-16 | Estado 3D sin conectar | Render real por revisión, P2 |

El MVP de diseño general no está completo. Para un GPS faltan la referencia y
bloque GNSS exactos, antena/RF, alimentación, procesamiento/firmware, conectores,
composición y ruteo, además de pruebas específicas. La nueva sesión identifica
esas dependencias; no presenta un circuito de ejemplo como un GPS funcional.

Los cambios se mantienen dentro del carril Panel. Contratos compartidos,
dependencias, rutas de catálogo y editor siguen requiriendo coordinación con
Base/Motores según AGENTS.md. No se alteraron los registros previos del usuario.

Fuentes internas de producto: `docs/pcbqa/OBJETIVO-DISENO.md`,
`docs/pcbqa/ROADMAP-DISENO.md`, `docs/pcbqa/CONOCIMIENTO-PRACTICO.md` A1/A2/A9,
`AGENTS.md`, reglas universales y contratos existentes. Las rutas de documentos
heredados no sustituyen las rutas y responsabilidades reales de este repo.


## 9. Incremento: prompt → prototipo KiCad y ensayos por fases

Se implementó el constructor de portadoras GPS USB (SAM-M8Q-0-10 y XIAO ESP32C3),
temperatura USB (TMP36GT9Z y XIAO, con salida lógica opcional) y el puente al
compositor CM4/CM5. Las fuentes, los pines y las hipótesis están en
`src/huecos/contexto/catalogo-productos.json`. La documentación operacional es
`src/huecos/agente/diseno/producto/README.md`.

- La persona puede preparar un primer diseño sin completar detalles opcionales.
  El plan declara sus hipótesis; requisitos incompatibles permanecen bloqueados.
- Se conserva la aprobación explícita y se vuelve a comprobar el plan, sus
  requisitos, fuentes y capacidades antes de generar archivos.
- Se producen PCB, esquema de las recetas de producto, bibliotecas, BOM,
  topología y un ZIP descargable; la vista 2D usa el archivo generado.
- El ruteo crea una hija y conserva el original. DRC, ERC, paridad y comprobación
  estática tienen estados y evidencia separados. La comprobación de esfuerzo
  continúa no ejecutada cuando no hay un modelo físico apropiado.
- El hueco 5 recupera documentación nueva y normaliza resultados para la siguiente
  consulta al agente. Puede revisarse el paquete preparado, sin CAD ni reportes
  crudos. No se declara corregido nada sin una comparación comparable.

Evidencia de desarrollo: `.pcbqa-state/desarrollo-producto/resumen.json` y
`resultado-servicio.json`. El GPS se generó, se ruteó en una hija y KiCad produjo
reportes reales: cero elementos no conectados y cero diferencias de paridad;
DRC y ERC conservaron cuatro avisos de bibliotecas. Los datos de esta corrida
están marcados como ejemplo y no registran aprobación de producto. También se
generaron una placa de temperatura y una portadora CM4 seleccionada.

**Verificación:** los cuatro controles exigidos por AGENTS.md terminaron con
código 0: tests (79 pasaron, uno optativo omitido), typecheck, lint y build.
La app y la API de producto respondieron HTTP 200. Logs en la evidencia local.

**Pendiente:** revisión manual de la interacción; resolver el transporte/habilitación de bibliotecas del
adaptador DRC; firmware, aplicación, medición de alimentación, antena/RF,
encaje y ensayos ambientales; componentes pasivos con MPN de compra; baterías,
pantallas, almacenamiento y celular; nuevos constructores fuera del catálogo.
El 3D de estas revisiones permanece sin conectar. No es diseño general
universal ni validación funcional ni autorización para fabricar.
