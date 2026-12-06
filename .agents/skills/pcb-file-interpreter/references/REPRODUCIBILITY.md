# Reproducibilidad

Qué se ejecutó, con qué, cómo repetirlo y qué no sale igual dos veces.

## Entorno en que se midió

| Elemento | Valor |
|---|---|
| Fecha | 2026-12-06 |
| Sistema | macOS 27.2, arm64 |
| Python | 3.9.6 (el del sistema). Solo biblioteca estándar; no se instala nada. |
| Motor | `kicad-cli` 10.0.8 (`/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli`) |
| Base del repo | `d224c6f`, base del worktree aislado |

No se probó en Linux ni en Windows, ni con otra versión de KiCad, ni con otra versión de Python. El código apunta a Python 3.9 o superior, pero eso no está medido.

El motor se busca en este orden: opción `--cli`, variable `KICAD_CLI`, `kicad-cli` en `PATH` y la ruta de la app de macOS.

## Repetirlo

Desde la raíz del repo. `S` es la carpeta del skillset.

```sh
S=.agents/skills/pcb-file-interpreter

# 1. Pruebas. Con motor: 200 pruebas, unos 23 s.
python3 -I -B -m unittest discover -s $S/tests

# 1b. Sin motor: 182 se ejecutan y 18 se omiten, unos 4 s. Una prueba omitida no cuenta como aprobada.
PCBFI_NO_ENGINE=1 python3 -I -B -m unittest discover -s $S/tests

# 2. Evidencia DRC/ERC: vuelve a ejecutar los 23 casos y las 10 comparaciones contra evidence/INDEX.json.
python3 -I -B $S/fixtures/tools/run_evidence.py --check        # unos 7 s; "differences": []

# 3. Integridad de fixtures y reportes: 102 archivos.
python3 -I -B $S/fixtures/tools/manifest.py --check

# 4. El generador de la fixture propia es determinista.
python3 -I -B $S/fixtures/tools/generate_demo_led.py --out /tmp/pcbfi-gen
diff -r /tmp/pcbfi-gen/demo-led $S/fixtures/kicad/demo-led && diff -r /tmp/pcbfi-gen/demo-led-cases $S/fixtures/kicad/demo-led-cases

# 5. La matriz documentada coincide con el código.
python3 -I -B $S/scripts/pcbfi.py matrix --markdown | diff - <(sed -n '/BEGIN GENERATED/,/END GENERATED/p' $S/references/SUPPORT-MATRIX.md | sed '1,2d;$d' | sed '$d')
```

El paso 2 compara, por caso: resultado, error de herramienta, código de salida, versión del motor, `rulesHash`, sha256 de cada entrada, totales por sección, severidad y código, estado de paridad, controles ignorados, severidades incluidas y la huella de cada hallazgo. No compara fechas ni duraciones.

## Regenerar desde cero

Solo hace falta si cambian las fixtures o el motor. En este orden:

```sh
python3 -I -B $S/fixtures/tools/generate_demo_led.py     # fixture propia A/B y casos (determinista)
python3 -I -B $S/fixtures/tools/build_variants.py        # reglas con el mismo nombre, KiCad 5, inválidos
python3 -I -B $S/fixtures/tools/export_fab.py            # Gerber, Excellon, posiciones, BOM, netlist (cambia fechas)
python3 -I -B $S/fixtures/tools/run_evidence.py          # 23 corridas DRC/ERC y 10 comparaciones
python3 -I -B $S/fixtures/tools/run_extras.py            # simulación, edición aprobada y estrés
python3 -I -B $S/fixtures/tools/manifest.py              # reescribe fixtures/MANIFEST.sha256
python3 -I -B $S/scripts/pcbfi.py matrix --write-doc     # bloque generado de SUPPORT-MATRIX.md
```

`build_variants.py` no toca `fixtures/kicad/demo-led-v10/` salvo con `--regenerate-upgrade` (ver la tabla siguiente).

## Qué es determinista y qué no

