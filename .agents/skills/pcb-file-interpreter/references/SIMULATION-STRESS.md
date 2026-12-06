# Simulación y estrés

Nada de este skillset energiza, calienta ni carga una placa. La simulación es cálculo sobre un modelo declarado y el estrés es software: volumen de archivos, tiempos y entradas hostiles. Lo que solo se puede establecer con una medición se lista como pendiente de banco.

## Simulación eléctrica y térmica

```sh
S=.agents/skills/pcb-file-interpreter
pcbfi() { python3 -I -B "$S/scripts/pcbfi.py" "$@"; }
pcbfi simulate "$S"/fixtures/sim/led-r1-d1.model.json      # código 0 si se ejecutó, 2 si quedó not_executed
```

### Qué es

Fórmulas cerradas de teoría de circuitos evaluadas sobre los parámetros que declara el modelo ([esquema](../schema/sim-model.v1.schema.json)). No es SPICE y no reemplaza una medición.

Cada parámetro declara:

| Campo | Regla |
|---|---|
| `nominal` + `tolerance` (relativa), o `min` + `max` | Obligatorio. Una tolerancia cero también se declara. |
| `unit` | Voltios (`V`), ohmios (`ohm`) o faradios (`F`), según el parámetro. |
| `source` | Obligatorio: de dónde sale el valor. |
| `sourceLevel` | Obligatorio: `normativo`, `fabricante`, `medido`, `heuristica` o `fixture`. Son los niveles de confianza de [`08-reglas-de-construccion.md`](../../../../docs/pcbqa/handoff/08-reglas-de-construccion.md) §2.2, más `fixture` para valores de ejemplo. |
| `tempcoPpmPerC` o `tempcoAbsPerC` | Opcional. Sin coeficiente, el parámetro no varía con la temperatura. |

No hay valores por defecto. Si falta un parámetro, su fuente, su variación, el rango de temperatura o la semilla del Monte Carlo, el resultado es `not_executed` con el motivo (RU-25). Si algún parámetro es de nivel `fixture` o `heuristica`, el resultado trae `sourceWarning`: ejercita el modelo y no respalda una decisión de diseño.

### Circuitos

| `circuit` | Fórmula | Parámetros | Salidas | Lo que el modelo deja fuera |
|---|---|---|---|---|
| `led_series_resistor` | I = max(0, (Vs − Vf)/R) | `Vs`, `R`, `Vf` | `I`, `P_R`, `P_LED`, `V_R` | La curva I–V real del LED: Vf se toma constante, sin resistencia dinámica. |
| `voltage_divider` | Vout = Vin·(R2‖RL)/(R1 + R2‖RL) | `Vin`, `R1`, `R2`, `RL` opcional | `Vout`, `I_in`, `P_R1`, `P_R2`, `I_load` | Impedancia de la fuente, ruido, respuesta dinámica. |
| `rc_lowpass` | τ = R·C; fc = 1/(2π·R·C) | `R`, `C` | `tau`, `fc` | Carga, ESR, variación de C con tensión y envejecimiento. |

### Análisis

| Análisis | Qué hace | Límite |
|---|---|---|
| Nominal | Evalúa en los valores nominales a la temperatura de referencia. | — |
| Esquinas | Todas las combinaciones de mínimo y máximo de cada parámetro variable, en la temperatura mínima y en la máxima. Informa el extremo de cada salida y en qué esquina ocurre. | 12 parámetros variables. Los extremos entre esquinas pueden diferir, especialmente para potencia. |
| Barrido (`sweep`) | Recorre un parámetro; para carga, `RL` con valores numéricos u `"open"`. Los demás quedan en nominal. | 10 000 puntos. |
| Monte Carlo | Muestreo con semilla obligatoria, `uniform` o `normal_3sigma_truncated`, con temperatura uniforme en el rango. | 200 000 muestras. La fracción dentro de límites es del modelo, no un rendimiento de producción. |
| Térmico | Tj = Ta + P·θJA con la mayor potencia entre las esquinas evaluadas y la temperatura ambiente máxima. Reducción lineal de potencia si se declara. | Régimen permanente, una sola resistencia térmica. Sin θJA con fuente: `not_executed`. |

