# Materiales, manufactura y expansión térmica

**MAT-01 · simulación ejecutada.** Un laminado 370HR idealizado de 1,6 mm, libre y calentado uniformemente de 20 a 60 °C, aumenta su espesor en **2,88 µm** bajo el modelo descrito aquí. Usar por error el coeficiente del eje X da **0,832 µm**. El ensayo detecta esa sustitución y reproduce por separado el ejemplo de un bloque patrón de acero publicado por el NIST. [Catálogo](catalog.json) · [Entradas](fixtures/expansion.json)

## Qué cambia al pasar del material a la pieza

| Decisión | Qué respalda la fuente | Qué falta para decidir sobre una pieza real |
| --- | --- | --- |
| Identificar el laminado | En el epoxi reforzado con tejido de vidrio 370HR, Isola publica coeficientes típicos distintos para el plano y el espesor. La transición vítrea típica por calorimetría diferencial de barrido es 180 °C. [Ficha de Isola, p. 2][isola] | Grado exacto, tejido, fracción de resina, orientación, dispersión del lote y método de medida. Una designación genérica FR-4 deja estos datos abiertos. |
| Fabricar una PCB multicapa | El prepreg contiene resina parcialmente curada. La humedad modifica su flujo en prensa. El grabado y la laminación pueden desplazar las capas de manera distinta según la orientación del tejido. La preparación de la pared taladrada condiciona el depósito posterior de cobre. [Guía de Isola, partes 1–5][proceso] | Historial de almacenamiento, apilado y cobre final por capa, ciclo de prensa, compensación dimensional del taller y microsección de un cupón que muestre registro y metalización. |
| Mecanizar una carcasa | Para dos alojamientos con posición relativa crítica, Protolabs aconseja mecanizar los rasgos relacionados en una misma sujeción cuando sea posible. El recubrimiento modifica las superficies de ajuste y ciertos plásticos cambian de dimensión al absorber humedad. [Guía CNC de Protolabs][cnc] | Aleación y temple o grado de polímero, caras de referencia, holgura funcional, espesor de acabado y condiciones de humedad y temperatura en inspección y uso. |
| Estimar la temperatura de un componente | TI muestra que la resistencia térmica entre unión y ambiente depende de la placa y del entorno de ensayo. Cambiar planos de cobre o flujo de aire altera la disipación, aun conservando el encapsulado. [TI, sección 1][ti] | Potencia disipada y su evolución, vías y planos térmicos, contacto con la carcasa, temperatura y movimiento del aire. MAT-01 toma el cambio de temperatura como entrada. |
| Evaluar confiabilidad de una vía | En los cupones de Goddard sometidos a ciclos térmicos, el cobre se agrietó en la pared de vías metalizadas. En esas muestras, el espesor del cobre que envolvía el borde de la vía mostró poca correlación con los ciclos hasta fallo. [NASA, resultados del estudio][nasa] | Diámetro y espesor de pared reales, ductilidad del depósito, perfil de reflujo y ciclos de servicio, tamaño de muestra, definición de fallo y registros de continuidad. Generalizar a otra construcción requiere evidencia representativa. |

## Modelo y contraejemplo

**ΔL = αᵢ L₀ ΔT**. ΔL es la variación de longitud con signo en metros, L₀ es la longitud inicial en metros, αᵢ es el coeficiente lineal en la dirección elegida en K⁻¹ y ΔT es el incremento de temperatura en kelvin. La longitud se toma entre los mismos dos puntos antes y después del cambio. El modelo supone expansión libre, deformación pequeña, temperatura uniforme en la pieza y un coeficiente aproximadamente constante en el intervalo. [NIST, ec. 3.3 y sección 3.3.1][nist]

