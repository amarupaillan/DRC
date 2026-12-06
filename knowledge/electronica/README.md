# Electrónica de baja tensión · divisor RC de 4 V

Un divisor resistivo alimenta una carga de 2 kΩ y un condensador de 1 µF. El modelo predice **2 V en continua** y **1,264241 V después de 1 ms** si el condensador parte descargado. ngspice 45.2 reprodujo ambos resultados y el fasor de salida en la frecuencia de corte. El catálogo cuenta **una fixture ejecutada** con siete comparaciones, más dos protocolos documentados para el barrido de tolerancias en simulación y la caracterización de semiconductores en banco. Quedan pendientes las comprobaciones físicas. El carril no aporta resultados de comprobación CAD ni de certificación. [Catálogo](catalog.json) · [Registro del motor y errores](evidencia/ejecucion.json).

## Circuito y reproducción

La fuente ideal tiene su terminal positivo en `in` y el retorno en el nodo `0`. Una resistencia serie une `in` con `out`. La resistencia de carga y el condensador conectan `out` a `0` en paralelo. La excitación DC es 4 V. Las rutas de evidencia del catálogo se resuelven desde la carpeta `knowledge/`. La excitación AC es un fasor de 1 V y fase cero. Para el transitorio se mantiene la fuente a 4 V desde el inicio y se impone una tensión inicial de 0 V al condensador. [Netlist original](fixtures/divisor_rc.cir).

Desde la raíz del worktree, el primer comando calcula los valores esperados con Python estándar. El segundo carga la biblioteca de KiCad, ejecuta el netlist y compara las salidas. Ambos imprimen JSON por stdout. El segundo devuelve código 1 ante un incumplimiento y un error de carga interrumpe la ejecución. La opción `--biblioteca RUTA` permite indicar otra copia compatible de libngspice. [Verificador](fixtures/verificar.py).

```sh
python3 -B knowledge/electronica/fixtures/verificar.py --oraculo
python3 -B knowledge/electronica/fixtures/verificar.py
```

| Análisis | Referencia analítica | Observación del motor | Tolerancia absoluta |
| --- | --- | --- | --- |
| Punto de operación | Salida 2 V, corriente que entra al positivo de la fuente −1 mA, potencia entregada 4 mW | 2 V, −1 mA, 4 mW | 10 nV, 0,1 nA, 1 nW |
| Pequeña señal | Frecuencia solicitada 159,154943091895 Hz. Salida 0,25 − j0,25 V | Mismo punto de frecuencia y ambas componentes dentro de tolerancia | 10 nHz en el eje y 10 nV por componente |
| Carga a 1 ms | 1,264241117657 V | 1,264241 V | 2 µV |

