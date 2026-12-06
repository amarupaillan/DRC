# Mecánica de un voladizo rectangular

Una carga de punta de 1,2 N dirigida hacia abajo produce una flecha de **−0,300000 mm** en la viga ideal del ejemplo. La integración numérica independiente dio **−0,299982 mm** con 64 tramos. Invertir el signo de la carga en esa integración produjo una flecha hacia arriba y el programa terminó con código 1. El caso verifica un cálculo en simulación. La geometría, el material y el ciclo son sintéticos.

## Reproducir el resultado

Con Python 3 estándar, ejecutar desde la raíz del repositorio. Cada comando imprime su informe JSON en la terminal. El primero debe devolver 0 y el segundo debe devolver 1. El segundo usa el mismo criterio de aceptación que el primero.

```sh
python3 -B knowledge/mecanica/runner.py
python3 -B knowledge/mecanica/runner.py --control-signo
```

Las salidas guardadas incluyen versión de Python, SHA-256 del programa y del fixture, magnitudes en SI, resultados por malla y comprobaciones individuales. El fixture fija las referencias antes de la comparación. [Entradas y referencias](fixture.json) · [Programa](runner.py) · [Salida nominal](evidencia/nominal.json) · [Control negativo](evidencia/control-signo.json) · [Catálogo](catalog.json)

## Cargas, esfuerzos y deformación

El eje longitudinal parte de la raíz empotrada y llega a la punta libre. La dirección vertical positiva apunta hacia arriba. La carga puntual es positiva hacia abajo y actúa en el plano medio de flexión. Se idealiza un cuerpo recto y esbelto, con sección rectangular maciza constante, material homogéneo e isótropo en régimen elástico lineal, pequeños giros y secciones planas. Se omiten peso propio, cortante en la deformación, torsión y flexibilidad de la unión. El caso estático representa una carga aplicada lentamente. Un golpe exige conocer además su evolución temporal y la inercia del conjunto.

| Relación y símbolos en SI | Hipótesis, dominio y ejemplo | Verificación en la fuente y contraejemplo |
|---|---|---|
| Área transversal A = bh [m²] y segundo momento de área I = bh³/12 [m⁴]. b es el ancho y h la altura en la dirección de flexión [m]. | Rectángulo macizo, eje centroidal paralelo al ancho. Con b = 0,020 m y h = 0,006 m se obtienen 0,00012 m² y 3,6 × 10⁻¹⁰ m⁴. | M1 §7.2 usa la sección rectangular para la masa distribuida. M2 ec. 5 integra la sección sobre la altura para obtener I. Una sección hueca de iguales dimensiones exteriores pierde área y rigidez. Girar el rectángulo 90° conserva el área y cambia I. |
| Reacción vertical R = P [N]. Momento interno M(x) = −P(L−x) [N·m]. P es la carga de punta [N], L la luz libre y x la distancia desde la raíz [m]. | Equilibrio de una única carga perpendicular, desde la raíz hasta la punta. Con L = 0,30 m y P = 1,2 N, el empotramiento reacciona con 1,2 N hacia arriba y un par exterior antihorario de 0,36 N·m. El cortante tiene magnitud constante de 1,2 N. M vale −0,36 N·m en la raíz y cero en la punta. | M1 §4, equilibrio por corte. Si se reparte la misma fuerza uniformemente en la luz, se conserva la reacción vertical pero su resultante pasa por media luz y la magnitud del momento en la raíz baja a 0,18 N·m. |
| Tensión longitudinal σ = −My/I [Pa]. Deformación unitaria ε = σ/E [m/m]. y es la distancia vertical con signo desde el eje neutro [m], E el módulo de Young [Pa]. | Flexión nominal de sección homogénea, tensión uniaxial de fibra con respuesta elástica. En la fibra superior de la raíz, y = 0,003 m y E = 10¹¹ Pa dan +3 MPa y +30 µm/m. La fibra inferior cambia de signo. | M2 ecs. 3 y 7, M1 ec. 4.6 para la magnitud. Una entalla en la mordaza introduce concentración local. Una fibra plastificada conserva deformación residual y el cociente elástico pierde validez para la deformación total. |
| Curvatura κ(x) = M(x)/(EI) [m⁻¹]. Flecha v(L) = −PL³/(3EI) [m]. v es el desplazamiento vertical de la línea media. | Misma viga y carga. Giro y desplazamiento iniciales nulos en el empotramiento. La curvatura en la raíz es −0,010 m⁻¹ y la flecha de punta es −0,000300 m. | M1 ecs. 4.7 a 4.10 y M3 p. 1. M1 llama positiva a la magnitud descendente de la flecha final. Aquí se mantiene el signo vertical de M3. Una base que rota añade desplazamiento de punta. En una viga corta y gruesa, la deformación por cortante puede ser apreciable. |

