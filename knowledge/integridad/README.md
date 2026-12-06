# Integridad de señal y alimentación, compatibilidad electromagnética y seguridad eléctrica

**Resultado del carril 3.** En la simulación de una alimentación de 3,3 V, cambiar el condensador local de 100 nF a 10 µF redujo la caída al final del pulso de carga de 100,0 mV a 9,6 mV. Es una comparación entre dos circuitos ideales. Las otras fichas son procedimientos para revisar un diseño cuando se disponga del CAD y de los requisitos del producto. [Catálogo](catalog.json) · [Registro de ngspice](evidencia/ngspice.txt)

## Qué revisar en una placa

| Ficha | Pregunta de diseño | Evidencia que permite responder |
| --- | --- | --- |
| SI-RET | ¿Por dónde vuelve la corriente de una señal de flanco rápido, especialmente al cruzar de capa? | Superponer la pista con el cobre realmente rellenado de su referencia. Marcar cortes, cambios de referencia y trayectos de retorno en ambos extremos. [TI, SPRAAR7J, §2.4](https://www.ti.com/lit/an/spraar7j/spraar7j.pdf) |
| SI-PAR | ¿El par diferencial conserva su geometría y cumple el presupuesto de desfase de esa interfaz? | Contrastar sección, simetría de vías, tramos desacoplados y longitudes por capa con el apilado y la guía de la interfaz. Un par de igual longitud puede atravesar discontinuidades muy distintas. [TI, SPRAAR7J, §§2.3 y 3](https://www.ti.com/lit/an/spraar7j/spraar7j.pdf) |
| PI-AB | ¿Qué parte de la excursión de tensión cambia al variar solo la capacidad local? | Medir en el nodo de carga antes y durante el mismo pulso. Al trasladarlo al CAD, seguir el lazo desde el condensador hasta los pines de alimentación y retorno. Una distancia corta entre cuerpos puede ocultar un retorno largo por vías. [Analog Devices, MT-101, pp. 2 y 6](https://www.analog.com/media/en/training-seminars/tutorials/mt-101.pdf) |
| EMC-EMI | ¿Qué camino podría llevar ruido de un nodo conmutado al exterior? | Dibujar fuente, trayecto y puerto o cable afectado. Registrar el modo de operación y la configuración física para una medición posterior. [Analog Devices, MT-095, pp. 1–4](https://www.analog.com/media/en/training-seminars/tutorials/mt-095.pdf) |
| EMC-INM | ¿Por dónde circularía una perturbación que entra por un conector accesible? | Seguir el trazado hasta la protección, su retorno y el receptor. Documentar la función a observar, por ejemplo la continuidad del enlace y su recuperación. [TI, SLVA680A](https://www.ti.com/lit/an/slva680a/slva680a.pdf) |
| SEG-BAR | ¿Qué fuente de energía podría alcanzar a una persona o iniciar un incendio, y qué barrera se interpone? | Inventariar fuentes, partes accesibles y salvaguardas en operación normal y ante un fallo pertinente. En cada barrera, distinguir el camino más corto por aire del recorrido sobre la superficie aislante. Incluir carcasa, tornillos y conectores. [IEC 62368-1](https://webstore.iec.ch/en/publication/69308) · [IEC 60664-1](https://webstore.iec.ch/en/publication/107319) · [TI, consideraciones de aislamiento](https://www.ti.com/document-viewer/lit/html/SSZTBV8) |

El campo `estado` toma un solo valor por ficha. **documentado** significa que existe un procedimiento, **implementado** que existe un caso reproducible pendiente de ejecución y **ejecutado** que se conserva el resultado de una corrida. El campo `nivel` identifica el método de comprobación previsto o utilizado y admite **comprobación CAD**, **simulación**, **banco** o **certificación**. La evidencia de este carril llega hasta simulación en PI-AB. La aplicabilidad normativa del producto permanece pendiente.

## Caso reproducible PI-AB

La fuente ideal alimenta dos ramas a través de resistencias independientes de 1 Ω. En cada rama, el condensador local y el sumidero de corriente comparten nodo y retorno. Se parte del punto de operación en continua. A 1 µs, ambas cargas empiezan a subir de 10 a 110 mA en 10 ns. Mantienen el nivel alto durante 1 µs y luego bajan en 10 ns. El análisis dura 4 µs con paso máximo de 1 ns. Los valores son entradas sintéticas elegidas para que se distinga el efecto del almacenamiento de carga. [Circuito SPICE](desacoplo-ab.cir)

| Medida en el nodo de carga | A · 100 nF | B · 10 µF |
| --- | ---: | ---: |
| Reposo, a 0,50 µs | 3,290000 V | 3,290000 V |
| Fin de la meseta, a 2,01 µs | 3,190004 V | 3,280439 V |
| Descenso desde el reposo, redondeado | 100,0 mV | 9,6 mV |

Para repetir la corrida en esta Mac, ejecutar desde esta carpeta:

```sh
DEVELOPER_DIR=/Library/Developer/CommandLineTools python3 -B reproducir.py
```

El programa verifica las cuatro tensiones frente a referencias redondeadas al milivoltio con una tolerancia absoluta de 1 mV, escogida para reproducir el ejemplo. En un equipo con el ejecutable de ngspice disponible también se puede correr `ngspice -b desacoplo-ab.cir` y comparar las cuatro medidas. El 5 de diciembre de 2026 la biblioteca ngspice 45.2 de KiCad produjo 4 020 puntos. Avisó que faltaba el archivo de inicialización `spinit`. La netlist emplea fuentes, resistencias y condensadores ideales incorporados, y el registro contiene las cuatro medidas. [Reproductor](reproducir.py) · [Salida del simulador](evidencia/ngspice.txt) · [API oficial de ngspice](https://ngspice.sourceforge.io/shared.html)

**Estimación manual para interpretar el resultado.** La caída de tensión de un condensador ideal que entrega corriente constante tiene magnitud **ΔV = I · Δt / C**. Aquí ΔV es la caída en voltios (V), I la magnitud de la corriente neta que sale del condensador en amperios (A), Δt la duración en segundos (s) y C la capacitancia en faradios (F). Se supone capacitancia constante y se omiten resistencia e inductancia serie. La expresión se aplica al intervalo durante el cual la corriente neta puede tratarse como constante. Si 10 µF entregan 0,10 A durante 1,0 µs, la caída es de 0,010 V. **Contraejemplo:** usar toda la corriente incremental de carga durante la meseta de A daría 1 V de caída. En ese circuito la fuente sigue conectada por 1 Ω y aporta cada vez más corriente al bajar la tensión del nodo. La corrida obtiene unos 0,100 V. [TI, SLOA360A, ecuación 2, p. 5](https://www.ti.com/lit/pdf/sloa360)

Para decidir sobre una placa concreta faltan el perfil real de carga, el margen de tensión admisible en sus pines, la dinámica del regulador y la capacitancia efectiva bajo polarización. También importan la resistencia e inductancia serie y las conexiones de ida y retorno. El A/B por sí solo no permite escoger un componente ni predecir emisiones. [Analog Devices, MT-101](https://www.analog.com/media/en/training-seminars/tutorials/mt-101.pdf)

**Interfaces rápidas.** Las fichas por interfaz (impedancia, desfase, vías, componentes obligatorios y prueba en hardware), la plantilla de reglas de DRC, los verificadores propios y los bloques de referencia están en [../interfaces/](../interfaces/README.md). Sus pruebas `IFZ-LINEA`, `IFZ-DRC`, `IFZ-GEOM` e `IFZ-BANCO` figuran en este catálogo.

## Normas candidatas y alcance de las fichas públicas

Se consultaron las fichas del editor IEC el 5 de diciembre de 2026. En las cuatro, el resumen oficial es público y el texto íntegro es de pago. La siguiente síntesis identifica cuándo abrir cada norma. Antes de fijar un criterio de aceptación se necesita identificar producto, mercado, edición adoptada y apartado aplicable.

| Norma y edición consultada | Alcance según el resumen oficial | Qué queda por determinar en un proyecto |
| --- | --- | --- |
| CISPR 32:2015 + AMD1:2019, consolidada 2.1 | Emisiones de equipos multimedia con alimentación nominal de hasta 600 V según la ficha. Distingue clases A y B y trata la reproducibilidad de las mediciones. | Confirmar que el equipo final pertenece a la familia multimedia, determinar clase, puertos y configuración. Los 600 V delimitan el alcance de alimentación. Los límites de emisión y montajes se consultan para el caso concreto. [Ficha IEC](https://webstore.iec.ch/en/publication/65836) |
| CISPR 35:2016, edición 1.0 | Inmunidad de equipos multimedia con alimentación nominal CA o CC de hasta 600 V. Se ocupa de que las funciones previstas operen en su entorno y de que las pruebas sean reproducibles. | Identificar funciones, puertos, fenómenos y criterios de comportamiento del equipo. Un dibujo del recorrido de una descarga solo sustenta una hipótesis de acoplamiento. [Ficha IEC](https://webstore.iec.ch/en/publication/25667) |
| IEC 62368-1:2023, edición 4.0, versión corregida 2025-08 | Seguridad de equipos de audio, vídeo y tecnologías de la información y comunicación. Clasifica las fuentes de energía y exige salvaguardas frente a lesiones y daños por incendio. | Confirmar familia de producto, personas expuestas, energía disponible, salvaguardas y condiciones de fallo. Un riel interno de 3,3 V aporta solo un dato de esa investigación. [Ficha IEC](https://webstore.iec.ch/en/publication/69308) |
| IEC 60664-1:2020 + AMD1:2025, consolidada 3.1 | Coordinación de aislamiento para equipos conectados a sistemas de baja tensión hasta 1 000 V CA o 1 500 V CC y frecuencias hasta 30 kHz. Cubre uso hasta 2 000 m y orienta para altitudes mayores. Trata distancias en aire, líneas de fuga y aislamiento sólido. | Relacionar cada barrera con la norma de producto. Registrar tensión de trabajo y transitoria, altitud, contaminación, grupo de material y tipo de aislamiento. La ficha pública no establece una distancia en mm para esta placa. [Ficha IEC](https://webstore.iec.ch/en/publication/107319) |

Sin equipo final identificado, las decisiones de clase, límites, niveles de inmunidad, distancias exigidas y conformidad quedan abiertas. Las fichas CAD indican qué capturar para resolverlas. El único resultado ejecutado pertenece al circuito sintético anterior.
