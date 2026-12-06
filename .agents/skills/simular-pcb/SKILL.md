---
name: simular-pcb
description: Simula escenarios de operación y estrés de PCB en DRC con Monte Carlo. Estima márgenes, modos de fallo y probabilidad de aprobar un ensayo futuro mediante actualización bayesiana con datos de banco. Úsala para preguntas «qué pasaría si», tolerancias, rendimiento y comparación de revisiones.
---

# Simular una PCB y predecir un ensayo

Empieza por la pregunta que cambiará una decisión. Identifica la revisión, el bloque, el evento de aprobación y el perfil de estrés (magnitud, unidades, duración y ciclos cuando correspondan). Por ejemplo, «¿qué fracción de divisores mantiene VOUT entre 1,52 y 1,73 V al aumentar la carga sin superar la potencia por resistor?». Una placa simulada pasa si cumple **todos** los criterios declarados en el mismo ensayo.

## Elegir el motor y el escenario

- Si tu instalación incluye la CLI de la plataforma, consulta `./pcbqa/pcb --help` y `./pcbqa/pcb catalogo`. Para un proyecto KiCad identifica revisión, topología y valores con `verificar`. Para el módulo paramétrico consulta los parámetros y resultados de su revisión. El catálogo y la matriz de cobertura de esa instalación indican qué calcula cada motor y los datos que faltan. Usa el modelo que corresponde al modo de fallo. ERC y DRC aportan evidencia de reglas y conexiones.
- Fija una base reproducible y una variante por pregunta. Mantén el criterio de aprobación al variar carga, alimentación, tolerancia, temperatura o dimensiones. Para transitorios registra la forma de onda y el pico o tiempo fuera de límite. Para fatiga o ciclos térmicos se necesita un modelo dependiente del tiempo y datos de material. Si falta, identifica la medición necesaria y limita el resultado al fenómeno modelado.
- Distingue el **barrido de esquinas** (extremos), el **escenario de estrés** (condiciones impuestas) y **Monte Carlo** (frecuencia bajo una distribución). Anota fuente y unidades de cada distribución, rangos y posibles dependencias entre lote, piezas, tensión, temperatura o carga. Un rango de hoja de datos por sí solo justifica límites. Si usas una distribución exploratoria, rótulala como supuesto y repite con otro supuesto plausible cuando cambie la decisión.

## Ejecutar Monte Carlo

El [script del divisor](scripts/divisor.ts) acepta la ficha vigente de DRC y llama a su función de cálculo DC con valores concretos por muestra. Comprueba VOUT, potencia y caída máxima por resistor. Funciona con Node 24+ desde la raíz del repositorio.

```sh
ensayo=$(mktemp -d)
skill=.agents/skills/simular-pcb/scripts
node "$skill/divisor.ts" --ejemplo > "$ensayo/base.json"
node "$skill/divisor.ts" "$ensayo/base.json" 10000 prueba-01 > "$ensayo/mc-base.json"
# Ejemplo exploratorio de carga más exigente, expresada en ohmios.
node -e 'const f=JSON.parse(require("fs").readFileSync(process.argv[1])); f.carga_ohm=[10000,20000]; console.log(JSON.stringify(f))' "$ensayo/base.json" > "$ensayo/estres.json"
node "$skill/divisor.ts" "$ensayo/estres.json" 10000 prueba-01 > "$ensayo/mc-estres.json"
```

Con la CLI de la plataforma y KiCad disponibles, ejecuta `./pcbqa/pcb crear "$ensayo/base.json" "$ensayo/revision"`. Revisa `resultado.json` y `evidencia/spice.json` de la revisión para comprobar topología y esquinas DC. Para contrastar el perfil de estrés, ejecuta también `./pcbqa/pcb crear "$ensayo/estres.json" "$ensayo/revision-estres"`. El código 1 puede indicar un límite incumplido pese a que ngspice y el cálculo concuerden. Lee ambos resultados. El script Monte Carlo también funciona sobre una ficha sin CAD. En ese caso atribuye los resultados a la ficha. Su hipótesis es uniforme e independiente para VIN, carga **en ohmios** y tolerancia de cada resistor. El intervalo Wilson del 95 % cuantifica la incertidumbre de muestreo bajo esas hipótesis. Los percentiles describen la variación de VOUT. Los contadores por criterio pueden solaparse. Las cotas deterministas permiten detectar un extremo adverso aunque el muestreo no llegue a él. [Método de Wilson, NIST](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm)