## Comparación independiente de la flecha

El primer cálculo evalúa la expresión cerrada de M3. El segundo parte del diagrama de momentos de M1 y acumula dos integrales desde la raíz, primero de curvatura a giro y después de giro a desplazamiento. El integrador solo recibe luz, rigidez, carga y número de tramos. Ambos caminos comparten geometría, material e hipótesis de viga. Por ello, el acuerdo comprueba la implementación y su signo dentro de ese modelo.

En cada tramo, el incremento de una integral se aproxima por **Δx·(gᵢ + gᵢ₊₁)/2**. Δx es la longitud del tramo [m], i el índice sin unidades y g el integrando en cada extremo. Aplicada a κ [m⁻¹] da el incremento de giro [rad]. Aplicada al giro da el incremento de v [m]. Con 64 tramos, el primero mide 0,0046875 m y el giro pasa de cero a aproximadamente −0,00004651 rad. La curvatura lineal se integra exactamente por trapecios en aritmética exacta. El giro cuadrático introduce el error de discretización observado en la segunda integral. N1 §3.5(i) fundamenta la regla para una función suave por tramo. Un salto de momento dentro de un tramo exige dividir la malla allí para conservar esa justificación.

| Tramos | Flecha numérica [mm] | Error absoluto frente a la solución cerrada [m] |
|---:|---:|---:|
| 16 | −0,299707031 | 2,92969 × 10⁻⁷ |
| 32 | −0,299926758 | 7,32422 × 10⁻⁸ |
| 64 | −0,299981689 | 1,83105 × 10⁻⁸ |

El programa exige error decreciente y como máximo 2 × 10⁻⁸ m con 64 tramos. Para este fixture el criterio distingue la malla fina de la intermedia. Las referencias algebraicas admiten una diferencia relativa de 10⁻¹² por redondeo, salvo la frecuencia, cuyo valor tabulado tiene cuatro decimales. En el control se invierte únicamente la carga del integrador. Con 64 tramos da **+0,299982 mm** y el error sube a **0,599982 mm**. Ambas comprobaciones numéricas fallan. Las tolerancias pertenecen a esta regresión de software.

## Vibración y fatiga

| Relación y símbolos en SI | Hipótesis, dominio y ejemplo | Verificación en la fuente y contraejemplo |
|---|---|---|
| Primera frecuencia lateral f₁ = ξ₁² √(EI/(ρA)) / (2πL²) [Hz]. ρ es la densidad [kg/m³], ξ₁ = 1,875104 es el primer parámetro modal adimensional del voladizo y π es adimensional. | Oscilación libre, lineal y sin amortiguamiento de una viga uniforme con masa distribuida y punta libre, sin masa añadida ni precarga axial. Con la geometría anterior y ρ = 2500 kg/m³, f₁ = 68,1113 Hz. | M1 §7.2, ecs. 7.11–7.12, da la raíz y la frecuencia angular. La ec. 7.3 relaciona la frecuencia angular con el periodo. Colocar un sensor con masa apreciable en la punta cambia la condición dinámica. El §7.1 trata el caso de masa terminal dominante. |
| Amplitud σₐ = (σmáx − σmín)/2 [Pa] y tensión media de los extremos σₘ = (σmáx + σmín)/2 [Pa]. σmín y σmáx son los extremos firmados del mismo ciclo, en la misma fibra y dirección [Pa]. | Para el ciclo sintético de −1 a +3 MPa, la amplitud es 2 MPa y la media 1 MPa. Se trata de una entrada cíclica adicional e independiente del caso estático. | F1, fig. 6, distingue componente alternante y nivel medio. Un ciclo de +1 a +5 MPa conserva 2 MPa de amplitud y eleva la media a 3 MPa. Dos extremos globales de una historia irregular ocultan los ciclos intermedios. En una onda con permanencias desiguales, la media temporal también puede diferir del punto medio de los extremos. |

