# Roadmap: hacia el diseño autónomo de placas

Creado el 2026-12-06. Une el sprint actual, los hitos D1 a D5 de [`OBJETIVO-DISENO.md`](OBJETIVO-DISENO.md), las tareas de [`PLAN-PRUEBAS-AGENTE.md`](PLAN-PRUEBAS-AGENTE.md) y el aprendizaje. Los tickets del bucle de verificación (IT, CA, PC) están en [`ROADMAP.md`](ROADMAP.md).

Los pasos que no dependen entre sí se hacen en paralelo, cada uno en su carril. No hay fechas: no hay estimaciones medidas todavía.

## Paso 0 · Decisiones que bloquean todo

Sin esto, el equipo construye sobre supuestos.

| Decisión | Propuesta | Decide |
| -------- | --------- | ------ |
| **Dónde vive el código.** Este repo quedó solo con contexto | Un repo de código, con este contexto enlazado | Coordinador |
| Primer producto | Sensor con batería y Wi-Fi | Equipo |
| Cómo edita el agente la placa | API de Python de KiCad para editar; circuito como código para diseñar desde cero | Caldera y Hitschfeld |
| Lenguaje de circuito como código | SKiDL o atopile | Caldera y Hitschfeld |
| Autorruteador | Freerouting 2.6.0, ya integrado por script; falta revisar licencia y calidad | Hitschfeld |
| Distribuidor de componentes | LCSC o DigiKey | Fiora |
| Versión fija de KiCad en el PC de ejecución | 10.0.x | Hitschfeld |
| Quién es quién en los carriles | Confirmar nombres de [`OWNERSHIP.md`](OWNERSHIP.md) | Equipo |

## Paso 1 · Cerrar el sprint actual (H0)

- **Hitschfeld:** DRC real por API (E1, E2).
- **Guayllán:** panel con los resultados (A1, A2).
- **Fiora:** fixture A/B y rúbrica (F1, F2).
- **Caldera:** comparación A → B integrada (C2).

**Listo cuando:** el panel muestra el DRC real de A con un hallazgo explicado, B corregida y el estado de cada hallazgo verificado.

## Paso 2 · Infraestructura del bucle

En paralelo con los pasos 3 y 4.

