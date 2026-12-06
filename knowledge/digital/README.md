# Contador saturado de dos bits

La integradora compiló el contador y su testbench con **Icarus Verilog 13.0**. El RTL pasó los 13 flancos nominales. El control con habilitación atascada falló exactamente en el flanco 3, con 2 observado frente a 1 esperado. La ejecución independiente del modelo Python reprodujo los estados. [Registro RTL y huellas](evidencia/rtl-13.json) · [Resultado del modelo](evidencia/referencia.json) · [Catálogo](catalog.json).

## Contrato y estímulos

El bloque cuenta eventos hasta tres. Tiene un único reloj `clk`. En cada flanco ascendente, el reset síncrono activo alto `rst` pone `cuenta` a cero, incluso si `habilitar` está activo. Al habilitar el conteo se avanza al estado siguiente hasta alcanzar tres. Una pausa conserva el estado. Antes del primer reset el contrato deja la salida indeterminada. Se suponen entradas binarias estables alrededor del flanco. [RTL](fixture/contador.sv) · [AMD UG901, ejemplo de reset y habilitación síncronos](https://docs.amd.com/r/2024.2-English/ug901-vivado-synthesis/Flip-Flop-Registers-with-Rising-Edge-Clock-Coding-VHDL-Example).

| Flancos | Estímulo que discrimina | Cuenta esperada después de cada flanco |
| --- | --- | --- |
| 1–3 | Reset con habilitación, avance y pausa | 0, 1, 1 |
| 4–8 | Avance, pausa en dos, llegada a tres, intento de sobrepasar el máximo y pausa | 2, 2, 3, 3, 3 |
| 9–13 | Reset desde tres con habilitación, pausa en cero, avance, reset sin habilitación y avance | 0, 0, 1, 0, 1 |

Las columnas del [fixture](fixture/vectores.txt) son reset, orden de habilitación y cuenta esperada. Son enteros de unidad uno (1). Para el **control negativo** se conserva el mismo archivo y se fija a uno la habilitación que recibe el contador. La orden de pausa del tercer flanco permite localizar la avería. Un caso que mantuviera siempre la orden activa dejaría esta avería oculta.

El [testbench](fixture/tb_contador.sv) aplica entradas con el reloj bajo y observa la salida 1 ns antes y 1 ns después del flanco ascendente. La primera observación previa se omite hasta haber aplicado el reset inicial. La observación posterior deja que se actualicen las asignaciones no bloqueantes del RTL. La comparación de cuatro estados rechaza también X o Z en una salida esperada conocida. La tolerancia lógica es cero. Las observaciones discretas dejan sin cubrir posibles pulsos entre muestras.

**Reloj del ejemplo.** Para un reloj periódico ideal, la frecuencia es `f = 1/T`. El símbolo `T` representa el intervalo entre flancos ascendentes consecutivos en segundos (s) y `f` la frecuencia en hercios (Hz). Un período de 10 ns da 100 MHz. Si el reloj se detiene durante una pausa, el intervalo entre flancos varía y una única frecuencia deja de describir cada intervalo. En este diseño la pausa actúa sobre la habilitación y el reloj del testbench sigue oscilando. Los 100 MHz corresponden al estímulo simulado. [NIST, Frequency](https://csrc.nist.gov/glossary/term/frequency).

## Reproducción

Desde la raíz del repositorio se pueden ejecutar ambas comprobaciones por separado.

```sh
python3 -B knowledge/digital/fixture/referencia.py
sh knowledge/digital/fixture/simular.sh
```

El [modelo de referencia](fixture/referencia.py) recorre una tabla de sucesores y contrasta cada estado con la última columna del fixture. Termina con código cero solo si el nominal coincide completo y el fallo inyectado produce exactamente la primera discrepancia prevista. Opera sobre estados binarios por flanco. Quedan fuera de su alcance la sintaxis y elaboración del HDL, el planificador de eventos, los valores desconocidos y las observaciones entre flancos.

El [lanzador RTL](fixture/simular.sh) admite las variables `IVERILOG` y `VVP` para instalaciones fuera de PATH. Compila una sola vez en modo SystemVerilog 2012 y usa el mismo compilado para ambos casos. El nominal debe terminar con código cero y `NOMINAL_OK ciclos=13`. El negativo debe fallar con el diagnóstico `DISCREPANCIA ciclo=3 esperado=1 observado=2`. Un fallo de compilación, un fichero ilegible o cualquier otro diagnóstico impide aceptar el par. Los archivos temporales se crean dentro de este carril. [Opciones de iverilog](https://steveicarus.github.io/iverilog/usage/command_line_flags.html) · [Motor vvp](https://steveicarus.github.io/iverilog/usage/vvp_flags.html).

## Qué demostraría cada etapa para este contador

| Etapa | Comprobación y criterio | Evidencia disponible |
| --- | --- | --- |
| Simulación RTL | Elaborar contador y testbench, reproducir los 13 flancos y detectar el cable atascado en el flanco 3. | Ejecutado con Icarus 13.0. [Registro de los dos casos](evidencia/rtl-13.json). [AMD UG900](https://docs.amd.com/r/2024.2-English/ug900-vivado-logic-simulation/Behavioral-Simulation). |
| Síntesis | Elaborar únicamente el contador para una pieza concreta y revisar en la netlist el almacenamiento de dos bits, reset prioritario y lógica de saturación. Revisar advertencias y recursos inferidos. | Faltan pieza objetivo, netlist e informe de utilización. [AMD UG901](https://docs.amd.com/r/2024.2-English/ug901-vivado-synthesis/Flip-Flop-Registers-with-Rising-Edge-Clock-Coding-VHDL-Example). |
| Análisis estático de tiempos (STA) | Restringir reloj y E/S para la interfaz real. Revisar cobertura de restricciones, setup y hold en los caminos del contador con los retardos de enrutamiento. | Faltan grado de velocidad, condiciones de operación, presupuesto de E/S, diseño enrutado e informe temporal. [AMD UG906, Timing Summary](https://docs.amd.com/r/2024.2-English/ug906-vivado-design-analysis/Report-Timing-Summary). |
| Cruces de dominios de reloj (CDC) | El bloque usa un solo flanco y presupone reset y habilitación síncronos. Al integrarlo hay que identificar el origen de cada entrada y revisar estructuralmente los cruces presentes. Un pulsador directo invalidaría el supuesto aunque el testbench pasara. | Inspección del contrato y del RTL. Faltan el diseño superior, sus relojes y el informe CDC. [AMD UG906, Clock Domain Crossings](https://docs.amd.com/r/2025.2-English/ug906-vivado-design-analysis/Report-Clock-Domain-Crossings). |
| Hardware | En una futura validación, identificar placa y bitstream y capturar en el dominio de reloj reset, habilitación y cuenta al aplicar la secuencia. | Sin ejecución física, captura de banco ni evaluación de certificación. [AMD UG908, ILA](https://docs.amd.com/r/2024.2-English/ug908-vivado-programming-debugging/ILA?contentId=ZnoZb57e_dsYivS217GmFw). |

## Ediciones y acceso

Consulta pública en inglés del 5 de diciembre de 2026. Los enlaces de las filas anteriores apuntan a las secciones del editor. UG900, UG901, UG908 y la sección STA de UG906 corresponden a Vivado 2024.2. La sección CDC de UG906 corresponde a 2025.2. El manual web de Icarus es de actualización continua y mostraba las notas de la versión 13.0. La integradora usó la distribución temporal de Icarus 13.0 identificada en la evidencia. NIST atribuye la definición de frecuencia a NIST IR 8323 rev. 1. El RTL, los estímulos, el testbench y el modelo son originales de este carril.

El primer intento del subhilo se detuvo antes de compilar porque faltaba el simulador en PATH. Para la revisión, la integradora extrajo la distribución arm64 de Homebrew en un directorio temporal, verificó su SHA-256 y ejecutó el lanzador con las rutas del compilador y del motor. El paquete temporal se retiró al finalizar. Para repetir el RTL se necesita Icarus 13.0 accesible para el lanzador. [Inventario inicial](evidencia/herramientas.json) · [Primer intento](evidencia/intento-rtl.txt) · [Distribución](https://formulae.brew.sh/formula/icarus-verilog).