Para otras topologías, usa su netlist y modelos SPICE, o el motor eléctrico, mecánico o dimensional que tenga entradas variables. Valida un punto nominal y un caso con fallo conocido antes del muestreo. Muestrea un vector conjunto por **unidad** y ejecútalo en ese motor. En perfiles temporales, conserva los parámetros de la misma placa durante todos sus ciclos. Registra por muestra ID, parámetros, métricas con unidades, criterio incumplido y estado del motor. Para comparar A/B comparte las realizaciones de las variables equivalentes y estima la diferencia por pares. Para lotes correlacionados, muestrea primero el lote y después las unidades.

Para reutilizar corridas Monte Carlo anteriores de cualquier motor, lleva una métrica por unidad simulada al [resumidor CSV](scripts/resumir.py). Su cabecera es `revision,escenario,metrica,unidad,muestra,estado,valor`. Una muestra completa lleva `completa` y una medida finita. Una muestra omitida o inválida lleva `not_executed` o `tool_error` y valor vacío. En series temporales extrae primero la métrica del protocolo (por ejemplo, pico de corriente por placa). Para criterios múltiples se puede exportar un indicador conjunto 0/1 después de evaluar todos los límites en cada muestra. Registra en el perfil el motor, su versión, las distribuciones y la semilla de la corrida original. Al reutilizar registros de DRC conserva los enlaces a las corridas y sus estados originales.

```sh
python3 "$skill/resumir.py" corridas.csv --min 1.52 --max 1.73
```

Informa por escenario cuántas corridas se intentaron, completaron, pasaron, fallaron y quedaron sin resultado. Conserva `tool_error` y `not_executed` por separado. Si hay resultados indeterminados, muestra cómo cambiaría la tasa si todos pasaran o fallaran. Indica el margen respecto del límite y el modo de fallo dominante. Amplía la muestra cuando el intervalo atraviese el umbral de decisión y comprueba estabilidad con otra semilla. Un resumen global de varios escenarios requiere pesos de uso justificados y perfiles que formen una partición de ese uso.

## Predecir una prueba de estrés futura

Con un protocolo binario fijo, usa una distribución Beta previa para la probabilidad de aprobar. Identifica la procedencia de sus parámetros y la población a la que aplica. Con cero placas físicas, informa la predicción previa o el resultado condicionado al simulador. Para actualizar con evidencia, cuenta placas independientes y comparables. Una traza, varios ciclos en una placa y múltiples criterios del mismo ensayo producen **un** desenlace por placa según el protocolo. Conserva aparte las corridas simuladas. Solo incorpora predicciones del modelo al prior si se ha justificado su calibración, su peso y la discrepancia con el banco.

El [analizador de banco](scripts/banco.py) usa Python 3 con SciPy. En esta Mac usa el entorno local del ejemplo inferior. En otra instalación puedes usar cualquier Python con SciPy o crear ese entorno con `python3 -m venv "$HOME/.cache/drc-simular-pcb"` e instalar SciPy con su intérprete (`-m pip install scipy`). Lee un CSV con cabecera `origen,revision,protocolo,placa,resultado`. Usa `banco` para observaciones físicas o `sintetico` para un ejemplo. Aporta IDs de placa únicos, el mismo protocolo y una revisión por archivo, con resultado `pasa` o `falla`. Conserva la referencia al registro de banco y explica cualquier unidad sin resultado antes de seleccionar la cohorte.

```sh
"$HOME/.cache/drc-simular-pcb/bin/python" "$skill/banco.py" mediciones.csv --alfa 1 --beta 1 --meta 0.95
```

La previa Beta(1,1) ilustra el comando. Con s aprobaciones y f fallos, la posterior es Beta(α+s, β+f). Reporta la probabilidad predictiva para **la siguiente placa comparable**, el intervalo creíble del 95 % de la tasa y, cuando exista una meta, la probabilidad posterior de superar esa meta. Repite con otra previa razonable para mostrar sensibilidad cuando haya pocos datos. Si cambian temperatura, duración, revisión o población, presenta la tasa por condición. Para extrapolar a un estrés nuevo se necesita una relación calibrada entre estrés y respuesta. Para tiempos hasta fallo con pruebas interrumpidas usa un modelo de supervivencia con censura. [Inferencia bayesiana binomial, Penn State](https://online.stat.psu.edu/onlinecourses/sites/stat504/files/lesson03/bayes.pdf)

Guarda los informes junto a la evidencia del ensayo indicando revisión o hash de ficha, perfil, semilla, número de muestras, motor y versión, límites y datos pendientes. Distingue la variación predicha entre unidades, el error de muestreo y la incertidumbre sobre el modelo físico. Entrega el resultado con el escenario que más reduce el margen y la medición de banco que mejor comprueba esa predicción.
