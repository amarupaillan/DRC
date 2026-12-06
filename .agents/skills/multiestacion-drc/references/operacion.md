# Contrato de las estaciones

Los comandos se ejecutan desde la raíz de DRC. El estado compartido de perfiles y tareas vive en `plataforma/.estado/multiestacion/` o en `$DRC_STATE_DIR/multiestacion/`. El responsable inicial es un rol local de agente. `tareas tomar` registra un agente concreto. La asignación persiste entre sesiones. El procesamiento continúa cuando un agente invoca la cola.

## Entradas y evidencia

| Entrada | Lectura o ejecución | Pregunta que queda abierta |
|---|---|---|
| Proyecto, esquema o placa KiCad 10 | Ejecuta el adaptador existente, conserva ERC, DRC, paridad si hay ambos archivos, netlist y hashes. En un directorio agrupa los pares del mismo nombre. | El perfil de fabricación, los controles omitidos y las dependencias externas deben corresponder a la revisión. |
| Netlist XML KiCad, inventario JSON con componentes/pines o PCB s-expression | Reconstruye la incidencia pin–red y propone sustituciones ideales en serie o paralelo. El informe identifica uniones RC y patrones solapados. | Confirmar símbolo, montaje, nodos accesibles, entorno y rating de las piezas. |
| Netlist SPICE de texto | Ejecuta libngspice en un proceso con tiempo y tamaño limitados. Conserva la topología reconocida incluso si falla el motor. Admite R/L/C, fuentes V/I constantes, AC o PULSE, fuentes E/G, diodos, BJT y MOS nivel 1 con modelos locales explícitos. Admite .op, .dc sobre una fuente, .ac y .tran. Acepta .meas tran FIND v(nodo) AT=tiempo. Guarda el deck y los RAW. | Los modelos complejos, subcircuitos o librerías externas requieren un adaptador o el resultado exportado de su simulador. Solo se interpretan elementos y parámetros reconocidos. |
| RAW ngspice ASCII | OP, series reales y complejas de un plot por archivo. Conserva parte real, imaginaria y magnitud de las señales complejas. | El RAW binario o concatenado requiere exportación. |
| CSV, TSV y texto con firma tabular | Primera columna como eje. Unidades explícitas en los encabezados, por ejemplo `t[ms],VOUT[mV]`. Admite perfiles con separador personalizado. Una columna defectuosa se asigna por separado cuando el eje y las demás columnas son íntegros. | Convención de signo, calibración, límites del instrumento y origen de los datos. |
| Touchstone .s1p y .s2p v1.x | Frecuencia, módulo y fase de S con cabecera explícita RI, MA o DB. Orden de dos puertos S11, S21, S12 y S22. | Confirmar referencia, plano de medida y puertos. No usar la fase en un cero de transmisión. |
| VCD digital | Variables, alias, tiempos, cambios y duración indefinida X/Z de señales escalares y vectores. | Una traza cubre los estímulos que la produjeron. Setup/hold, cierre temporal y CDC necesitan otros datos. |
| JSON | `drc.senales.v1`, controles de electrónica de knowledge, salidas de esquinas ngspice, informes DRC/ERC KiCad e informes de corrida pcbqa.v1. | Conserva procedencia como resultado importado. Para reinterpretar una cifra, comprueba la revisión y las condiciones de origen. |
| JSON de materiales, mecánica y metrología de knowledge | Calcula expansión libre a partir de la ficha o interpreta un resultado MAT-01. Lee magnitudes del voladizo y clasifica juegos dimensionales respecto de la banda acordada. | Las propiedades por eje, condiciones de apoyo y calibración determinan la aplicabilidad a la pieza real. |
| Otros archivos, directivas o unidades | Conserva el motivo y asigna un trabajo de cobertura. | Solicita a ese trabajo un lector probado o una exportación alternativa con procedencia. |

