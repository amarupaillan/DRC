# Interpretación de potencia, máquinas e instalaciones

## Leer un unifilar

Identifica nivel de tensión y frecuencia en cada barra, devanados y relación de cada transformador, fuentes normales y alternativas, y estado de interruptores o acoples. Distingue neutro, conductor de protección y tierra funcional a partir de la leyenda. Si hay dos fuentes y el plano omite la posición de un acople, explica los caminos posibles para acople abierto y cerrado. Trabaja con el escenario que el documento respalda.

## Escoger el cálculo

| Caso | Modelo y comprobación |
|---|---|
| Monofásico | En régimen periódico, la potencia activa de entrada es P = Vᵣₘₛ Iᵣₘₛ FP. Con ondas sinusoidales, FP = cos φ. En una carga no lineal, usa el factor de potencia total o el promedio de v(t)i(t) sobre ciclos completos. |
| Trifásico equilibrado y sinusoidal | P = √3 V entre líneas × I de línea × cos φ. Distingue tensión de fase y entre líneas, y usa valores eficaces. Ante desequilibrio, suma las potencias de fase con tensiones y corrientes correspondientes. |
| Motor | Si los kW de placa son potencia mecánica entregada, P eléctrica = P de eje / η para ese punto. La corriente nominal calculada sirve para contrastar la placa. Para arranque, hacen falta datos del motor, método de arranque, carga y capacidad de la fuente. |
| Transformador | Usa la potencia aparente nominal y la tensión del lado consultado para obtener la corriente nominal. En trifásica equilibrada, I de línea = S / (√3 V entre líneas). Para la tensión bajo carga importan impedancia, toma y factor de potencia. |
| Línea o alimentador | Para estimar la caída identifica longitud de ida, material, sección, temperatura, reactancia y topología. En un circuito DC de dos hilos idénticos, ΔV = I × 2ρL/A, con L de ida. Si ya se conoce la resistencia del lazo, úsala una sola vez. Una estimación de caída por sí sola deja abierta la capacidad térmica. |
| Convertidor o batería | Separa potencia de entrada y salida mediante la eficiencia en el punto de operación. Para autonomía integra la carga por modo y usa energía utilizable en Wh, tensión de corte y condiciones de descarga. Para rizado, la frecuencia, el ciclo de trabajo y los parásitos condicionan el resultado. |

**Ejemplo.** Si un motor trifásico entrega 11 kW al eje a 400 V entre líneas, con η = 0,90 y cos φ = 0,82, la corriente de línea estimada es 11 000 / (√3 × 400 × 0,90 × 0,82) ≈ 21,5 A. El resultado corresponde al punto de carga declarado. Para interpretar un disparo durante el arranque, coteja la traza corriente–tiempo con el método de arranque y la curva del dispositivo específico.

## Interpretar una protección o un estudio de red

- **Sobrecarga y cortocircuito.** Identifica la función que actuó y sus ajustes. Coteja corriente y duración con la banda de disparo del fabricante para esa referencia. Para evaluar capacidad de corte, hace falta la corriente de falla prospectiva en el punto y el poder de corte a la tensión aplicable. Para selectividad entre dos dispositivos, consulta sus curvas o tablas de coordinación.
- **Conductores y puesta a tierra.** La capacidad admisible depende del método de instalación, aislamiento, temperatura y agrupamiento. Para una conclusión normativa, determina país, tipo de instalación y edición aplicable. Cita la tabla o cláusula pertinente y explicita cualquier condición aún desconocida.
- **Flujo de carga.** Comprueba base y unidades, barra de referencia, estado de interruptores, signos de generación y demanda, tomas y potencias nominales. Verifica convergencia y plausibilidad del caso base antes de comparar variantes. Informa la barra o el tramo, el valor y el límite aplicable. Un flujo estacionario responde preguntas distintas de una falla o un transitorio de arranque.