Los límites (`specs`) también llevan fuente. Un límite sin fuente no se comprueba.

Estados posibles de una comprobación: `within_limits_in_model`, `outside_limits_in_model` y `not_executed`. No existe un estado «aprobado». Todo resultado lleva `level: "simulation_model"`, `notAGuarantee: true` y `requiresBench`.

Si el Monte Carlo no encuentra ninguna muestra fuera de límites pero una esquina sí está fuera, el resultado marca `cornerDisagreement`. Manda el análisis de esquinas.

### Resultados de las fixtures

Los resultados completos están en [`evidence/sim/`](../evidence/sim/). Todos los parámetros son de nivel `fixture`: los números validan las fórmulas contra el cálculo a mano y no describen un producto.

| Modelo | Nominal | Esquinas | Otros |
|---|---|---|---|
| `led-r1-d1`: 3,3 V ±5 %, R 100 Ω ±1 % con +100 ppm/°C, Vf 1,8–2,2 V, −10 a 50 °C | I = 13,00 mA | I entre 9,234 y 16,877 mA; P_R hasta 28,10 mW | Monte Carlo (20 000, uniforme, semilla 20261206): 9,551 a 16,506 mA entre percentiles 0,135 y 99,865. Térmico con θJA de fixture: Tj = 57,03 °C. Barrido de Vs de 3,0 a 3,6 V: 10 a 16 mA. |
| `divider-load`: 5 V, 10 kΩ ±1 % / 10 kΩ ±1 % | Vout = 2,5000 V | 2,475 a 2,525 V | Barrido de carga: abierto 2,5000 V; 1 MΩ 2,4876 V; 100 kΩ 2,3810 V; 10 kΩ 1,6667 V; 1 kΩ 0,4167 V. |
| `rc-lowpass`: 10 kΩ ±1 %, 100 nF entre 85 y 115 nF, −40 a 85 °C | fc = 159,155 Hz | 136,208 a 190,370 Hz: fuera del límite de fixture de 190 Hz | El Monte Carlo (5000) llega a 189,924 Hz y no ve la esquina: `cornerDisagreement`. |
| `led-no-theta` | igual que el primero | igual | Térmico `not_executed`: θJA no declarado. |
| `led-missing-vf` | — | — | `not_executed`: falta `Vf`. |

Las pruebas comparan estos números con la fórmula escrita a mano con doce decimales.

### Qué requiere banco

`requiresBench` se devuelve siempre:

- Medir las salidas con instrumentos calibrados en las esquinas de temperatura declaradas.
- Las distribuciones reales de los componentes del lote. La tolerancia de catálogo no es la distribución.
- Ensayo térmico con termopar o cámara en el montaje real. El θJA de una hoja de datos no representa la placa.
- Envejecimiento, humedad, vibración y EMC.
- En el LED, su curva I–V real y la variación con la temperatura.

### Qué no hay

| Tema | Estado |
|---|---|
| SPICE (ngspice) | No instalado en la máquina de prueba. El resultado trae `ngspiceCrossCheck: not_executed`. No hay cruce implementado. |
| Ancho de pista por corriente (IPC-2221, IPC-2152) | Pendiente. El texto de la norma no está en el repo y las constantes no se citan de memoria. |
| Transitorios, respuesta en frecuencia más allá de fc, estabilidad | No implementado. |
| Integridad de señal y potencia, EMC | Fuera de alcance. Requiere otros motores y, al final, laboratorio. |
| Térmico distribuido (cobre, vías, convección) | No implementado. Solo resistencia térmica concentrada. |
| Fiabilidad (MTBF), fatiga de soldadura | No implementado. |

## Estrés no destructivo

```sh
pcbfi stress --sizes 10,100,1000,10000,50000 --engine-sizes 10,100,300,1000,3000 --out stress.json
```

Todo se genera en una carpeta temporal que se borra al terminar. No toca fixtures ni originales y no ejecuta el contenido de ninguna entrada. Devuelve 1 si alguna entrada hostil no se rechazó como se esperaba.

