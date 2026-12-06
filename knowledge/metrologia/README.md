# Metrología dimensional de un encaje eje–agujero

¿Qué juego admite el diseño y qué medición permitiría aceptar una pareja fabricada? El diseño sintético admite **20 a 60 µm de juego diametral** para un requisito de **15 a 65 µm**. Si la desviación superior del eje pasa de +10 a +35 µm, el caso extremo da **5 µm de interferencia** con el mismo dibujo nominal. Para la inspección se usa una regla distinta. Con incertidumbre expandida de 10 µm, una lectura de 22 µm queda dentro de la especificación y fuera de la zona de aceptación.

| ID | Qué se comprueba | Nivel | Estado |
| --- | --- | --- | --- |
| MET-01 | Geometría 2D, cuatro combinaciones límite y sensibilidad a cada diámetro | comprobación CAD | ejecutado |
| MET-02 | Propagación de incertidumbre y regla de aceptación con observaciones sintéticas | simulación | ejecutado |
| MET-03 | Inspección de una pareja física a temperatura de referencia | banco | documentado |

El [catálogo](catalog.json) identifica las entradas, los criterios y la evidencia de cada prueba. El alcance termina en la sección ideal y en el cálculo metrológico. Una medición trazable, un ensayo de montaje y una certificación requerirían evidencia adicional.

## Reproducción desde la raíz del repositorio

Con Python 3 estándar (ejecución de referencia en 3.9.6) se pueden correr ambos casos y cotejarlos con las salidas guardadas. Los comandos leen archivos locales.

```sh
python3 -B knowledge/metrologia/comprobar.py
python3 -B knowledge/metrologia/comprobar.py --mutacion
python3 -B knowledge/metrologia/test_fixture.py
```

El primer comando devuelve 0. El segundo devuelve 1 por incumplimiento del requisito de juego. El tercero comprueba el código real del proceso, los resultados de referencia y la causa del rechazo. Devuelve 0 cuando pasan los dos controles. [Salida positiva](evidencia/positivo.json) · [Salida de la mutación](evidencia/mutacion.json).

## MET-01 · Del dibujo a los extremos

El [DXF original](seccion.dxf) describe una sección XY con dos entidades CIRCLE en las capas AGUJERO y EJE. El [fixture](fixture.json) fija **milímetros por unidad de dibujo** y expresa las desviaciones sobre **diámetros** en micrómetros. Al importar el DXF R12 se debe seleccionar esa misma escala. El lector comprueba ambas capas, centros en el origen y radios positivos. Los cálculos usan longitudes SI (m), presentadas en mm o µm.

