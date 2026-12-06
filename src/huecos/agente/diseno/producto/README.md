# Diseño desde una idea: constructores ejecutables

## Flujo disponible

`/pcbqa/crear` → idea → entrevista con VibeProxy (`gpt-6.1-sol`, `high`) → plan con fuentes, componentes e hipótesis → aprobación humana → proyecto KiCad → geometría 2D → ruteo en hija → DRC / ERC / paridad / comprobación estática → revisión de resultados → propuesta de reparación → aprobación de la operación → hija reparada y comparación.

**Un solo prompt** («Crear la PCB», acción `crear_desde_prompt`): el agente lee el prompt una vez y extrae requisitos citando texto literal, el planificador prepara el plan con las decisiones abiertas como hipótesis y, si queda sin bloqueos, se construye y mide. Pulsar el botón es la aprobación humana del plan y queda registrada en la sesión. Un plan bloqueado no se construye. Guion de demo: [`docs/pcbqa/DEMO-PIEZA-PERSONALIZADA.md`](../../../../../docs/pcbqa/DEMO-PIEZA-PERSONALIZADA.md).

**Proveedor del agente:** VibeProxy por defecto. Con `PCBQA_DISENO_PROVEEDOR=claude` se usa Claude Code local (`claude -p`, sin herramientas, paquete por stdin, mismo contrato zod). `npm run demo` verifica dependencias y arranca con Claude.

**Preparar primer diseño** permite revisar un candidato sin completar todas las decisiones opcionales. No equivale a haber confirmado esos datos. La aceptación del plan es el paso explícito antes de construir. Las medidas, carga y tensiones no se exigen al usuario para las recetas de producto: sus decisiones eléctricas están documentadas en el catálogo y sus límites permanecen visibles.

Las conversaciones anteriores que quedaron bloqueadas pueden usar **Volver a revisar el plan**. El plan antiguo no se aplica con fuentes o capacidades distintas: se vuelve a calcular y requiere nueva aprobación.

## Capacidades reales

| Constructor | CAD producido | Alcance |
| --- | --- | --- |
| `gps-usb` | Esquema y portadora de XIAO ESP32C3 + SAM-M8Q-0-10 con antena integrada, desacoplo, planos GND, área sin pistas bajo GNSS | Prototipo USB con UART cruzada; hardware para consulta cercana. Firmware, recepción RF y aplicación pendientes. |
| `temperatura-usb` | Esquema y PCB de XIAO + TMP36GT9Z; desacoplo y salida lógica opcional para una interfaz externa | Medición analógica y salida de control de baja tensión. No controla directamente cargas ni red. |
| `cm4io` / `cm5io` | PCB, proyecto, reglas e informe mediante el compositor existente de `plataforma/src/diseno/` | Una fuente por placa. Sin esquema por composición, ni ruteo automático de pares rápidos. |
| Divisor DC | Se conserva el laboratorio anterior | Es una familia independiente. No sustituye a un GPS ni a un termostato. |

Las recetas de producto no implementan batería, cargador, pantalla, microSD, enlace celular ni variantes arbitrarias de conectores. Un requisito incompatible deja el plan bloqueado con su dependencia concreta. No es un diseñador universal ni un resultado listo para fabricar.

## Fuentes y conocimiento

- `src/huecos/contexto/catalogo-productos.json`: pines y fuentes primarias, separados de propuestas de ingeniería.
- `src/huecos/contexto/conocimiento-diseno.ts`: paquete del hueco 5, catálogo ejecutable, bloques CM4/CM5 y recuperación acotada de Markdown nuevo bajo `knowledge/`.
- `src/huecos/contexto/evidencia-producto.ts`: devuelve estados y hallazgos normalizados con mensaje exacto, código y puntero. El agente no abre CAD ni reportes originales.
- El hash de la fuente del constructor incluye su implementación. Un cambio exige preparar y revisar otro plan.

Las huellas proceden de KiCad 10 y se distribuyen dentro del proyecto con atribución y hash de origen. La huella XIAO utiliza los contactos castellados 1–14; los contactos inferiores de servicio y batería no se utilizan. Las redes de esquema y PCB provienen de la misma topología; los pines sin uso llevan nombres de red que KiCad puede contrastar en paridad.

## Ejecución local

El servidor llama herramientas fijas, sin shell ni código generado por el modelo, con entorno acotado y límites de tiempo/salida. Cada operación guarda `proceso-<nombre>.json`, stdout y stderr. Estos nombres no colisionan con los reportes originales del motor.

