# Comunicación y ciclo de pruebas con KiCad CLI

Este banco de pruebas funciona en este repositorio, sin servidor, interfaz ni
dependencias de Python externas. Pertenece al **hueco 3 · Motores** del issue #3.
El estado vacío se escribe como `not_executed` con su motivo antes de conectar.

Requiere Python 3.10+ y **KiCad 10.0.8**. Las sondas reales y las 16 pruebas de
transporte pasaron en macOS arm64 y Windows. Linux queda por verificar.
El banco usa la instalación existente de KiCad.

## Un comando para comprobar todo

Desde la raíz del repositorio:

```sh
python3 -m pcbqa.cli verify
```

Ejecuta las pruebas de fallos del transporte y las mediciones reales. Repite tres
veces A → B y el control sin cobre. Imprime dónde guardó `verification.json`, los
reportes originales y el detalle de cada ejecución. Los resultados nuevos van a
`.pcbqa-cli/`, ignorado por git. Cada carpeta es nueva; nunca se sobrescribe una
corrida anterior. La evidencia de la primera verificación está en
[`../evidence/kicad-cli-2026-12-06/`](../evidence/kicad-cli-2026-12-06/).

Las pruebas reales usan la [sonda existente](../examples/kicad-10.0.8-sonda/README.md):

| Caso | Resultado que se exige |
| --- | --- |
| Sonda A | `findings`, salida 5: un `clearance` y dos `track_dangling` |
| Sonda B | `findings`, salida 5: dos `track_dangling`; ya no hay `clearance` |
| Control sin cobre | `no_findings`, salida 0, reporte válido y vacío |
| Placa inválida | `tool_error` / `input_invalid`, salida 3, sin reporte |
| ERC sin esquema | `not_executed`, motivo explícito, sin lanzar el motor |

El control sin cobre solo comprueba la comunicación del código 0. **No es una
corrección de A ni la fixture F2 de la demo.** La revisión B de la sonda sigue
teniendo advertencias. No se cambian severidades ni exclusiones para ocultarlas.

Las pruebas de fallos usan procesos falsos, identificados como tales, para
reproducir motor ausente, versión distinta, timeout, exceso de salida, JSON
inválido o incompleto, reporte ausente y contradicción entre reporte y código.
Comprueban también el entorno sin credenciales heredadas, los nombres fijos,
la conservación de los archivos y la detención del ciclo. No cuentan como
mediciones de KiCad. Una prueba omitida hace fallar `verify`.

## Comprobar la conexión y medir una placa

```sh
python3 -m pcbqa.cli health
python3 -m pcbqa.cli run --board pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb
```

Se descubre el ejecutable en `PATH` o en
`/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli`. También se puede indicar
su ruta. Las opciones globales van **antes** del subcomando:

```sh
python3 -m pcbqa.cli --kicad-cli /ruta/a/kicad-cli --timeout 30 run \
  --board /ruta/revision.kicad_pcb \
  --project /ruta/revision.kicad_pro \
  --rules /ruta/revision.kicad_dru
```

`--project` y `--rules` son opcionales y se copian explícitamente; no se buscan
archivos vecinos de forma implícita. Límites: placa 25 MiB, proyecto 2 MiB,
reglas 1 MiB. La versión se comprueba en cada ejecución; una distinta detiene
el proceso antes del DRC. Para evaluar otra versión de forma deliberada:
`--expected-version X.Y.Z`. Cambiarla exige volver a pasar `verify`.

## Ciclo con revisiones ya preparadas

```sh
python3 -m pcbqa.cli loop \
  --board pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb \
  --board pcbqa/examples/kicad-10.0.8-sonda/B/placa.kicad_pcb
```

1. Registra los hashes de las fuentes.
2. Copia la revisión a una carpeta nueva y mide con KiCad.
3. Valida el reporte, registra evidencia y muestra qué quedó sin comprobar.
4. Si quedan hallazgos, mide la siguiente revisión suministrada.
5. Se detiene ante `tool_error`, `no_findings` o al agotar las revisiones.
6. Comprueba que los originales conservaron sus hashes y guarda `loop.json`.

El máximo es **tres mediciones por ciclo**; se rechaza una lista más larga.
No se repite indefinidamente una placa idéntica. La herramienta mide revisiones
ya preparadas: proponer o aplicar modificaciones pertenece a Edición y al Agente,
con su aprobación humana. No escribe cambios sobre el diseño del usuario.

## Protocolo de comunicación