| Salida | ¿Se repite byte a byte? | Detalle |
|---|---|---|
| `pcbfi.py interpret` | Sí, salvo `parseMs` | No incluye fecha ni rutas absolutas. Una prueba lo comprueba sobre todas las fixtures. `--timestamp` agrega la fecha a pedido. |
| `rulesHash`, huellas de hallazgos, `planHash` | Sí | sha256 sobre JSON canónico o texto. |
| Fixture `demo-led` y sus casos | Sí | UUID derivados con uuid5 de un espacio de nombres fijo. |
| `pcbfi.py simulate` | Sí | El Monte Carlo exige semilla. Solo cambia `environmentInfo` entre máquinas. |
| Reporte DRC/ERC del motor | No | Trae `date`. Todo lo demás se repitió igual en esta máquina; lo comprueba el paso 2. |
| Gerber, Excellon, posiciones, job | No | Traen fecha de creación. `edit` compara exportaciones ignorando esas líneas. |
| `kicad-cli pcb upgrade` | No | Agrega los campos Datasheet y Description a cada huella con UUID aleatorios. La geometría es idéntica: el diff semántico de dos actualizaciones da `identical: true`. Por eso `demo-led-v10` está congelada. |
| Duraciones, memoria | No | Dependen de la máquina y de la carga. |
| Idioma de los mensajes del motor | Depende de la configuración de KiCad | Salieron en español con `LANG=en_US.UTF-8`. Nada depende del texto. |

## Tiempos medidos

Una máquina, una corrida. Sirven como orden de magnitud.

| Operación | Tiempo |
|---|---|
| Batería completa con motor (200 pruebas) | 22,6 s |
| Batería sin motor (182 pruebas) | 4,5 s |
| 23 corridas DRC/ERC más 10 comparaciones | 7 s |
| Una corrida de DRC sobre la fixture | 0,3 a 0,6 s |
| Interpretar la fixture `demo-led` (4 archivos) | menos de 5 ms |
| Interpretar una placa de 8,3 MB (10 000 huellas) | 1,3 s, 641 MB de memoria pico |
| Estrés completo (volumen hasta 50 000, motor hasta 3000) | 12 s |
| Edición aprobada con DRC de ambos lados y dos exportaciones | 3 s |

Detalle en [Simulación y estrés](SIMULATION-STRESS.md) y en [`evidence/stress/stress.json`](../evidence/stress/stress.json).

## Qué evidencia hay y qué respalda

| Carpeta | Contenido | Respalda |
|---|---|---|
| `evidence/<caso>/report.json` | Reporte original del motor, byte a byte. | Cada afirmación sobre DRC y ERC. |
| `evidence/<caso>/record.json` | Versión, argv, código de salida, duración, entradas con sha256, hash del reporte, resultado, `rulesHash` e interpretación. | RU-13. |
| `evidence/INDEX.json` | Resumen de los 23 casos y las 10 comparaciones. | El paso 2. |
| `evidence/comparisons/` | Comparaciones A → B completas. | Estados `resolved`, `new`, `excluded`, `not_comparable`. |
| `evidence/edit-demo-led-A/` | Operaciones, plan propuesto, plan aprobado y reporte de la edición. | [Edición aprobada](EDITING.md). |
| `evidence/sim/` | Resultado de cada modelo. | [Simulación](SIMULATION-STRESS.md). |
| `evidence/stress/stress.json` | Volumen, combinaciones, entradas hostiles y escalado del motor. | Tiempos, límites y truncado del reporte. |
| `fixtures/fab/demo-led-A/EXPORT.json` | Versión del motor, argv, códigos de salida y sha256 de cada archivo exportado y de su entrada. | Que los artefactos de fabricación salieron de la fixture actual. |
| `fixtures/MANIFEST.sha256` | sha256 de 102 archivos. | Que nadie cambió una fixture o un reporte sin regenerar. |

No editar los reportes a mano. Si se regenera uno, queda registrado en su `record.json` con la versión del motor.

## Lo que no está comprobado

- Que la huella de reglas (`rulesHash`) coincida con la implementación TypeScript del contrato: ese código no está en este repo. La receta es la de `docs/pcbqa/CONTRACT.md`.
- El comportamiento con KiCad distinto de 10.0.8, incluidos los topes de truncado y el formato de exclusión por marcador.
- Placas reales de clientes. Las fixtures son propias, benignas y de baja tensión (RU-29).
- La selección automática del nombre de la skill por cada proveedor de T3. Los comandos de la [guía de T3](T3.md) se verifican desde el worktree.
