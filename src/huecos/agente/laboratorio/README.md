# Laboratorio local: crear, medir y mejorar un divisor

Pantalla: `/pcbqa/crear`. API de desarrollo: `/api/agente/laboratorio`.
El servidor debe usar Node 24+ o tener `PCBQA_NODE` apuntando a ese ejecutable.
Requiere KiCad 10 con sus bibliotecas y libngspice. No agrega dependencias.

La idea textual conserva el pedido; la ficha explícita elige una familia soportada.
Esta versión usa el generador de divisor de `plataforma/`, con contorno fijo
60 × 8 mm y pads VIN/VOUT/GND. La selección general de bloques desde lenguaje
natural y el LLM de diseño están **sin conectar**. Las placas generadas son
ejemplos (`isSampleData: true`); sus mediciones vienen de motores reales.

## Fases

1. **Idea y PCB:** confirmar supuestos; generar esquema, proyecto y PCB ruteada.
   El visor lee esa placa y verifica su SHA-256 antes de exponerla.
2. **Técnica:** ERC, DRC, paridad y netlist con el adaptador existente. Se conserva
   el resultado literal, los reportes, controles ignorados y alcance no comprobado.
3. **Eléctrica:** tres puntos DC de ngspice contrastados con cotas analíticas.
   El adaptador genera una copia determinista y exige que tenga el mismo hash CAD.
4. **Carga y tolerancias:** mismo circuito, rango de carga confirmado, ngspice y
   dos réplicas de 10000 muestras del simulador DC. Las distribuciones son
   exploratorias. No representa fatiga, ciclos térmicos ni una prueba física.
5. **Propuesta:** el hueco 5 prepara requisitos, resultados normalizados y una
   opción permitida por el catálogo. Una receta local selecciona reducir diez
   veces las resistencias para ensayar menor impedancia. No recibe CAD ni reportes
   crudos y no declara que el cambio resuelva el problema antes de medirlo.
6. **Comparación:** después de aprobar y construir otra revisión, repetir las
   tres fases de medición. Comparar proyecto, reglas, bibliotecas y pines usando
   el adaptador existente. Contrastar requisitos idénticos bajo la misma carga.
7. **Retroalimentación:** guardar el resultado y alimentar memoria Markov solo
   con observaciones comparables y completas. Cambiar límites o reglas impide
   registrar una mejora. La memoria se consulta antes de la próxima propuesta.

Markov **no es un test de esfuerzo**. Este nuevo contexto usa el estado
«un requisito de carga pendiente» (1) o «resuelto» (0). Su memoria de ejemplos
está separada de las fusiones del CLI y de los tests. Las frecuencias pertenecen
a ensayos CAD/simulados; no miden fiabilidad física ni ajustan pesos de un LLM.

Reducir impedancia puede aumentar consumo y potencia. Ambos deben permanecer
dentro de los límites declarados; no se cambian reglas para acomodar la variante.
El catálogo de resistencias del ejemplo no constituye disponibilidad comercial.

## Persistencia y límites

Los archivos están bajo `stateDir/laboratorio/<uuid>/`, fuera de git. Cada revisión
conserva su padre, ficha, hash CAD, propuesta aprobada, fases y actividad observada.
Los resultados de fase son de solo escritura inicial; repetir exige otra revisión.
Cada proceso usa argumentos fijos, sin shell, entorno permitido, 90 segundos
y límite de salida de 2 MiB. Los motores mantienen además sus propios límites.
El endpoint solo acepta loopback y mismo origen, y está desactivado en producción.
Este aislamiento de carpetas y entorno no equivale a un sandbox del sistema operativo.

No se modifica el contrato `pcbqa.v1` ni se presenta la simulación eléctrica
como una corrida DRC. Este manifiesto de laboratorio es interno al carril Panel.
La integración compartida y su contrato definitivo corresponden a Base/Motores.

## Comprobar el ciclo

Los tests unitarios normales prueban los límites de entrada, aprobación, catálogo,
reglas y comparabilidad. Para el ciclo real con motores, desde la raíz y con Node
24+ y las dependencias anteriores:

```sh
PCBQA_LAB_INTEGRATION=1 npm test -- src/huecos/agente/laboratorio/integracion.test.ts
```

La integración conserva evidencia en `.pcbqa-state/integraciones-laboratorio/`.
Su aprobación es **sintética y etiquetada**, en estado separado. No aprueba una
propuesta de la persona ni utiliza la memoria de la demostración abierta.

En la pantalla, una propuesta permanece pendiente hasta que la persona usa
«Aprobar y construir otra revisión». La aprobación queda ligada al ID de propuesta
y al hash de origen. No se aplica ninguna edición automáticamente.
