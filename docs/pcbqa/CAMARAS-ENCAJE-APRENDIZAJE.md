# Cámaras, encaje y aprendizaje: alcance verificable

Trabajo iniciado desde `origin/main` `efbf65e`, sobre los cambios locales hasta `907b383`. Son los incrementos segundo y tercero de [la demo](DEMO-CREAR-TESTEAR-MODIFICAR.md). La generación, la geometría y el aprendizaje tienen criterios distintos: un resultado de uno no aprueba los demás.

## Cámara como bloque documentado

El primer caso usa Camera Module 3 Standard, una portadora CM4 o CM5 y el cable exacto. No convierte una cámara arbitraria en un circuito conocido. El diseño conserva los bloques CSI de la referencia de Raspberry Pi; la composición no autoriza a un autorruteador general a reconstruir pares MIPI.

La configuración aparece en `/pcbqa/crear?nueva=1` y rellena una idea revisable. El plan bloquea referencias, cables, puertos, cantidad de cámaras y alimentación fuera del caso documentado. El esquema se compone con instancias, unidades, bibliotecas, cables y etiquetas nativos; se retiran los componentes ajenos a los bloques elegidos. El cableado sobrante conserva hallazgos de ERC: generar el esquema no equivale a terminarlo.

En los dos casos HTTP se midieron 160 × 100 mm, los 22 pines del conector y las firmas de pads, segmentos y vías de las seis señales CSI contra la fuente. CM5 terminó sin diferencias de paridad; CM4 conserva 71 entradas. Ambos conservan hallazgos DRC/ERC. El requisito de una portadora sin esos problemas sigue abierto: esta entrega habilita su construcción y revisión, no declara cerrado su diseño eléctrico.

El ruteo trabaja en una hija y conserva las reglas. La primera prueba detectó que la importación SES omitía el cobre fijo y rechazó la hija, manteniendo activa la base. El importador específico repone únicamente el cobre fijo omitido, comprueba las firmas CSI y rechaza cambios. Después deben repetirse DRC, ERC y paridad. La integración no incorpora una hija fallida como mejora.

La hija CM5 ensayada después del arreglo conserva CSI y las reglas y terminó sin diferencias de paridad. DRC conserva 442 entradas y ERC 820. Persisten seis desconexiones de +5 V y 13 errores de skew en otras interfaces, además de advertencias y cableado del esquema por depurar. La protección geométrica exacta cubre las seis señales CAM0/DPHY0; los datos de USB-C y otros pares rápidos no están validados. El caso propone USB-C para alimentación. No se atribuye funcionamiento a la reducción de entradas ni se generaliza el ruteo a otras interfaces.

La aceptación se comprueba en copias: referencia de cámara y cable, mapa de pines, alimentación, conservación de tramos rápidos, esquema nativo y sus conexiones, ruteo pendiente, ERC, DRC con paridad y contorno medido. Los hallazgos siguen abiertos y los ensayos ausentes conservan su motivo. La adquisición de imagen, el firmware, la integridad de señal, las condiciones térmicas y el banco físico requieren evidencia adicional.

Las referencias completas originales también se midieron antes de la composición. KiCad 10.0.8 exportó ambas netlists; ERC y DRC devolvieron hallazgos. Esos archivos no constituyen por sí solos una placa aprobada ni justifican suprimir reglas. Evidencia local: `.pcbqa-state/incrementos-alcance-20261206/verificar-cm4-original/` y `verificar-cm5-original/`, con hashes de entradas, versión, argumentos y reportes originales.

La carga del conjunto de reglas se comprobó con un canario. La plantilla anterior no lo aplicaba; mover los comentarios inline a líneas propias permitió cargar sus 14 reglas, sin cambiar sus condiciones ni restricciones. El adaptador de producto exige ese positivo por versión y hash. Los controles y reportes anteriores/posteriores están en `reglas-canario/`; la explicación reutilizable quedó en [la nota de aprendizaje](../../.agents/skills/automejora-drc/notes/kicad-10-comentarios-reglas.md).

## Encaje como cálculo de extremos

La comprobación debe vincular la medición a una revisión y a su hash. Las cotas de la envolvente, tolerancias, holguras, alturas de componentes y espacios para conectores o cables requieren unidad y fuente. La medida mínima disponible se compara con el volumen máximo requerido. La altura estimada de una vista 3D no es una medida de fabricación.

El recorrido está en `/pcbqa/encaje?runId=...` o `?productoId=...`, enlazado desde la revisión y el producto. KiCad mide una copia con nombre fijo; se conserva su versión y evidencia. La ficha permite mm/cm por API y mm en pantalla, intervalos, caras de montaje y giro de 90°. Las mediciones y el historial pertenecen a la selección exacta y al hash; otra corrida del mismo CAD no hereda su ficha silenciosamente. Una cota o altura desconocida se mantiene sin medir.