- Node 24+ (`PCBQA_NODE`, o el Node del servidor).
- KiCad 10 y sus bibliotecas (`PCBQA_KICAD_CLI` según el adaptador existente).
- Python de KiCad con `pcbnew`: `PCBQA_KICAD_PYTHON`; ruta macOS detectada por defecto. El puente abre y normaliza el CAD antes de congelar sus hashes.
- Freerouting **2.6.0**: `~/.cache/drc-freerouting/freerouting-2.6.0.jar`, SHA256 `a2929fe37767a71d119f52ac99a1615a9aa2b0538742fa514ddafd72a7785729`.
- Java **25**: `PCBQA_JAVA` o `/usr/bin/java`. El adaptador comprueba la versión y desactiva GUI, servidor API y telemetría con `--usage_and_diagnostic_data.disable_analytics=true`.

No se descarga software ni se sube CAD durante una petición. En otra máquina deben prepararse esas dependencias. El ruteo crea una hija con su `origen.json`; la base y sus hashes permanecen intactos. No se presenta un cambio de `rulesHash` como mejora.

## Reportes y límites

El adaptador de producto conserva el contrato y almacén de corridas existentes. DRC, ERC y paridad usan copias completas con esquema y bibliotecas locales, manifiesto de entradas, configuración KiCad aislada y reportes originales. Las comprobaciones ausentes dicen `not_executed`. La comprobación eléctrica de estas recetas es estática: rangos nominales y topología. No ejecuta SPICE ni afirma comportamiento bajo carga. Markov no sustituye un ensayo físico o un modelo eléctrico.

El ZIP contiene PCB, esquema cuando existe, proyecto, tablas, bibliotecas locales, BOM, topología y atribución. El manifiesto y los reportes se descargan por separado con claves fijas del servidor.

La corrida local de desarrollo está en `.pcbqa-state/desarrollo-producto/resultado-servicio.json`. Sus datos están rotulados `isSampleData: true`. Produjo el proyecto GPS, su hija ruteada y resultados reales de KiCad; no registra aprobación de producto. DRC y ERC conservaron avisos de bibliotecas. El diagnóstico posterior localizó la causa en nuestro generador: se había retirado la versión de formato de las bibliotecas de huellas independientes. No se atribuye el fallo al issue upstream #23222. La corrección y las nuevas mediciones se describen al final; los reportes históricos permanecen intactos. No se excluyeron comprobaciones.

Se ejecutaron los cuatro controles exigidos por AGENTS.md: `npm test` (79 tests pasaron, uno de integración optativa omitido), `npm run typecheck`, `npm run lint` y `npm run build`, todos con código 0. Los logs están en `.pcbqa-state/desarrollo-producto/`. La ruta y la API del producto respondieron HTTP 200 con la app local. La revisión del navegador se realizó después sobre la sesión GPS del usuario; el registro vigente se describe a continuación.

## Cómo extender

1. Registrar componente exacto, pines, huella y fuentes en el catálogo del carril correspondiente. Una entrada de documentación no se marca construible por sí sola.
2. Implementar un constructor o adaptador de composición con topología y límites verificables; añadir su ficha al contrato interno `construccion.ts`. El modelo nunca entrega scripts para ejecutar.
3. Incluir la nueva capacidad en el paquete del hueco 5 y en el plan, con restricciones y pruebas pendientes.
4. Construir una revisión aislada con aprobación y recoger evidencia de KiCad. Solo entonces anunciar esa capacidad.
5. Pedir a Base cualquier cambio de contrato compartido o dependencia. No modificar rutas ajenas.

## Recorrido y revisión del GPS (2026-12-06)

Para las recetas de producto, **Aprobar, generar y comprobar PCB** genera el CAD, rutea una hija, ejecuta DRC/ERC/paridad/estática e inspecciona CAD y netlist. Cada paso guarda resultados; la interfaz consulta el estado mientras la solicitud está activa. Una avería de herramienta detiene los pasos posteriores y queda visible. Los hallazgos no se ocultan. Raspberry conserva el alcance de su compositor, sin esquema ni ruteo de interfaces rápidas.

**Regenerar y comprobar el plan aprobado** reutiliza la aprobación existente solo si se conservan el plan, sus fuentes y requisitos. La fecha de aprobación original se conserva. No cambia componentes, reglas ni hipótesis para hacer desaparecer hallazgos.

La revisión inicial del GPS tenía 18 entradas de conexiones pendientes. El recorrido del navegador produjo una revisión ruteada con 29 segmentos, DRC sin errores y 4 avisos de bibliotecas; ERC conserva 4 avisos y paridad no tiene entradas. Esto no implica funcionamiento.

