# Verificación real de la comunicación con KiCad CLI

Fecha: 2026-12-06. Plataforma: macOS arm64. Motor observado: **10.0.8**.
Ejecutable: `/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli`.

## Comando reproducible

Desde la raíz del repositorio:

```sh
python3 -m pcbqa.cli verify
```

La corrida archivada se ejecutó con:

```sh
python3 -u -m pcbqa.cli verify --out .pcbqa-cli/verification-2026-12-06
```

Salida del banco de pruebas (código 0):

```text
PASS transport failure tests
PASS real KiCad probes
```

Resultado agregado: [`verification.json`](verification.json).
Pruebas de fallos: [`transport-tests.txt`](transport-tests.txt), 16 pruebas,
sin errores, fallos ni omisiones. Esas pruebas usan procesos falsos para inyectar
fallos; no se presentan como ejecuciones del motor real.

## Mediciones reales

Resumen: [`real/selftest.json`](real/selftest.json).

- Tres ciclos A → B sobre la sonda existente.
- Tres mediciones del control sin cobre.
- Una medición de la placa inválida.
- Un registro ERC sin esquema, sin lanzar KiCad.

Cada DRC usó este vector, desde una carpeta nueva con una copia de la entrada:

```sh
kicad-cli pcb drc --format json --units mm --severity-error --severity-warning --severity-exclusions --exit-code-violations --output drc.json board.kicad_pcb
```

La versión se comprobó antes de cada DRC con `kicad-cli version`. Las salidas de
ese comando se conservan en el subdirectorio `preflight` de cada ejecución.

| Entrada | Salida observada | Resultado |
| --- | --- | --- |
| Sonda A, en las tres repeticiones | 5 | `findings`: un `clearance`, dos `track_dangling` |
| Sonda B, en las tres repeticiones | 5 | `findings`: dos `track_dangling` |
| Control sin cobre, en las tres repeticiones | 0 | `no_findings`, JSON válido sin entradas |
| Placa inválida | 3 | `tool_error` / `input_invalid`, sin reporte |
| ERC sin esquema | Sin proceso | `not_executed`, motivo registrado |

El control sin cobre es un control de transporte. No es una revisión corregida
de A y no es la fixture F2. B sigue con advertencias; no se declara aprobada.
No se ejecutó el comparador productivo ni se clasificaron hallazgos como
`resolved`. No se modificaron fuentes ni reglas para obtener estos resultados.

Los archivos fuente mantuvieron sus hashes. KiCad pudo escribir sus archivos
auxiliares dentro de las copias y preferencias en los perfiles descartables.
El entorno del proceso se construyó explícitamente, sin heredar credenciales.

## Integridad y alcance de este archivo

Los `drc.json`, stdout y stderr se copiaron **byte a byte**, sin corregirlos.
[`manifest.json`](manifest.json) registra el hash de cada archivo archivado,
la plataforma y los hashes del código Python probado. La base git es anterior
a estos cambios locales; los hashes identifican la implementación probada.

Se omitieron perfiles generados y `.kicad_prl` para no versionar preferencias
incidentales. `verify` vuelve a crearlos. Las rutas de los JSON siguen siendo
relativas a la carpeta de cada ejecución.

El DRC no valida funcionamiento eléctrico, simulación, ERC ni certificación.
No se verificó Windows ni Linux ni se conectó este banco al panel/API.
El contrato productivo `pcbqa.v1` permanece sin cambios.