El alcance rectangular no valida agujeros, apoyos, flexión del cable, acceso de herramientas ni un sólido de carcasa arbitrario. Una cota faltante impide declarar completada su comprobación. Si una dimensión conocida ya excede el espacio disponible, ese incumplimiento puede informarse aunque falten otras cotas.

## Regresión como orden de ensayo

El objetivo inicial es estimar la cantidad de hallazgos DRC no excluidos para ordenar intentos comparables. No estima funcionamiento, seguridad, porcentaje de aprobación ni ahorro de tiempo. Las entradas son características medidas del CAD; la respuesta supervisada procede del motor.

Las revisiones de un mismo proyecto pertenecen al mismo grupo al separar entrenamiento y evaluación. La normalización se aprende solo con el entrenamiento. Esta separación evita evaluar el modelo con revisiones estrechamente relacionadas que ya vio; véase la [documentación de validación por grupos de scikit-learn](https://scikit-learn.org/stable/modules/cross_validation.html#cross-validation-iterators-for-grouped-data).

Los ejemplos, repeticiones del mismo CAD, mediciones incompletas y perfiles incompatibles se apartan del entrenamiento. El estado inicial es datos insuficientes. Un modelo solo puede sugerir el orden después de superar sus referencias sobre proyectos separados, dentro del dominio observado. El cálculo geométrico y los motores siempre se ejecutan después; una predicción no sustituye sus resultados.

La implementación usa Ridge, lambda 1 y seis características medidas: ancho, largo, huellas, pads, segmentos y vías. Requiere como mínimo experimental doce CAD distintos y seis grupos, con ocho CAD para entrenar y cuatro para evaluar. Debe reducir el MAE más del 10% frente a la media de entrenamiento y a una regresión univariada de complejidad. Estos mínimos no constituyen calibración ni evidencia física. Se conservan partición, hash del dataset, parámetros, normalización y errores; no se extrapola fuera del dominio observado.

`POST /api/pcbqa/encaje` admite `accion: 'medir'` y `accion: 'priorizar'`. Esta última acepta de dos a veinte variantes del mismo proyecto/linaje y un `referenciaRunId` opcional. Un producto nuevo aún sin DRC necesita esa referencia explícita, reglas recalculadas iguales y hash verificable. Así puede ordenar intentos futuros sin inventar resultados DRC. En el recorrido real respondió `insuficiente_datos`, predicciones `null` y orden heurístico; no se ha demostrado ahorro de tiempo ni mejora de diseño atribuible a la regresión.

## Evidencia y reproducción

Las pruebas de desarrollo se guardan rotuladas como ejemplos y se archivan reversiblemente en la biblioteca. La instantánea previa de los archivos operacionales está en `.pcbqa-state/incrementos-alcance-20261206/originales-antes.json`. Los controles globales y el recorrido HTTP se añaden al cerrar la integración.

Los contratos y cálculos están descritos en [el servicio](../../src/server/encaje-aprendizaje/README.md). Evidencias adicionales: `.pcbqa-state/incrementos-camaras/`, `incrementos-encaje/` e `incrementos-ui/`. Incluyen el primer ruteo rechazado, el control de originales, una consulta real del modelo de entrevista y los casos positivos y negativos de la API.

## Cierre de integración

- `npm test`: 276 pruebas pasaron y una integración optativa quedó omitida. La prueba de composición de la referencia CM5 superó inicialmente el límite genérico de cinco segundos con los motores concurrentes; se fijó un presupuesto de quince segundos para ese recorrido de CAD completo y se repitió la suite, sin cambiar sus comprobaciones.
- `npm run typecheck`, `npm run lint` y `npm run build`: código 0. Persisten avisos de scripts locales y del tracing de archivos de Next; no hay errores de compilación.
- Build local con `PCBQA_LOCAL_DESIGN=1`: cinco páginas HTTP 200, revisión de cámara exacta, medición de contorno 160 × 100 mm, faltantes conservados, orden de un CAD nuevo sin DRC y origen externo rechazado con 403. El puerto temporal 3004 se detuvo; se conservó el servidor existente de 3002.
- Instantánea de 4.757 archivos operacionales previos: ningún hash cambiado ni archivo ausente. Las entrevistas nuevas ajenas al ensayo se conservan activas; los proyectos propios de prueba están rotulados y archivados reversiblemente.

Los logs `*-final.log`, `produccion-verificacion.json`, `recorrido-encaje.json` y `originales-despues.json` están en `.pcbqa-state/incrementos-alcance-20261206/`. La limitación de diseño eléctrico de cámaras y la ausencia de datos para validar la regresión siguen abiertas; no se sustituyen por un estado aprobado.