| Caso | Entradas | Resultado y contraste |
| --- | --- | --- |
| Referencia publicada | Bloque de acero de 0,100 m, incremento de 1 K, coeficiente de 11,5 × 10⁻⁶ K⁻¹. | 1,15 × 10⁻⁶ m. Coincide con el ejemplo numérico del NIST, p. 20. [Monografía][nist] |
| Aplicación al espesor Z | Espesor supuesto de 0,0016 m, incremento de 40 K y coeficiente Z típico de 45 × 10⁻⁶ K⁻¹ por debajo de la transición. | 2,88 × 10⁻⁶ m. La referencia aritmética usa 45 µm por metro y kelvin, 40 K y 0,0016 m. Isola aporta el coeficiente. [Ficha][isola] |
| Control negativo | Mismo espesor e intervalo. Se sustituye únicamente el coeficiente Z por el de X, 13 × 10⁻⁶ K⁻¹. | 0,832 × 10⁻⁶ m. La desviación de 2,048 × 10⁻⁶ m supera el umbral y el caso del acero sigue pasando. [Informe del control](evidencia/control-eje.json) |

**Contraejemplo físico.** Si un útil rígido inmoviliza ambos extremos de una pieza ideal, su separación permanece fija durante el calentamiento y aparecen esfuerzos de restricción. La fórmula calcula cuánto se dilataría libremente. Otro límite aparece al calentar el 370HR a través de su transición vítrea. Isola publica para Z un coeficiente típico posterior de 230 × 10⁻⁶ K⁻¹. Extrapolar el coeficiente previo a todo un ciclo de reflujo perdería ese cambio de comportamiento. [Ficha de Isola][isola]

## Reproducción y aceptación

Desde esta carpeta, ejecutar los dos comandos con Python 3. La rutina localiza las entradas respecto de su archivo. Ambos modos escriben JSON en la salida estándar.

```sh
python3 -B ensayo_expansion.py
python3 -B ensayo_expansion.py --control-eje
```

El primer comando devuelve **0** cuando ambos valores quedan a una distancia máxima de 10⁻¹² m de sus referencias. El segundo devuelve deliberadamente **1** al evaluar el eje equivocado con la misma tolerancia. El umbral comprueba la operación en coma flotante. La incertidumbre del material y la tolerancia admisible de fabricación requieren datos independientes. [Rutina](ensayo_expansion.py) · [Resultado nominal](evidencia/nominal.json) · [Control negativo](evidencia/control-eje.json)

## Fuentes primarias

Acceso público el **5 de diciembre de 2026**. Las fechas siguientes identifican las versiones consultadas.

| Emisor y documento | Revisión o fecha | Ubicación utilizada |
| --- | --- | --- |
| NIST, *The Gage Block Handbook* | Monografía 180, junio de 1995, edición original | Secciones 3.3 y 3.3.1, p. impresa 20. [PDF][nist] |
| Isola, ficha *370HR* | Revisión B, actualización del 18 de noviembre de 2026 | Tabla de valores típicos, p. 2. CTE por eje y régimen térmico. [Ficha][isola] |
| Isola, *370HR Processing Guide* | PDF actualizado el 18 de noviembre de 2026 según el pie de página | Partes 1 a 5, desde el almacenamiento hasta la preparación del taladro. [Guía][proceso] |
| Protolabs, guía de tolerancias de mecanizado CNC | Edición web británica, sin número de revisión ni fecha editorial visibles | Secciones sobre acabado, capacidad del proceso e inspección. [Guía][cnc] |
| Texas Instruments, *Semiconductor and IC Package Thermal Metrics* | SPRA953D, revisión D, marzo de 2024 | Sección 1, pp. 2–5. [Nota de aplicación][ti] |
| NASA OSMA, *Printed Circuit Board Assessments at NASA Drive Update to Industry Standard* | Informe web del 7 de septiembre de 2017 | Ensayos y resultados de Goddard. [Informe][nasa] |

[nist]: https://nvlpubs.nist.gov/nistpubs/Legacy/MONO/nistmonograph180.pdf#page=30
[isola]: https://www.isola-group.com/wp-content/uploads/data-sheets/370hr-laminate-prepreg.pdf?t=91797246
[proceso]: https://www.isola-group.com/wp-content/uploads/data-sheets/370hr-laminate-prepreg_Processing_Guide_new.pdf?t=1422527329
[cnc]: https://www.protolabs.com/en-gb/resources/design-tips/fine-tuning-tolerances-for-cnc-machined-parts/
[ti]: https://www.ti.com/lit/an/spra953d/spra953d.pdf
[nasa]: https://sma.nasa.gov/news/articles/newsitem/2017/09/07/printed-circuit-board-assessments-at-nasa-drive-update-to-industry-standard