- `inspeccion.ts`: contrasta los pads del CAD y una netlist nueva exportada por KiCad con el pinout documentado, sin consultar BOM ni topología del generador. Devuelve coincidencias, aspectos para revisar y pendientes con puntero de evidencia.
- `inspeccion-v2.json` conserva hashes de PCB, esquema y netlist, versión de KiCad y limitaciones. La revisión inicial v1 se conserva donde se ejecutó; v2 corrige la lectura de nombres de red de zonas de KiCad 10. No se reescriben reportes previos.
- La estática `pcbqa-static-product-v2` usa pads reales y exige redes explícitas: dos pines ausentes nunca cuentan como conectados. El valor nominal del riel sigue siendo una hipótesis, no una medida.
- `geometria-producto.ts` extrae cuerpos y serigrafía reales, y dibuja solo polígonos rellenados de zonas. No representa un keepout ni el contorno sin relleno como un plano conductor.
- La interfaz distingue colocación, pistas y conexiones pendientes medidas por DRC. Incluye el informe, netlist, limitaciones y localización de observaciones en la PCB.
- Hueco 5 entrega únicamente el resumen validado de inspección y sus punteros; el agente sigue sin recibir CAD ni netlist crudos.

**Pendiente de diseño:** C1 está a 4,63 mm del cuerpo del SAM-M8Q; el manual UBX-16018358 R07 §2.6 recomienda una separación de 10 mm. La posición debe revisarse junto con el desacoplo. No se aplicó silenciosamente un cambio de layout. Alimentación en arranque, RF, acceso al USB, montaje, firmware, aplicación y banco siguen pendientes. La PCB no se presenta como lista para fabricar.

Evidencia reproducible local: `.pcbqa-state/auditoria-gps/resumen.json`; reportes originales en las revisiones allí identificadas. Los tests de inspección utilizan datos sintéticos explícitos.

## Reparaciones verificables (2026-12-06)

La sección **Reparar y volver a comprobar** prepara una operación concreta con hash de propuesta, PCB, reglas, requisitos y versión del operador. La casilla de aprobación autoriza esa operación sobre una copia. No reutiliza la aprobación del plan como permiso para un cambio de layout.

| Operación disponible | Evidencia y alcance |
| --- | --- |
| Completar ruteo | Entradas reales `unconnected_items` de KiCad. Se intenta llegar a cero; no se promete que el autoruteo pueda conseguirlo. |
| Separar C1 del SAM-M8Q | Geometría real de cuerpos y pads, inspección del manual §2.6. Solo disposición superior compatible, movimiento vertical de hasta 20 mm y dentro del contorno. Margen propuesto de 0,5 mm en cuadrícula de 0,25 mm; no es un resultado del motor. |

La hija se enruta con el adaptador fijado y repite DRC, ERC, paridad, estática e inspección. La incorporación exige objetivo medido, corridas comparables, reglas y cobertura conservadas, ausencia de hallazgos DRC nuevos, paridad/estática sin diferencias y conservación de las coincidencias de inspección. Un cambio del conjunto ERC exige revisión. Los archivos del proyecto distintos de la PCB permanecen idénticos. El original se comprueba por hashes.

Un error de herramienta o una regresión conserva la base activa y guarda la candidata y el motivo. Un reintento después de un error genera una propuesta nueva que requiere aprobación. Repetir una solicitud ya terminada devuelve el mismo resultado, sin crear otra hija. La interfaz consulta el progreso y presenta objetivo antes/después, comparabilidad y conteos DRC separados: únicamente `resolved` cuenta como hallazgo DRC corregido. `moved` y `rules_changed` nunca se presentan como mejora.

El hueco 5 prepara la operación y el resumen de retroalimentación. El agente recibe ese paquete validado, sin CAD, netlist ni reportes crudos; no entrega código ejecutable. El trabajador CAD utiliza el puente fijo de KiCad. Propuesta, resultado, comparación y movimiento quedan en `reparaciones-producto/<id>/` y en las revisiones involucradas. Pueden descargarse el resultado, la comparación, el movimiento y el proyecto de la candidata mediante claves fijas.

Ensayo local del operador C1: revisión de desarrollo `57d7dc7d-4a35-4cd3-8458-facc0b25e77d`, `isSampleData: true`, aprobación rotulada `ensayo_de_desarrollo`. Separación 4,625 → 10,625 mm; misma configuración, cero hallazgos DRC nuevos, cero `resolved`, un aviso `moved`. No se corrigieron los avisos de bibliotecas. Se comprobaron idempotencia, rechazo sin aprobación/hash incorrecto y conservación del original. Registro: `.pcbqa-state/reparacion-producto/validacion.json`.