El cálculo del corte es independiente de la frecuencia escrita en el netlist. La consulta AC comprueba el fasor en ese punto concreto. El transitorio usa un paso máximo de 1 µs durante 2 ms y el motor interpola la muestra solicitada. El umbral de 2 µV admite el redondeo del valor que entrega `meas` y la discretización temporal. Las tolerancias DC y AC son umbrales numéricos de regresión. La biblioteca distribuida con KiCad 10.0.8 avisó que faltaba su archivo de inicio `spinit`. Completó los tres análisis con sus elementos R, C y V integrados. El JSON conserva el aviso, los comandos, las salidas y las huellas SHA-256. [Ejecución](evidencia/ejecucion.json) · [Manual N](#fuentes-primarias).

## Modelo y límites de cada cálculo

En las filas del circuito, U es la tensión de alimentación en V, Rₛ la resistencia serie en Ω y R꜀ la resistencia de carga en Ω. Ambas resistencias valen 2 000 Ω. C es la capacidad en F. Las tensiones de salida se refieren al nodo 0. Las expresiones y ejemplos son derivaciones para este circuito a partir de las fuentes indicadas.

| Magnitud y expresión | Dominio y supuestos | Ejemplo calculado | Contraejemplo |
| --- | --- | --- | --- |
| Corriente hacia la carga I = U/(Rₛ + R꜀) [A]. Salida continua V∞ = I R꜀ [V]. [R] | Régimen permanente, resistores óhmicos, condensador ideal en circuito abierto y fuente sin impedancia interna. | 4 V / 4 000 Ω = 1 mA. La carga recibe 2 V. SPICE refiere la corriente de fuente en sentido opuesto. | Añadir 2 kΩ en paralelo con la carga baja la salida a 1,333 V. |
| Potencia DC absorbida P = V I [W], con V en V e I en A entrando por el terminal positivo. [P, R] | Valores DC constantes. Para la potencia entregada se invierte el signo de la potencia absorbida. | Cada resistor absorbe 2 V × 1 mA = 2 mW. La fuente entrega 4 mW. | Justo después de aplicar 4 V al condensador descargado, la carga disipa inicialmente 0 W y el resistor serie 8 mW. |
| Resistencia de Thévenin Rₜ = Rₛ R꜀/(Rₛ + R꜀) [Ω]. Constante de tiempo τ = Rₜ C [s]. [R, T] | Vista desde los bornes del condensador retirado, con la fuente ideal de tensión puesta a cero. Un solo condensador lineal y resistencias positivas. | Dos resistencias de 2 kΩ en paralelo dan 1 kΩ. Con 1 µF, τ vale 1 ms. | Al retirar R꜀ se obtienen 2 kΩ y 2 ms. |
| Salida v(t) = V∞(1 − exp(−t/τ)) [V]. [T] | Para tiempo t ≥ 0 en s, un solo polo, entrada constante y condensador inicialmente descargado. | A 0,001 s se alcanza el 63,212 % de 2 V, es decir, 1,264241 V. | Una precarga de 1 V da 1,632121 V al cabo de 1 ms con el mismo circuito. |
| Frecuencia de corte f꜀ = 1/(2π τ) [Hz]. Ganancia H(f) = (R꜀/(Rₛ + R꜀))/(1 + j2π f τ) [V/V]. [R, F] | Régimen sinusoidal con frecuencia f en Hz, un polo lineal, salida en el condensador. j es la unidad imaginaria. El corte se refiere a la ganancia de baja frecuencia. | Para 1 ms, el corte es 159,154943 Hz. Allí, con entrada 1 V, la salida es 0,25 − j0,25 V, de módulo 0,353553 V. | Medir entre los extremos del resistor serie da 0,75 + j0,25 V en el mismo punto. |
| Reactancia inductiva Xₗ = 2π f L [Ω], con inductancia L en H. [F] | Bobina lineal ideal en régimen sinusoidal por debajo de su autorresonancia. | A 1 kHz, 1 mH presenta 6,283 Ω de reactancia. | Una resistencia de devanado de 10 Ω añade una componente real dominante. Con saturación también varía L. |
| Potencia activa sinusoidal P = Vₑ Iₑ cos φ [W]. [P] | Vₑ [V] e Iₑ [A] son valores eficaces, φ [rad] es su desfase. Una frecuencia, régimen permanente y convención pasiva. | 2 V eficaces y 1 mA eficaz en fase producen 2 mW. Una carga reactiva ideal con desfase π/2 absorbe potencia media cero. | Una carga rectificadora produce armónicos de corriente. Para formas distorsionadas se promedia el producto instantáneo de tensión y corriente sobre períodos completos. |

## Semiconductores y condiciones de uso

El **1N4148** especifica una caída directa máxima de 1 V con 10 mA y temperatura de unión de 25 °C. Aplicando la expresión de potencia DC de la tabla, ese punto acota la disipación directa a 10 mW. Asignarle 0,7 V a cualquier corriente perdería la dependencia de la polarización y de la temperatura. Durante una inversión rápida de polaridad también importa la recuperación inversa, cuyas condiciones de ensayo figuran por separado. [D].

En el **2N7002**, el fabricante caracteriza el umbral con 0,25 mA y el drenador unido a la puerta. En cambio, a 4,5 V entre puerta y fuente, 75 mA de drenador y 25 °C de unión, la resistencia máxima de conducción es 5,3 Ω. En ese punto, **P = I² R** da como máximo **29,8125 mW** con I en A, R en Ω y P en W. Esta expresión cubre la pérdida de conducción en régimen óhmico. Una puerta excitada a 2 V o un flanco de conmutación requiere otra caracterización. Para una selección térmica faltan el ciclo de trabajo, la temperatura de unión prevista y el montaje. [M].

## Incertidumbre del tiempo de carga

Ejemplo separado del netlist nominal. Se suponen límites para una resistencia **equivalente** de 1 kΩ ±1 % y un condensador de 1 µF ±5 %. Las distribuciones de ambas entradas se postulan independientes y uniformes. La forma de la distribución de dos resistores puestos en paralelo requeriría un modelo propio. [U].

| Expresión y unidades | Supuesto y dominio | Ejemplo calculado | Contraejemplo |
| --- | --- | --- | --- |
| u(x) = a/√3, donde a es el semiancho y u la incertidumbre estándar en la unidad de x. [U §4.6] | Tipo B, distribución rectangular alrededor del nominal. | Para a = 10 Ω, u(Rₜ) = 5,774 Ω. Para a = 0,05 µF, u(C) = 0,02887 µF. | Un certificado que declara incertidumbre expandida con factor de cobertura 2 no establece una distribución rectangular. |
| u(τ) ≈ √((C u(Rₜ))² + (Rₜ u(C))²) [s]. [U A.3, T] | Propagación lineal de primer orden del producto, variaciones pequeñas, covarianza nula. | Para las entradas anteriores, u(τ) = 29,44 µs. | Si ambos componentes derivan con la misma temperatura hay que modelar la covarianza y la sensibilidad térmica. |
| τmín = Rmín Cmín y τmáx = Rmáx Cmáx [s]. [T] | Producto creciente de dos magnitudes positivas, con extremos admisibles de forma simultánea. | 990 Ω × 0,95 µF = 0,9405 ms. 1 010 Ω × 1,05 µF = 1,0605 ms. | Con entradas anticorrelacionadas y extremos altos mutuamente excluyentes, la esquina alta puede resultar inalcanzable. |

Los extremos acotan valores admisibles. La incertidumbre estándar describe dispersión bajo el modelo elegido. La evidencia de simulación corresponde únicamente al nominal. Para una comparación de banco quedarían por incorporar la impedancia de la sonda, la carga, el tiempo de subida real, la base de tiempos, la calibración y la repetibilidad.

## Fuentes primarias

Todas las fuentes se consultaron el **5 de diciembre de 2026, hora de Santiago**, mediante lectura pública en el sitio del autor, del fabricante o del organismo emisor.

| Clave | Publicación y edición | Sección comprobada |
| --- | --- | --- |
| R | Analog Devices, ADALM1000, entregas 1 y 3 de Analog Dialogue, enero y marzo de 2018. | Divisor de tensión, ecuaciones 1–2 y figura 2, y equivalente visto desde la carga, pasos 3–5. [División](https://www.analog.com/en/resources/analog-dialogue/studentzone/studentzone-january-2018.html) · [Thévenin](https://www.analog.com/en/resources/analog-dialogue/studentzone/studentzone-march-2018.html) |
| T | Analog Devices, actividad ADALM1000 de respuesta transitoria RC, revisión web del 03-11-2021. | «Background», ecuaciones 1 y 3, constante de tiempo y carga. [Actividad](https://wiki.analog.com/university/courses/alm1k/circuits1/alm-cir-5) |
| F | Analog Devices, *A Filter Primer*, edición web del 18-09-2002. | «Simple RC Lowpass Filters», figura 2 y relación entre impedancia y frecuencia. [Artículo](https://www.analog.com/en/resources/technical-articles/2022/07/16/07/15/a-filter-primer.html) |
| P | Analog Devices, *RMS-to-DC Application Guide*, 2.ª edición, 1986. | Sección III, «Of Volt-Amperes, Watts, and Vars», potencia media y desfase. [Sección III](https://www.analog.com/media/en/training-seminars/design-handbooks/rms-dc-app-guide-sectIII.pdf#page=20) |
| D | NXP, *1N4148 / 1N4448*, ficha de producto del 10-08-2004, reemplaza la de 23-01-2002. | Pág. 3, «Electrical characteristics», caída directa y recuperación. [Documento del fabricante](https://assets.nexperia.com/documents/data-sheet/1N4148_1N4448.pdf#page=3) |
| M | Nexperia, *2N7002*, revisión 7 del 08-09-2011. | §7, tabla 7, pág. 5, umbral y resistencia de canal con condiciones distintas. [Documento del fabricante](https://assets.nexperia.com/documents/data-sheet/2N7002.pdf#page=5) |
| U | NIST TN 1297, edición 1994, Taylor y Kuyatt. | §4.6, entradas rectangulares, y apéndice A.3, propagación y covarianza. [Tipo B](https://www.nist.gov/pml/nist-technical-note-1297/nist-tn-1297-4-type-b-evaluation-standard-uncertainty) · [Apéndice A](https://www.nist.gov/pml/nist-technical-note-1297/nist-tn-1297-appendix-law-propagation-uncertainty) |
| N | Proyecto ngspice, *Ngspice User’s Manual*, versión 45, 01-09-2025. | §11.3, análisis OP/AC/TRAN y opción UIC, §11.4, mediciones, y §15.3.2, API de biblioteca compartida. [Manual de la serie 45](https://ngspice.sourceforge.io/docs/ngspice-45-manual.pdf) |
