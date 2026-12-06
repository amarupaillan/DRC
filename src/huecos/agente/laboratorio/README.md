# Laboratorio local: crear, medir y mejorar un divisor

Pantalla: `/pcbqa/crear`. API de desarrollo: `/api/agente/laboratorio`.
Diagnóstico de la creación genérica y requisitos del flujo desde una idea:
[PRD de diseño desde una idea](./PRD-diseno-desde-idea.md).
El servidor debe usar Node 24+ o tener `PCBQA_NODE` apuntando a ese ejecutable.
Requiere KiCad 10 con sus bibliotecas y libngspice. No agrega dependencias.

La idea textual se trabaja ahora en una sesión de diseño separada. El laboratorio
solo acepta el modo explícito `ejemplo_divisor`, con su descripción fija. Un GPS
o termostato nunca se redirige a ese generador. Una construcción desde producto
requiere un plan vigente, una familia soportada y aprobación ligada a sus hashes.

La idea textual conserva el pedido; la ficha explícita elige una familia soportada.
Esta versión usa el generador de divisor de `plataforma/`, con contorno fijo
60 × 8 mm y pads VIN/VOUT/GND. La selección general de bloques desde lenguaje
natural se inicia desde la conversación. La composición de nuevas familias está
**sin conectar**. Las placas generadas por esta familia de referencia son
ejemplos (`isSampleData: true`); sus mediciones vienen de motores reales.

## Agente de diseño

`/api/agente/diseno` mantiene sesiones y snapshots en `stateDir/disenos/`.
El servidor recupera extractos de conocimiento y la skill de diseño; el hueco 5
prepara el único paquete que recibe el modelo. Las fuentes conservan sus hashes.

Se usa VibeProxy local mediante Responses, fijado a `gpt-6.1-sol` y esfuerzo
`high`, sin sustitución de modelo. Lee el puerto y la clave del cliente desde
`~/.cli-proxy-api/merged-config.yaml`; la clave no se entrega al navegador ni a
los motores. Se pueden configurar `PCBQA_DISENO_URL` y `PCBQA_DISENO_TOKEN` en
el entorno del servidor. El endpoint debe ser HTTP sobre loopback.

Una fuente o un servicio ausentes quedan explícitos. Cada turno guarda contexto,
salida validada, ID de respuesta, modelo, esfuerzo y uso informado por el proxy;
no guarda la cadena de razonamiento. No se ejecutan comandos recuperados de las
skills. Las recomendaciones necesitan aceptación explícita y los planes no
construibles permanecen bloqueados, con pruebas no ejecutadas.

Los nuevos CAD guardan manifiesto, referencias, valores, huellas y redes de pads
contrastados con la ficha de la familia fija. La fase técnica comprueba netlist y
paridad con KiCad. Los registros anteriores no se migran ni se reinterpretan
como productos diseñados; la interfaz advierte sobre su procedencia.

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