El comando sigue exactamente [`CONTRACT.md`](../../docs/pcbqa/CONTRACT.md):

```sh
kicad-cli pcb drc --format json --units mm --severity-error --severity-warning --severity-exclusions --exit-code-violations --output drc.json board.kicad_pcb
```

El proceso recibe una lista de argumentos, sin shell y con stdin cerrado. Los
archivos se renombran a `board.kicad_pcb`, `board.kicad_pro`, `board.kicad_dru`.
Se registra el hash antes de lanzar KiCad. El proceso tiene 30 segundos por
comando y un límite combinado de stdout/stderr de 1 MiB, ambos configurables.
El reporte tiene un límite de 32 MiB. En POSIX se mata el grupo del proceso si
se supera el tiempo o la salida. La detención de descendientes en Windows sigue
pendiente de verificar.

Cada ejecución contiene:

```text
execution.json           estado, versión, argumentos, límites, hashes y cobertura
board.kicad_pcb          copia de la entrada; opcionalmente proyecto y reglas
drc.json                 reporte original byte a byte, si el motor lo produjo
drc.stdout.txt           salida estándar, sin reinterpretar
drc.stderr.txt           salida de error, sin reinterpretar
preflight/health.json    resultado de comprobar la versión y el ejecutable
preflight/version.*.txt  salida del comando de versión
profile/                 configuración descartable de KiCad
```

`execution.json` usa el formato de **evidencia de pruebas**
`pcbqa.cli-evidence.v1`. Sus `observations` conservan el fragmento crudo y su
puntero JSON. No se inventan propuestas, coordenadas ni fingerprints.
No es un `PcbQaRun` productivo: este repo no contiene los tipos TypeScript,
el normalizador ni `comparePcbQaRuns`. El ciclo no declara `resolved`, mejora
ni comparabilidad y no implementa otra receta de `rulesHash`.
Conectarlo a la aplicación requiere usar esos componentes existentes y sus
pruebas, sin sustituir el contrato `pcbqa.v1`.

Reglas de clasificación:

- Salida 0 **y** reporte válido sin entradas: `no_findings`.
- Salida 5 **y** reporte válido con entradas: `findings`.
- Salida 3: `tool_error` / `input_invalid`.
- Otros códigos, fallo de arranque o timeout: `tool_error` con motivo.
- Salida 0/5 sin reporte: `report_missing`.
- JSON inválido, campos/secciones faltantes, versión o unidades distintas,
  severidades incompletas o contradicción con la salida: `report_invalid`.

Se comprueban las tres secciones de KiCad (`violations`, `unconnected_items`,
`schematic_parity`). `{}` nunca cuenta como reporte vacío válido. Advertencias
y exclusiones siguen siendo hallazgos. `ignored_checks`, `included_severities`
y `notChecked` permanecen visibles en la evidencia.

El código de salida de **esta herramienta** es 0 si completó la medición o pasó
la verificación, 1 ante error de herramienta/verificación y 2 ante argumentos o
rutas de salida inválidos. Por eso un `run` con `findings` devuelve 0: indica que
la comunicación funcionó, no que la placa esté aprobada.

## Perfil reproducible y alcance

El hijo recibe un entorno fijo y un perfil descartable. No hereda `.env`, tokens
ni configuración global del usuario. Las tablas globales de bibliotecas están
vacías: validar librerías externas está fuera del alcance de esta sonda y se
declara en `notChecked`. No se copian tablas de bibliotecas ni hojas jerárquicas.
Este ejecutor **no es un aislamiento de red o del sistema de archivos** (P2-8).

En las pruebas iniciales de macOS se observaron bloqueos al asignar `TMPDIR` a
la carpeta temporal de la corrida. Con el perfil actual, sin esa variable,
las tres repeticiones completas terminaron. No se modifica el perfil de KiCad
de la persona. El motor puede crear `.kicad_prl` y preferencias solo en la copia
y en el perfil descartable.

Un DRC sin hallazgos no valida el funcionamiento eléctrico, no ejecuta ERC ni
simulación y no certifica la placa.

Fuentes del comportamiento: [CLI oficial de KiCad 10](https://docs.kicad.org/10.0/en/cli/cli.html),
[variables de configuración de KiCad](https://docs.kicad.org/10.0/en/kicad/kicad.html),
[reglas universales](../../docs/pcbqa/handoff/01-reglas-universales.md) y
[proceso de pruebas](../../docs/pcbqa/handoff/04-procesos-de-testeo.md).