El motor usa KiCad para CAD y libngspice para los circuitos compatibles. `KICAD_CLI` y `NGSPICE_LIBRARY` permiten fijar las instalaciones. Las definiciones del archivo de entrada se tratan como datos. El plan utiliza operadores declarativos. [Interfaz oficial de libngspice](https://ngspice.sourceforge.io/shared.html) · [Especificación Touchstone, IBIS](https://ibis.org/touchstone_ver2.0/touchstone_ver2_0.pdf)

## Combinar y decidir

Los selectores son pares `[ruta_relativa, nombre_de_señal]`. Para una entrada individual usa su nombre. El informe expone las claves realmente detectadas. El prefijo reservado `@` permite usar resultados anteriores del plan. Las magnitudes se normalizan antes de comparar, por ejemplo mV a V y ms a s.

```json
{
  "version": 1,
  "condiciones": "Revisión A, carga activa, sondas sincronizadas con masa común y corriente positiva hacia la carga",
  "puertos_protegidos": ["/VOUT", "/FB"],
  "combinar": [
    {"nombre":"P_carga","a":["tension.csv","VOUT"],"b":["corriente.tsv","I"],"operacion":"potencia","alineacion":"exacta"}
  ],
  "requisitos": [
    {"id":"potencia-carga","senal":["@","P_carga"],"metrica":"max","unidad":"mW","max":40,"origen":"Límite de la ficha del caso"}
  ]
}
```

La alineación exacta exige las mismas abscisas en unidades normalizadas. La lineal admite mallas diferentes con iguales extremos, dentro del dominio común. `diferencia` exige magnitudes compatibles. `potencia` multiplica V por A en cada abscisa. El máximo del producto es un máximo muestreado. `media_muestral` pondera cada muestra por igual. Para un límite absoluto de error aplica `absmax` a la diferencia. Los límites son inclusivos.

El intercambio JSON mínimo tiene la forma `{"formato":"drc.senales.v1","senales":{"VOUT":{"eje":"ms","unidad":"mV","x":[0,1],"y":[1500,1520]}}}`. Ejes de muestra, tiempo y frecuencia mantienen su significado. Temperatura absoluta en K y temperatura en °C requieren una conversión de referencia explícita antes de cruzarlas.

Una alternativa preserva la distinción entre ejecución local y resultado importado. En el plan añade `alternativas` con una entrada como `{"destino":["modelo.cir","tran:v(out)"],"fuente":["captura.raw","v(out)"],"sha256_fuente":"<64 hex>","condicion":"Misma revisión, modelo, carga y temperatura; exportado del simulador original"}`. El informe conserva la falta del motor original aun cuando el respaldo permite evaluar el requisito.

## De la netlist a la simplificación

El plan puede incluir el objeto siguiente. Los límites ilustrativos son entradas del producto. Sustitúyelos por valores justificados. Los valores de los resistores de la base salen del archivo analizado.

```json
{
  "version":1,
  "reconstruir_divisor":{
    "archivo":"netlist.xml","puertos":{"entrada":"/VIN","salida":"/VOUT","retorno":"/GND"},"limite":8,
    "condiciones":{"valores_permitidos_ohm":[1000,2000,4000],"vin_V":[3.2,3.4],"carga_ohm":[100000,1000000],"tolerancia_rel":0.01,"salida_V":[1.52,1.73],"potencia_max_W":0.05,"tension_max_resistor_V":5}
  }
}
```

El operador exige una cadena única de 1–6 resistores superiores y uno inferior, con la salida en la unión correcta, y admite puntos de prueba en los puertos. Rechaza derivaciones, piezas sin representar, DNP y nodos internos protegidos. El resultado incluye el camino reconstruido y la ficha utilizada. El optimizador crea un proyecto de la familia de referencia y vuelve a medir las variantes. Para una PCB seleccionada explícitamente usa el inventario de pads de esa PCB. Si el esquema asociado y la placa discrepan en componentes o pines, el informe conserva ambos inventarios y asigna la conciliación antes de generar variantes. La geometría del modelo generado se revisa antes de sustituir una placa existente.

## Aprender un formato tabular

Un perfil declarativo asocia una extensión y una cabecera exacta a columnas con unidad. La primera columna sigue siendo el eje. Un ejemplo para un instrumento que exporta `TICK|ADC` es:

```json
{
  "extension":".banco","separador":"|","cabecera":["TICK","ADC"],
  "columnas":[{"nombre":"t","unidad":"ms"},{"nombre":"VOUT","unidad":"mV"}],
  "control":{"senal":"VOUT","metrica":"ultimo","unidad":"V","esperado":1.5,"tolerancia":0.001}
}
```

Ejecuta `./pcbqa/pcb aprender-perfil perfil.json nominal.banco adverso.banco`. Los controles deben tener la misma cabecera y la misma extensión. El nominal debe satisfacer la magnitud conocida. El adverso debe leerse correctamente y desviarse del valor permitido. El registro persiste los hashes. Después vuelve a ejecutar `multiestacion` sobre la entrada original y una salida nueva. La tarea se cierra automáticamente cuando esa lectura termina sobre los mismos bytes. Un formato que requiere código queda asignado al rol de formatos hasta disponer de implementación y pruebas.

Los códigos son 0 para una interpretación completa en el alcance declarado, 1 para hallazgos o requisitos incumplidos, 2 para error de invocación y 3 para cobertura pendiente. Con hallazgos y pendientes simultáneos, el código es 1 y `cobertura_incompleta` permanece activa.

## Evidencia visual e ingeniería inversa parcial

Con fotos, PDF de esquema o capas sueltas, empieza por el lector visual que tenga el agente. Registra página o cara, orientación, escala, referencia legible y hasta dónde se puede seguir cada pista. Busca serigrafía, conectores y pares de componentes repetidos. Para validar una red entre caras o bajo encapsulados usa netlist de origen, archivos de capas y taladros, o continuidad medida. Si hay dos interpretaciones compatibles con la imagen, conserva ambas y pide en la tarea la observación que permitiría distinguirlas. Un mismo vecindario repetido puede corresponder a canales independientes. Comprueba cuántos puertos, cargas y funciones debe conservar cualquier simplificación.