El ensayo de conexiones pendientes produjo `bd1ae3e8-9e87-4c3b-a729-6883a5ca5e76`: 18 → 0 entradas, 18 `resolved`, cero hallazgos nuevos y original intacto. La API local se ejercitó con una sesión de ejemplo: propuesta, rechazo HTTP 400 sin aprobación, progreso observable con base activa, hija incorporada y resumen del hueco 5 de 32 509 bytes. Evidencia en `api.json`. La sesión real conserva su PCB; su propuesta C1 está preparada para revisión humana (`propuesta-real.json`). No se atribuyó aprobación humana a los ensayos.

Controles del cambio: `npm test` (93 pasaron, uno omitido), `npm run typecheck`, `npm run lint`, `npm run build` y `git diff --check`, todos con código 0. Logs locales en `.pcbqa-state/reparacion-producto/`. Se comprobó la API con la app corriendo en 3002; este cambio no se recorrió en un navegador.

Esta capacidad no repara cualquier circuito. Los problemas sin operador permanecen pendientes. En particular, la separación geométrica no demuestra desacoplo, presupuesto de alimentación, RF, firmware ni funcionamiento físico. Mover C1 alarga su conexión; su eficacia eléctrica requiere validación adicional y se muestra como riesgo antes de aprobar.


## Estado actual: ciclo del agente y cierre CAD (2026-12-06)

El usuario autorizó el movimiento concreto de C1 y solicitó que las reparaciones se encadenaran automáticamente a través del agente de la plataforma. Los apartados anteriores conservan el historial; la implementación actual añade autorización inicial de alcance acotado, sin pedir una nueva casilla por cada intento.

### Generación, bibliotecas y evidencia

- Las bibliotecas `.kicad_mod` independientes conservan `(version 20260206)`; el formato incrustado en la PCB se trata por separado. La ausencia de esa cabecera hacía que KiCad interpretara los arcos modernos como un formato antiguo. Recuperarla en una copia cerró los 4 avisos DRC y los 4 avisos ERC sin excluir reglas.
- `motor.ts` transporta el proyecto completo, acotado a 512 archivos/64 MiB, sin enlaces; registra hashes de todas las entradas, versión exacta, argv fijo, tiempos, stdout/stderr y bytes originales del reporte. Configura las bibliotecas en un perfil privado; no cambia KiCad global. La normalización ERC conserva mensaje, código, exclusión y puntero por hoja.
- `recomprobarProducto` recupera las cabeceras de estas recetas en una revisión nueva y repite DRC/ERC/paridad/estática/inspección sin modificar PCB, esquema ni reglas. Si cambia la receta histórica del hash de reglas, la comparación queda no comparable; no se cuentan correcciones ficticias.
- La posición inicial nueva de C1 incluye la separación geométrica; J1 del control externo de temperatura se coloca 3 mm más abajo para evitar el conflicto medido con el XIAO. Los originales existentes no se recolocan. GPS y temperatura/control generados de nuevo cerraron las comprobaciones CAD con KiCad 10.0.8.
- Cierre CAD requiere DRC/ERC `no_findings`, código cero y reporte original de la revisión vigente, paridad y topología completadas, inspección vigente y sus comprobaciones obligatorias coincidentes. Nunca equivale a aprobación de funcionamiento. Se conservan `coverage.notChecked`, controles ignorados y pendientes físicos.

**Límite constatado:** en una prueba negativa KiCad 10.0.8 devolvió cero entradas incluso con un `.kicad_dru` malformado. Este adaptador deja DRC/paridad `not_executed` si existe un archivo de reglas personalizadas no vacío, hasta disponer de confirmación de su compilación. No lo retira ni lo relaja para ejecutar. ERC puede comprobarse por separado. Este bloqueo no afecta a las recetas actuales, que no incluyen ese archivo. Base/Motores deben incorporar una validación real de compilación antes de habilitar ese caso.

### Autorización y ciclo