| Relación y símbolos | Hipótesis y dominio | Ejemplo y cotejo | Contraejemplo |
| --- | --- | --- | --- |
| Diámetro nominal de cada pieza, x₀ = 2R. R y x₀ son longitudes. | R > 0, sección circular perpendicular al eje y escala uniforme. | Un radio CAD de 5,010 mm da un diámetro de agujero de 10,020 mm. Autodesk identifica el grupo 40 de CIRCLE como radio y 10/20/30 como centro. [DXF 2024](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-8663262B-222C-414D-B133-4A8506A27C18.htm) | Interpretar 5,010 mm como diámetro reduciría a la mitad la cota extraída. Una elipse necesita dos semiejes. |
| Límites xₗ = x₀ + eₗ y xᵤ = x₀ + eᵤ. Tolerancia T = xᵤ − xₗ. Las desviaciones e son longitudes con signo. | Desviaciones diametrales respecto al mismo valor de referencia, xᵤ ≥ xₗ > 0. | 10,020 mm con desviaciones de −10 y +10 µm admite [10,010, 10,030] mm. El ancho T es 20 µm. JCGM define la tolerancia por la diferencia de límites. [JCGM 106, §§3.3.5–6](https://doi.org/10.59161/JCGM106-2012) | Tomar la semiamplitud de 10 µm como tolerancia total omite la mitad del intervalo. Atribuirla al instrumento carece de presupuesto de incertidumbre. |
| Diferencia diametral firmada J = D − d. D es el diámetro interior y d el exterior. Extremos Jₘᵢₙ = Dₗ − dᵤ y Jₘₐₓ = Dᵤ − dₗ. Todas son longitudes. | Cilindros ideales rígidos alineados a igual temperatura. Para que ambos extremos sean alcanzables debe poder aparearse cualquier extremo del agujero con cualquier extremo del eje. El criterio es bilateral e inclusivo. | El eje admite [9,970, 9,990] mm. Las cuatro combinaciones producen 40, 20, 60 y 40 µm. Se comprueba que ambas esquinas críticas coinciden con las definiciones ISO del ajuste con juego. [ISO 286-1, §3.3.1](https://cdn.standards.iteh.ai/samples/45975/c0a5df14167f48eebc6c17dc4da5f9c4/ISO-286-1-2010.pdf#page=12) | En la mutación, el eje máximo mide 10,015 mm y el agujero mínimo 10,010 mm. J = −5 µm indica interferencia antes del montaje. Un emparejamiento selectivo podría excluir esa combinación. |
| Sensibilidades cᴰ = ∂J/∂D = +1 y cᵈ = ∂J/∂d = −1, en m/m (unidad 1). En cada entrada se mide el cambio de J dividido por el paso h, longitud positiva. | Perturbar solo un diámetro, manteniendo fijo el otro. Para esta relación lineal el cociente coincide exactamente con la derivada. | Con h = 1 µm, el juego nominal de 40 µm pasa a 41 µm al ampliar el agujero y a 39 µm al ampliar el eje. Es la especialización de los coeficientes de sensibilidad de la GUM. [JCGM 100, §§5.1.3–4](https://doi.org/10.59161/JCGM100-2008E) | Aumentar ambos diámetros 1 µm produce cambio nulo. Ese ensayo conjunto no permite deducir la sensibilidad individual. Al perturbar el radio en 1 µm, el diámetro cambia 2 µm. |

Un juego diametral favorable tampoco garantiza movimiento libre de ejes inclinados, cilindros ovalados o superficies con rebabas. ISO 286-1 delimita su tratamiento de tamaños y ajustes sin restricciones de orientación ni ubicación. [Alcance de ISO 286-1](https://www.iso.org/standard/45975.html).

## MET-02 · De una observación a una decisión

La **tolerancia** establece qué valores de la propiedad se permiten. La **incertidumbre de medida** describe la dispersión de los valores atribuibles al mensurando con la información disponible. La **regla de decisión** indica qué resultados medidos permiten aceptar el objeto. Aquí el mensurando es la diferencia entre los dos diámetros definidos bajo las mismas condiciones. Las cinco parejas de lecturas y el presupuesto son sintéticos. [VIM 3, §2.26](https://jcgm.bipm.org/vim/en/2.26.html) · [JCGM 106, §§3.3.5–12](https://doi.org/10.59161/JCGM106-2012).

| Relación y símbolos | Hipótesis y dominio | Ejemplo y cotejo | Contraejemplo |
| --- | --- | --- | --- |
| u꜀ = √(uᴰ² + uᵈ² − 2ρuᴰuᵈ). uᴰ y uᵈ son incertidumbres estándar de las estimaciones corregidas de D y d. u꜀ es la incertidumbre estándar combinada (m). ρ es su correlación (unidad 1). | Incertidumbres finitas no negativas, correlación entre −1 y +1 cuando ambas son positivas. Modelo lineal con ambos componentes completos para el ejemplo. | Con 3 y 4 µm y ρ = 0, u꜀ es 5 µm. La ecuación 13 de JCGM 100 da el signo negativo del término cruzado al insertar +1 y −1. [JCGM 100, §§5.1–5.2](https://doi.org/10.59161/JCGM100-2008E) | Una contribución común puede correlacionar ambas mediciones. Para ρ = +1 el resultado es 1 µm. Para −1 es 7 µm. Usar 5 µm en ambos extremos de correlación sería incorrecto. |
| U = k u꜀, con U en m y k, factor de cobertura, de unidad 1. Para una estimación y del juego en m se considera [y − U, y + U]. | k positivo, intervalo simétrico razonable. La probabilidad de cobertura depende de la distribución y de los grados de libertad. | Con k = 2 y u꜀ = 5 µm, U es 10 µm. Para y = 40 µm el intervalo es [30, 50] µm. [JCGM 100, §§6.2–6.3](https://doi.org/10.59161/JCGM100-2008E) | Con pocos grados de libertad, elegir k = 2 por costumbre no justifica atribuir un 95 % de cobertura. Este fixture no asigna una probabilidad. |
| Aceptar si L + U ≤ y ≤ H − U. L y H son los límites de especificación del juego, en m. | Regla binaria elegida para este ejercicio, con guarda simétrica U, extremos inclusivos e intervalo de aceptación no vacío. En un suministro real la regla debe acordarse. | [15, 65] µm y U = 10 µm dan [25, 55] µm de aceptación. Las lecturas de 25, 40 y 55 µm pasan. Se aplican las guardas interiores descritas en §8.3.2 y en la figura 12. [JCGM 106](https://doi.org/10.59161/JCGM106-2012) | Para y = 22 µm el extremo inferior de cobertura es 12 µm. Para 56 µm el superior es 66 µm. Ambos casos quedan sin aceptación. El resultado por sí solo no demuestra que el juego verdadero esté fuera de especificación. |

## MET-03 · Protocolo de banco pendiente

1. Identificar ambas piezas y acordar el mensurando, las secciones, el operador de tamaño y las condiciones de referencia. Si se requiere libertad de montaje, definir además los controles de forma, alineación y longitud de acoplamiento que exija el plano.
2. Acondicionar piezas y patrones a la temperatura acordada. Registrar temperaturas, estabilización, resolución, identificación y vigencia de la calibración. Preparar un alesómetro con patrón adecuado y un micrómetro exterior verificando sus indicaciones con los patrones.
3. Registrar lecturas repetidas en las secciones y orientaciones acordadas, con fuerza controlada. Conservar lecturas individuales, correcciones y dispersión. Si la geometría observada invalida el modelo de cilindro, revisar el método antes de emitir el resultado.
4. Estimar uᴰ, uᵈ y su correlación con aportes de patrones, repetibilidad, temperatura, resolución y método. Justificar k, aplicar la regla acordada al juego corregido y registrar incertidumbre, decisión, responsable y observaciones.

Para ejecutar ese protocolo faltan piezas, plano funcional, instrumentos calibrados, registros ambientales, presupuesto de incertidumbre y regla aceptada por las partes. Los resultados del catálogo acreditan únicamente la lectura del dibujo y los cálculos sobre datos sintéticos.

## Fuentes primarias

Consultadas el 5 de diciembre de 2026 (Santiago). El dibujo, las dimensiones y las observaciones son originales del fixture.

| Fuente y versión | Fecha de edición | Acceso y uso |
| --- | --- | --- |
| Autodesk, referencia DXF de AutoCAD 2024 | Edición de producto 2024 | Lectura libre, sin paywall. Grupo 40 y coordenadas del centro de CIRCLE. [Documentación](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-8663262B-222C-414D-B133-4A8506A27C18.htm) |
| ISO 286-1:2010, 2.ª ed. | Abril de 2010. La ficha registra la corrección de 2013. | Ficha y muestra consultadas de acceso libre. Texto íntegro de pago. Definiciones de juego e interferencia en §3.3 de la muestra de 2010. Las cotas del fixture son propias. [Ficha ISO](https://www.iso.org/standard/45975.html) · [Muestra del texto ISO](https://cdn.standards.iteh.ai/samples/45975/c0a5df14167f48eebc6c17dc4da5f9c4/ISO-286-1-2010.pdf#page=12) |
| JCGM 100:2008(E), GUM 1995 con correcciones menores | 2008 | Texto completo libre, sin paywall. Coeficientes de sensibilidad, propagación con covarianza y factor de cobertura. [Edición BIPM](https://doi.org/10.59161/JCGM100-2008E) |
| JCGM 106:2012 | 2012 | Texto completo libre, sin paywall. Definiciones, aceptación con guarda y riesgo de decisión. [Edición BIPM](https://doi.org/10.59161/JCGM106-2012) |
| JCGM 200:2012, VIM, 3.ª ed. | 2012 | Vocabulario en línea libre, sin paywall. Entrada 2.26 sobre incertidumbre. [Entrada JCGM](https://jcgm.bipm.org/vim/en/2.26.html) |