La primera frecuencia describe un modo propio. Para calcular el desplazamiento forzado o la tensión dinámica hacen falta la dirección, el espectro y la amplitud de la excitación, el amortiguamiento, la distribución de masas y la rigidez del montaje. Una frecuencia del entorno cercana al modo justifica estudiar la respuesta, pero por sí sola no determina su amplitud.

La curva S–N vincula el nivel de tensión cíclica con ciclos hasta un criterio de fallo definido. Interpretarla exige saber si su ordenada indica amplitud o rango completo y qué tensión media, geometría y población de probetas representa. NASA obtuvo curvas distintas por configuración de probeta bajo una misma condición de material y carga completamente alternante. Para estimar la vida de una pieza faltan aleación y tratamiento, acabado y entallas, estado de la unión, temperatura y ambiente, secuencia de ciclos, curva representativa con dispersión y criterio de fallo. Estos datos sintéticos permiten describir el ciclo y dejan indeterminados el daño y la vida. [F1, curvas S–N y efecto de la media](https://ocw.mit.edu/courses/3-91-mechanical-behavior-of-plastics-spring-2007/ee889472ac45a2049ccce27f914ca57c_24_fatigue.pdf#page=3) · [F2, NASA Langley](https://ntrs.nasa.gov/citations/19980228273)

## Fuentes y alcance de la consulta

Síntesis propias. Consulta del 5 de diciembre de 2026. Acceso público sin muro de pago ni cuenta en los seis recursos consultados. Las fechas identifican el documento o su edición web.

| ID | Autor, edición y ubicación | Qué se contrastó |
|---|---|---|
| M1 | MIT, 2.002, *Laboratory Module No. 1*, primavera de 2004, §§4 y 7. [Documento](https://ocw.mit.edu/courses/2-002-mechanics-and-materials-ii-spring-2004/9aebe9fc6669d928aa716a5033cc9c9f_lab_1_s04.pdf) | Equilibrio del voladizo, integración desde el empotramiento y parámetros modales de una viga uniforme. |
| M2 | David Roylance, MIT, *Stresses in Beams*, 21-11-2000, ecs. 3 y 5–7. [Documento](https://ocw.mit.edu/courses/3-11-mechanics-of-materials-fall-1999/96d839b02e4a6c63cf8031800e89cccd_MIT3_11F99_bstress.pdf) | El segundo momento depende del eje elegido. La flexión separa una cara traccionada de otra comprimida. |
| M3 | Carol Livermore, MIT, 2.001, lección 23 según portada, 29-11-2006, p. 1. [Documento](https://ocw.mit.edu/courses/2-001-mechanics-materials-i-fall-2006/e5a0d036c217b7c10b335ab17b56dcad_lec21.pdf) | Solución cerrada para carga vertical descendente en la punta libre, con desplazamiento vertical firmado. |
| N1 | NIST, *Digital Library of Mathematical Functions*, v1.2.8, 15-09-2026, §3.5(i), ecs. 3.5.1–3.5.3. [Sección](https://dlmf.nist.gov/3.5#i) | La integración trapezoidal compuesta acumula aportes de extremos. En una función suave el error global decrece cuadráticamente con el paso. |
| F1 | David Roylance, MIT, *Fatigue*, 01-05-2001, pp. 3–4, figs. 4–6. [Documento](https://ocw.mit.edu/courses/3-91-mechanical-behavior-of-plastics-spring-2007/ee889472ac45a2049ccce27f914ca57c_24_fatigue.pdf) | Interpretación de curvas S–N, dispersión y efecto de la tensión media. |
| F2 | Herbert A. Leybold, NASA Langley, NASA-TN-D-439, 01-10-1960. [Registro y resumen del informe original](https://ntrs.nasa.gov/citations/19980228273) | Ensayos publicados de chapas de 17-7 PH en condición TH 1050, lisas y entalladas. La ficha identifica carga axial completamente alternante y temperatura ambiente. Se consultó el resumen oficial para delimitar la transferencia de sus resultados. |