- Contrato interno: `src/huecos/contexto/ciclo-producto.ts`, versión `pcbqa.ciclo-producto.v1`. Hasta tres reparaciones, con las mismas hipótesis, componentes, esquema, redes y reglas. Operadores actuales: completar ruteo y mover C1 verticalmente hacia arriba hasta 20 mm dentro del contorno. Mover C1 alarga su conexión; no valida el desacoplo. El autoruteo puede introducir fallos que obliguen a rechazar la candidata.
- Los planes nuevos de producto incluyen ese alcance en su hash. **Aprobar, generar y comprobar PCB** autoriza construcción, pruebas y el ciclo de reparación sobre sus hijas incorporadas. Los planes antiguos deben revisarse para adoptar el alcance nuevo; no se transforma retrospectivamente una aprobación previa.
- Sobre una PCB existente, **Iniciar agente de reparación** exige una única autorización del alcance y el hash vigente. La API rechaza ausencia de aprobación, versión ajena o hash distinto. La aprobación de cada operación registra el ID de política y la fecha inicial; los ensayos de desarrollo se rotulan por separado.
- `ciclo.ts`: medir → preparar propuesta en hueco 5 → llamar a VibeProxy → validar decisión → probar copia → comparar → incorporar solo si cumple → nuevo turno. El LLM utiliza `gpt-6.1-sol`, esfuerzo `high`, Responses y salida JSON estricta. Puede aplicar únicamente el ID/hash exacto de la propuesta o detener. No tiene herramientas de archivos ni recibe CAD/netlist/reportes crudos.
- El paquete de hueco 5 incluye evidencia normalizada, limitaciones, propuesta, riesgos, política y linaje observado; máximo 32 KiB. La autorización abarca las revisiones hijas incorporadas. Un primer ensayo se detuvo porque ese linaje no estaba explícito para el modelo; se añadió la cadena observada, sin desactivar la validación de permisos.
- Detenciones: cierre CAD, rechazo/regresión, falta de operador, error de motor/modelo, cambio del operador, operación repetida, tres intentos, presupuesto de tiempo o solicitud humana. **Detener después de la operación actual** permite terminar de medir/comparar la operación ya iniciada; no aborta un motor a mitad de escritura.
- Estado, eventos observados, decisiones, ID real de respuesta/uso del modelo, paquetes por turno, candidatas y comparación se guardan en `.pcbqa-state/ciclos-producto/<id>/`; cada revisión expone el estado y descarga por `archivo=ciclo`. La UI consulta el progreso, también al recargar una sesión activa. No se borra evidencia de un intento rechazado.

### Mediciones operacionales

1. GPS real: `a05fdb39-fb2b-4aef-ba5e-8c499659f349` → `ae7f6abb-02cd-411e-b5ce-198041b82a93`. Una decisión real del agente y una reparación: C1 (159; 89,5) → (159; 83,5) mm, separación 4,625 → 10,625 mm. DRC/ERC sin entradas y salida cero; paridad/estática/inspección cerradas. Original y aprobación del plan conservados. Evidencia: `.pcbqa-state/ciclo-producto-evidencia/real.json`.
2. Recursión sobre una receta histórica de desarrollo: `16494096-bc23-42f9-aaf9-f9709c926a34` → `354fa648-da15-4e49-8597-26900131487d`. Dos decisiones reales del modelo, una autorización `ensayo_de_desarrollo`: completar 18 conexiones y después separar C1. Cierre CAD, cero hallazgos DRC/ERC y original intacto. Evidencia: `recursivo.json`. No se atribuye aprobación humana ni funcionamiento físico a este ensayo.
3. Controles negativos: retirar una biblioteca produce hallazgos; reglas personalizadas no verificables impiden cerrar CAD. Los tests de control usan motores/LLM simulados explícitamente para cubrir límite, parada, permiso, ausencia de operador y rechazo; no sustituyen las dos ejecuciones reales anteriores.

La capacidad actual es acotada: no repara cualquier error de cualquier circuito. Un caso sin operador conserva los pendientes y se detiene. Para el GPS permanecen abiertos RF/recepción, presupuesto eléctrico/arranque, USB/carcasa/montaje y firmware/posición en el teléfono. Deben validarse antes de fabricar o afirmar funcionamiento.

Referencia de integración: [salidas estructuradas de Responses](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses). Las mediciones citadas proceden de los reportes locales conservados, no de la documentación del proveedor.

Controles finales: `npm test` → 171 pasaron, 1 omitido; `npm run typecheck`, `npm run lint`, `npm run build` y `git diff --check` → código 0. App operada por HTTP en 3002: generación con alcance automático, cierre CAD de una receta nueva, rechazo sin autorización/hash ajeno y descarga de evidencia. Contexto vigente del GPS: 31 927 bytes. Logs y resumen en `.pcbqa-state/ciclo-producto-evidencia/`; este cambio no incluyó una nueva revisión visual en navegador.