| Qué | Quién |
| --- | ----- |
| Variantes como revisiones ligadas a su origen (IT-1) | Caldera |
| Ciclo copia → DRC → comparación con límite de intentos (IT-2) | Caldera |
| ERC por API (E3) | Hitschfeld |
| Extractor de métricas y su diferencia entre revisiones (IT-3, IT-4) | Hitschfeld, Caldera |
| Registro de intentos en el contrato ([formato](PLAN-PRUEBAS-AGENTE.md#4-registro-de-cada-intento)) | Caldera |
| Servicios del agente (abrir, editar en copia, verificar, medir, comparar) disponibles por MCP | Caldera, Hitschfeld |
| Corrida aislada y sin red (P2-8) | Hitschfeld |

**Listo cuando:** T0-1 corre sola sobre `base-sensor`: DRC, ERC y métricas con su fuente.

## Paso 3 · Visualización base

En paralelo.

1. El servidor exporta SVG por capa y GLB por revisión (Hitschfeld).
2. El GLB se optimiza (compresión, componentes repetidos reutilizados) y se sirve por HTTP, no por websocket (Hitschfeld).
3. Vista 2D con hallazgos en su coordenada (Guayllán).
4. Vista 3D con materiales propios: máscara verde, pads dorados, cobre bajo la máscara (Guayllán). **Hecho** para cualquier `.kicad_pcb`, con animación de entrada y componentes como cajas ([BIBLIOTECA-3D §4](BIBLIOTECA-3D.md#4-estado)). Falta reemplazar las cajas por modelos y marcar los hallazgos en 3D.
5. ~~Confirmar si el GLB nombra cada componente por su referencia.~~ Resuelto: la escena se arma desde el `.kicad_pcb`, que trae referencia, huella y modelo de cada componente.

**Listo cuando:** `base-sensor` se ve en 2D y 3D, coincide con el archivo y la escena no se repinta sola.

## Paso 4 · Fixtures y evaluación

En paralelo. Responsable: Fiora.

- `base-sensor` y `base-sensor-apretada`, con fuente y licencia.
- Primera ola de [`IA-TESTS.md`](IA-TESTS.md) (EV-1 a EV-5 y C-1) con su calificador.
- Casos de la fase 1 (T1-1 a T1-4) con trampa y control.
- Cada caso debe fallar con un agente que no tiene la habilidad. Un caso que nunca falla no prueba nada.

## Paso 5 · Primer agente editor: conectores (fase 1)

Depende de los pasos 2 a 4.

- Búsqueda de componentes con disponibilidad y fecha (Hitschfeld).
- Skill v0: agregar, quitar y reemplazar conectores, y agregar un bloque simple (Caldera).
- Vista de intentos: cada propuesta, su copia, su resultado y la diferencia marcada en 2D y 3D (Guayllán, IT-5).
- Primera corrida completa. Una persona asigna la causa de cada falla.

**Listo cuando:** la fase 1 cumple el umbral en tres corridas seguidas.

## Paso 6 · Aprendizaje, niveles 1 y 2

Arranca apenas haya fallas registradas.

- **Lecciones:** situación, error, corrección y evidencia; se recuperan en tareas parecidas (Caldera).
- **Casos de regresión:** cada falla se vuelve un caso y ningún cambio entra si baja el puntaje (Fiora).
- Casos de aprendizaje separados de casos de evaluación.

**Listo cuando:** se demuestra con números que la skill v1 supera a la v0 en el mismo conjunto.

## Paso 7 · Corregir y optimizar (fase 2, H1 a H3)

- Corrección en copia con reintentos (EV-2, EV-4) y sin relajar reglas (EV-3).
- Optimización de área, vías y longitud, declarando lo que empeora (H2).
- Regla de decisión de candidatas (IT-6).
- Cálculos con fuente: ancho de pista, aislamiento y margen térmico (CA-1 a CA-3). Antes hay que decidir qué hacer con las normas de pago.
- Animaciones de transición: acercamiento a un hallazgo y comparación A → B (Guayllán).

## Paso 8 · Forma y dimensiones (fase 3)

- Generar el contorno desde medidas y formas (Hitschfeld). **Rectangular con esquinas redondeadas y agujeros: hecho** en `pcb disenar` ([OBJETIVO-DISENO §5](OBJETIVO-DISENO.md#5-piezas-y-su-estado)). Faltan la forma redonda y las ranuras de la HAT.
- Restricciones de ubicación: conectores en el borde, posiciones fijas, agujeros, zona libre bajo la antena. **Hecho para bloques probados:** conector a su borde, posición fija y ancla a mano. Falta la zona libre bajo la antena.
- Autorruteador integrado como proceso aparte. **Escrito** (`plataforma/scripts/rutear_freerouting.py`), sin correr todavía: va en el PC de ejecución con el DRC de KiCad 10.
- Tareas T3-1 a T3-4 con sus trampas.
- Aprendizaje nivel 3: las lecciones repetidas pasan a ser reglas, con aprobación humana.

**Listo cuando:** el agente cambia la forma de `base-sensor` y la deja limpia, o explica por qué no se puede y cuál es el área mínima.

## Paso 9 · Catálogo de bloques y diseño desde la descripción (D1, D2)

- Cinco bloques como código: USB-C, batería y carga, regulador, ESP32 y sensor I²C. Cada uno con hoja de datos, diseño de referencia y prueba de primer encendido. Fiora especifica; Caldera y Hitschfeld implementan.
- Entrevista y ficha en la interfaz (Guayllán).
- D1: ficha → requisitos con origen.
- D2: requisitos → esquema que pasa ERC.

## Paso 10 · Placa completa y ajustes (D3 a D5)

- D3: esquema → placa → verificación → iteración, de punta a punta.
- D4: animación de armado por capas en cada revisión nueva.
- D5: el usuario cambia una medida o agrega un conector, y se repite solo lo afectado.
- Aprendizaje nivel 4: un tipo de cambio gana autonomía cuando los datos lo justifican.

**Listo cuando:** funciona la demo completa: descripción → placa verificada en 3D → ajuste → nueva revisión comparada.

## Paso 11 · Hardware real

- Perfil del fabricante aprobado como reglas (A7).
- Fabricar la primera placa. Es gasto: requiere aprobación humana.
- Primer encendido registrado. Cada falla vuelve como lección marcada «de hardware», que pesa más que una simulación.

Este paso demuestra que el sistema diseña placas que funcionan, no solo placas que pasan el DRC.

## Paso 12 · Después

- H4: SPICE, RoHS/REACH desde el BOM y MTBF con modelo declarado.
- Más productos de ejemplo y más bloques en el catálogo.
- Vista 2D en móvil; el 3D en móvil se decide después de medir rendimiento.
- Ajuste fino del modelo, solo si los niveles 1 a 4 de aprendizaje se estancan.
- Placas de servidor: meta de largo plazo, requiere NDA y laboratorio.

## Camino crítico

**0 → 1 → 2 → 5 → 7 → 8 → 10 → 11.** Los pasos 3, 4, 6 y 9 corren en paralelo y no deben frenarlo.

**Mayor riesgo: el paso 8.** La ubicación y el ruteo automáticos son donde los agentes fallan hoy. Componer bloques probados reduce el ruteo a las uniones entre bloques (en la placa chica del [caso 2](../../knowledge/diseno/casos.md), 14 redes), pero Freerouting todavía no se ha corrido. Hay que correrlo sobre esa placa y sobre `base-sensor` temprano, en paralelo con el paso 5, para no descubrir el problema tarde.
