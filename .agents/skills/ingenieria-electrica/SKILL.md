---
name: ingenieria-electrica
description: Interpreta y explica esquemas electrónicos, planos unifilares y de mando, hojas de datos, placas de motor, formas de onda y mediciones. Úsala para seguir señales y alimentación, calcular magnitudes y márgenes, o diagnosticar discrepancias en circuitos, PCB, máquinas e instalaciones eléctricas.
---

# Ingeniería eléctrica

Responde a la pregunta concreta del usuario. Para «¿qué hace esto?», describe en lenguaje común qué entra, qué cambia y qué sale. Para «¿por qué falla?», identifica el punto donde el comportamiento observado se aparta del esperado. Para una pregunta conceptual, basta el principio físico y un ejemplo que haga visible su efecto.

## Leer el artefacto

- **Esquema o netlist.** Ubica hoja raíz, revisión y bloque consultado. Sigue la red entre pines identificados, incluidos etiquetas locales y globales, buses y pasos entre hojas. Reconstruye el camino de ida y retorno y el estado de los elementos que lo habilitan. Un nombre como `5V` indica intención de diseño. Para afirmar cuánto hay en ese nodo hacen falta condiciones de cálculo o una lectura. En KiCad, contrasta la netlist exportada y el reporte ERC/DRC con la hoja de origen. Si el proyecto incluye la skill `verificar-placa`, úsala para obtener esos artefactos.
- **Plano unifilar o de mando.** Usa la leyenda, las referencias cruzadas y la posición de contactos indicada en el plano. Sigue fuente, barras, alimentador, protección y carga. En mando, reconstruye la secuencia de bobinas, contactos auxiliares y enclavamientos para cada estado relevante. Comprueba si el esquema representa estado de reposo, consigna o posición observada.
- **Foto, PDF o captura.** Cita la página, zona o inscripción que sustenta la lectura. Marca como inciertos los caracteres, cruces sin unión inequívoca o pistas ocultas. Si dos lecturas cambian la conclusión, explica ambas y pide el recorte, pin o página que las distingue. La continuidad de una capa interna requiere otra evidencia.
- **Ficha o placa de características.** Identifica fabricante, referencia completa, encapsulado o conexión y revisión. Lee el dato junto con sus unidades y condiciones. Distingue típico, garantizado, rango recomendado y máximo absoluto. En un motor conserva juntos tensión de línea, conexión estrella/triángulo, frecuencia, corriente y potencia de eje de la misma columna.
- **Medida u oscilograma.** Identifica los dos puntos entre los que se midió, polaridad, unidades, escala, atenuación, acoplamiento, ancho de banda y régimen de carga según corresponda. Antes de atribuir ruido o caída al equipo, comprueba qué podría introducir la propia sonda. Si faltan escalas, describe la forma y deja amplitud o frecuencia sin cuantificar.

## Razonar y contrastar

1. Aísla el bloque mínimo que responde la pregunta. Define referencia de tensión, sentido de corriente y régimen (continua, alterna, arranque, conmutación o falla). Usa la carga efectiva y el estado real de las fuentes. Señala el supuesto que más puede cambiar el resultado.
2. Elige la comprobación adecuada. Para un circuito suelen bastar una ecuación de nodos, un balance de potencia o el equivalente visto desde dos bornes. Para motores, protecciones y redes usa la [guía de potencia](references/potencia.md). Para preguntas de placa, elige el ensayo o dato pertinente en la tabla inferior.
3. Presenta el resultado con unidades y las condiciones bajo las que vale. Contrástalo con un caso límite, otro cálculo o una observación independiente. Si se pide un margen, especifica el límite, su fuente y si corresponde a un valor nominal o al peor caso. Si una incógnita impide dar un número, entrega la relación o el intervalo que sí se deduce.
4. En diagnóstico, compara lo previsto y lo observado en el mismo nodo y estado. Prioriza hipótesis que expliquen el síntoma y propone la comprobación de menor riesgo que las distinga, indicando qué resultado favorece cada una. Para red eléctrica, energía almacenada peligrosa o instalaciones de potencia, prioriza placa, planos y registros existentes. Deriva las maniobras y mediciones energizadas a personal cualificado con procedimiento e instrumental adecuados.

## Usar el conocimiento de DRC

Empieza por el artefacto del usuario y por las reglas por bloque de la [guía práctica de PCB](../../../docs/pcbqa/CONOCIMIENTO-PRACTICO.md). El circuito RC de abajo incluye un verificador reproducible.

Cuando el checkout incluya el catálogo ampliado en `knowledge/tests/catalog.json`, busca la disciplina, abre su ficha de origen y sigue el enlace a la evidencia. Las rutas de la tabla parten de `knowledge/`. Consulta `COVERAGE.md`, `GAPS.md` y `SOURCES.md` de esa biblioteca para conocer su alcance. Si falta una ficha o la pregunta queda fuera de su cobertura, usa el plano del usuario, la hoja de datos del fabricante o una referencia técnica aplicable. Identifica su edición y sección cuando importe para la decisión.

| Pregunta | Qué consultar |
|---|---|
| ¿Qué tensión, corriente, ganancia o tiempo de respuesta espero? | `electronica/README.md` aporta una netlist RC, un cálculo independiente y observaciones de ngspice. Para otra carga o topología, recalcula el modelo. |
| ¿Qué explica una caída de riel, un retorno largo o un problema de señal? | `integridad/README.md` distingue el modelo de desacoplo de los protocolos de banco. Contrasta tiempos de flanco, parásitos y montaje con el caso. |
| ¿Es un problema de conexión, temporización o interpretación del reporte? | `kicad/README.md` cubre conectividad y reglas CAD. `digital/README.md` cubre comportamiento lógico y límites de la simulación RTL. |
| ¿De dónde sale un valor de componente, un límite térmico o una regla de diseño? | Revisa la procedencia en `datos/ESQUEMA.md`, las condiciones en `materiales/README.md` y la marca de evidencia en [conocimiento práctico](../../../docs/pcbqa/CONOCIMIENTO-PRACTICO.md). |

**Ejemplo de lectura.** En la [netlist RC](../../../knowledge/electronica/fixtures/divisor_rc.cir), la resistencia serie y la carga son de 2 kΩ. Ante una entrada ideal de 4 V, la salida final es 2 V. Para la carga del condensador de 1 µF, la resistencia vista al anular la fuente es 2 kΩ en paralelo con 2 kΩ. Así, τ = 1 ms y, partiendo descargado, la salida al cabo de 1 ms es aproximadamente 1,264 V. Desde la raíz del repo, `python3 -B knowledge/electronica/fixtures/verificar.py --oraculo` reproduce la predicción. Sin esa opción ejecuta el contraste con libngspice.

Cierra con la respuesta y su respaldo más directo (pin, página, netlist, cálculo, simulación o registro de banco). Si queda una decisión abierta, indica el dato que la resolvería. Las [skills externas consultadas](references/repositorios.md) ofrecen métodos especializados para profundizar.