Medición guardada en [`evidence/stress/stress.json`](../evidence/stress/stress.json): macOS 27.2 arm64, Python 3.9.6, kicad-cli 10.0.8, 2026-12-06. Los tiempos son de una máquina y una corrida; sirven como orden de magnitud.

### Volumen y tiempo de parseo

Placas sintéticas con n resistencias 0603 y n pistas cortas.

| Huellas + pistas | Tamaño | Solo S-expression | Interpretación completa | Caudal | Memoria pico del proceso | Estado |
|---|---|---|---|---|---|---|
| 10 + 10 | 8,4 kB | 0,0007 s | 0,0011 s | 7,4 MB/s | 29 MB | `parsed` |
| 100 + 100 | 81 kB | 0,007 s | 0,010 s | 8,2 MB/s | 32 MB | `parsed` |
| 1000 + 1000 | 0,82 MB | 0,076 s | 0,119 s | 6,9 MB/s | 88 MB | `parsed` |
| 10 000 + 10 000 | 8,3 MB | 0,96 s | 1,28 s | 6,5 MB/s | 641 MB | `parsed` |
| 50 000 + 50 000 | 41,8 MB | — | 2,76 s hasta el rechazo | — | 1,23 GB | `invalid` / `sexpr_too_many_nodes` |

El último caso supera el límite de 5 millones de nodos y se rechaza con un código estable. Superar un límite es un resultado, no una caída. `interpret --max-nodes N` lo sube hasta 50 millones; la memoria crece en proporción (unos 75 MB por cada MB de archivo en esta medición).

Límites vigentes: 64 MB por archivo, profundidad 256, 5 millones de nodos, 5000 archivos por carpeta. ZIP: 2000 entradas, 64 MB por miembro, 256 MB en total y relación de compresión 200:1 por encima de 1 MB.

### Combinaciones de archivos

Los siete subconjuntos no vacíos de {placa, proyecto, esquema con su hoja} de `demo-led` A, como carpeta y como ZIP: 14 casos. En todos se arma el proyecto; hay `rulesHash` solo si está el `.kicad_pro`; lo que falta aparece en `missing`; carpeta y ZIP dan lo mismo.

### Entradas hostiles

Doce casos, todos rechazados con su código:

| Entrada | Código |
|---|---|
| 100 000 paréntesis anidados | `too_deep` (el parser no es recursivo) |
| Cadena sin cerrar | `unterminated_string` |
| Paréntesis de cierre de más; archivo truncado | `unbalanced` |
| Segunda lista en la raíz | `trailing_data` |
| Texto que no es una lista | `not_a_list` |
| Más nodos que el límite | `too_many_nodes` |
| ZIP con `../` | `path_traversal` |
| ZIP con ruta absoluta | `absolute_path` |
| ZIP con enlace simbólico | `symlink` |
| ZIP con un miembro de 12 MB de ceros (límite de prueba 8 MB) | `member_too_large_declared` |
| ZIP con relación de compresión alta | `compression_ratio` |

Los ZIP se leen en memoria: ningún miembro se escribe en disco.

### Escalado del motor

DRC real sobre las mismas placas sintéticas. Por construcción hay n pistas sueltas y 2·n conexiones pendientes.

| n | Tiempo del DRC | `track_dangling` en el reporte | `unconnected_items` en el reporte | ¿Truncado? |
|---|---|---|---|---|
| 10 | 0,51 s | 10 | 20 | no |
| 100 | 0,51 s | 100 | 200 | no |
| 300 | 0,55 s | 199 | 499 | sí |
| 1000 | 0,36 s | 199 | 499 | sí |
| 3000 | 0,95 s | 199 | 499 | sí |

Desde n = 300 el reporte deja de crecer: el motor trunca en 199 hallazgos por código y 499 conexiones pendientes. Ver [DRC y ERC](DRC-ERC.md#lo-que-el-motor-hace-y-conviene-saber).

### Qué no cubre el estrés

- Placas reales grandes con zonas rellenas, que tienen otra proporción de nodos por byte.
- Otros sistemas operativos, otras versiones de Python y otras versiones de KiCad.
- Concurrencia: varias corridas del motor a la vez.
- ERC a gran escala.
