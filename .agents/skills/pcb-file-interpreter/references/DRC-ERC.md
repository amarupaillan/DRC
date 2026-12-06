# DRC y ERC reales

Todo lo que este documento afirma sobre el motor salió de ejecutar `kicad-cli` 10.0.8 el 2026-12-06 sobre las fixtures de este skillset. Los reportes originales están en [`evidence/`](../evidence/) y se pueden volver a generar (ver [Reproducibilidad](REPRODUCIBILITY.md)). Las reglas de fondo son las de [`docs/pcbqa/CONTRACT.md`](../../../../docs/pcbqa/CONTRACT.md) y [`01-reglas-universales.md`](../../../../docs/pcbqa/handoff/01-reglas-universales.md).

## Cómo se ejecuta

```sh
S=.agents/skills/pcb-file-interpreter
pcbfi() { python3 -I -B "$S/scripts/pcbfi.py" "$@"; }
pcbfi engine drc --board p.kicad_pcb [--project p.kicad_pro] [--rules p.kicad_dru] \
       [--sch p.kicad_sch hoja.kicad_sch --parity] [--out carpeta/]
pcbfi engine erc --sch p.kicad_sch [hoja.kicad_sch …] [--project p.kicad_pro] [--out carpeta/]
```

| Qué hace el ejecutor | Regla |
|---|---|
| Copia las entradas a una carpeta temporal y calcula sus sha256 antes de ejecutar. El motor escribe un `.kicad_prl` junto a la placa; por eso nunca corre sobre los archivos fuente. | RU-4 |
| Renombra la placa, el proyecto, las reglas y el esquema raíz a `board.*`. Las hojas hijas conservan su nombre porque el esquema raíz las cita por nombre; solo se aceptan nombres simples. En ERC se conserva el nombre del proyecto porque las referencias de los símbolos dependen de él. | RU-5 |
| Lanza el proceso sin shell, con `stdin` cerrado, límite de tiempo (120 s por defecto) y conserva hasta 4 MiB de cada flujo en memoria. Los archivos temporales de salida pueden crecer hasta que termine el proceso. | RU-7, RU-8 |
| Entorno fijo de cinco variables (`PATH`, `HOME`, `LANG`, `LC_ALL`, `TMPDIR`) con `HOME` propio de la corrida. No hereda el entorno de quien lo llama. | RU-9 |
| Registra la versión exacta (`kicad-cli version`), argv, código de salida, timeout, duración, entradas y el hash del reporte. | RU-11, RU-13 |
| Solo ejecuta estos subcomandos: `version`, `pcb drc`, `sch erc`, `pcb upgrade`, `pcb export gerbers|drill|pos|ipcd356`, `sch export bom|netlist`. `jobset` queda fuera porque un jobset puede lanzar comandos. `--save-board`, `--refill-zones` y `--define-var` están prohibidos. | — |

Vector fijo del DRC (el del contrato):

```sh
kicad-cli pcb drc --format json --units mm --severity-error --severity-warning --severity-exclusions \
          --exit-code-violations [--schematic-parity] --output drc.json board.kicad_pcb
```

`--out carpeta/` guarda `drc.json` (o `erc.json`) byte a byte y `drc-record.json` con el registro y la interpretación.

## Resultado de una corrida

| Código de salida | Reporte | `result` |
|---|---|---|
| 0 | JSON válido sin entradas | `no_findings` |
| 5 | JSON válido con al menos una entrada | `findings` |
| 0 o 5 | no existe | `tool_error` / `report_missing` |
| 0 o 5 | no es JSON, o contradice al código | `tool_error` / `report_invalid` |
| 3 | — | `tool_error` / `input_invalid` |
| otro | — | `tool_error` / `unexpected_exit_code` |
| ninguno (tiempo agotado) | — | `tool_error` / `timeout` |
| el motor no está instalado, o se pidió paridad sin esquema | — | `not_executed` con su motivo |

Ningún resultado significa «aprobada». `no_findings` significa solo que el motor terminó con código 0 y el reporte no trae entradas.

## Qué se separa en un reporte

| Campo de la interpretación | Contenido |
|---|---|
| `sections` | Por cada sección del DRC (`violations`, `unconnected_items`, `schematic_parity`): si está presente y cuántas entradas trae. En ERC, `sheets` con la ruta de cada hoja. |
| `findings[]` | `section`, `sheet`, `pointer` (`/violations/0`, `/sheets/1/violations/0`), `ruleCode` (el `type` del motor, sin traducir), `severity`, `excluded`, `exclusionComment`, `message` (texto del motor) e `items` con `uuid`, `pos` y descripción. |
| `summary` | Totales por sección, por código, por severidad, por severidad activa (sin excluidos) y número de excluidos. |
| `coverage` | `ignoredChecks` e `includedSeverities` copiados del reporte. Si el reporte no incluye la severidad `exclusion`, `exclusionsHidden` avisa que un hallazgo excluido puede no aparecer. |
| `parity` | `status` (ver abajo), número de entradas y nota. |
| `unconnected` | Entradas de `unconnected_items`. Son conexiones pendientes calculadas por el motor, no reglas de separación. |
| `truncation` | Códigos o secciones cuyo conteo alcanzó un tope observado del motor. |
| `units` | `coordinate_units` del reporte. |
| campos ausentes | Si falta una sección o un campo (`kicad_version`, `ignored_checks`, …) aparece en `missing`. Una sección ausente tiene `count: null`, no cero. |

**Paridad esquema–PCB.** El reporte trae `schematic_parity: []` tanto si se comprobó y no hay discrepancias como si no se pidió. Por eso `parity.status` tiene cuatro valores:

| `status` | Cuándo |
|---|---|
| `checked` | La corrida pidió `--parity` y la sección existe. Es el único estado que respalda «sin discrepancias de paridad reportadas». |
| `not_requested` | La corrida no pidió paridad. La lista vacía no dice nada. |
| `unknown_if_requested` | Se interpretó un reporte suelto: el archivo no dice si se pidió. |
| `requested_but_section_missing` | Se pidió y el reporte no trae la sección. |

Caso real: con D1 = «LED_verde» en la placa y «LED_rojo» en el esquema, la corrida con `--parity` reporta un `footprint_symbol_mismatch`; la misma placa sin `--parity` da `no_findings` (prueba `test_parity_really_runs_on_the_renamed_copy`).

**Huella.** Cada hallazgo lleva la huella del contrato: `sha256(ruleCode + "\n" + identidades de los items ordenadas)`, donde la identidad es el `uuid` o, si falta, la descripción sin números. No depende del idioma ni de la posición.

## Casos ejecutados

| Caso (`evidence/<caso>/`) | Entrada | Código | Resultado | Hallazgos por sección y código | Excl. | Paridad |
|---|---|---|---|---|---|---|
| `demo-led-A-drc` | demo-led A: pista LED_A de 0,15 mm; proyecto, esquema jerárquico y paridad pedida | 5 | `findings` | violations: 1 `track_width` | 0 | pedida |
| `demo-led-B-drc` | demo-led B: pista a 0,25 mm; mismas reglas | 0 | `no_findings` | — | 0 | pedida |
| `demo-led-A-erc` | ERC del esquema jerárquico (hojas `/` y `/LED/`) | 0 | `no_findings` | — | 0 | n/a |
| `demo-led-B-erc` | igual que A (el esquema no cambia) | 0 | `no_findings` | — | 0 | n/a |
| `demo-led-unconnected-drc` | B sin la pista LED_A | 5 | `findings` | unconnected_items: 1 `unconnected_items` | 0 | pedida |
| `demo-led-parity-value-drc` | B con D1 = «LED_verde» en la placa y «LED_rojo» en el esquema | 5 | `findings` | schematic_parity: 1 `footprint_symbol_mismatch` | 0 | pedida |
| `demo-led-marker-exclusion-drc` | A con la infracción excluida por marcador en `drc_exclusions` | 5 | `findings` | violations: 1 `track_width` | 1 | pedida |
| `demo-led-B-drc-no-parity` | B sin pedir paridad | 0 | `no_findings` | — | 0 | no pedida |
| `demo-led-v10-A-drc` | A reescrita al formato KiCad 10 (`20260206`) | 5 | `findings` | violations: 1 `track_width` | 0 | no pedida |
| `legacy-v5-drc` | placa con sintaxis KiCad 5, sin proyecto | 5 | `findings` | violations: 1 `lib_footprint_issues`, 1 `track_dangling` | 0 | no pedida |
| `knowledge-rule-A-drc` | knowledge: pads a 0,50 mm con regla personalizada de 0,8 mm | 5 | `findings` | violations: 1 `clearance` | 0 | no pedida |
| `knowledge-rule-B-drc` | knowledge: pads a 1,00 mm, misma regla | 0 | `no_findings` | — | 0 | no pedida |
| `knowledge-class-A-drc` | knowledge: mínimo 0,8 mm por clase de red | 5 | `findings` | violations: 1 `clearance` | 0 | no pedida |
| `knowledge-exclusion-A-drc` | knowledge: misma regla con `(severity exclusion)` | 5 | `findings` | violations: 1 `clearance` | 1 | no pedida |
| `knowledge-norules-A-drc` | knowledge: geometría A sin ninguna regla adjunta | 0 | `no_findings` | — | 0 | no pedida |
| `knowledge-erc-A` | knowledge: salida contra salida | 5 | `findings` | violations: 1 `pin_to_pin` | 0 | n/a |
| `knowledge-erc-B` | knowledge: salida contra entrada | 0 | `no_findings` | — | 0 | n/a |
| `knowledge-erc-sin-cable` | knowledge: sin el cable entre U1.1 y U2.1 | 5 | `findings` | violations: 2 `pin_not_connected`, 1 `pin_not_driven` | 0 | n/a |
| `same-name-last-0.3-drc` | dos reglas «Separacion»: 0,8 mm y luego 0,3 mm | 0 | `no_findings` | — | 0 | no pedida |
| `same-name-last-0.8-drc` | las mismas dos reglas en orden inverso | 5 | `findings` | violations: 1 `clearance` | 0 | no pedida |
| `same-name-base-overlap-drc` | «Separacion» (0,8 mm) y luego «Separación (copia)» (0,3 mm, condición más amplia) | 0 | `no_findings` | — | 0 | no pedida |
| `same-name-no-unit-drc` | una regla con `(min 0.8)` sin unidad | 0 | `no_findings` | — | 0 | no pedida |
| `invalid-truncated-drc` | placa truncada | 3 | `tool_error` / `input_invalid` | — | — | n/a |

Las descripciones de los reportes salen en español aunque el ejecutor fije `LANG=en_US.UTF-8`: el idioma lo decide la configuración de KiCad. Por eso nada depende del texto.

## Comparación A → B

```sh
pcbfi compare corrida-A/drc-record.json corrida-B/drc-record.json
pcbfi compare A/drc.json B/drc.json --rules-hash-a <hash> --rules-hash-b <hash>   # reportes sueltos
```

Dos corridas no son comparables, y todos los hallazgos quedan `not_comparable`, cuando: `rulesHash` difiere o una trae reglas y la otra no (`rules_changed`); ninguna trae reglas y la versión del motor cambió (`rules_unknown`); el tipo de comprobación difiere (`check_type_differs`); o alguna terminó en `tool_error` o `not_executed` (`run_not_completed`).

| Estado | Condición | ¿Cuenta como corregido? |
|---|---|---|
| `resolved` | La huella no aparece en B y no aplica otro caso. | Sí, y siempre se muestra junto a los `new`. |
| `still_present` | Misma huella en la misma posición. | No |
| `moved` | Misma huella en otra posición, o un hallazgo nuevo con el mismo código sobre alguno de los mismos objetos. | No |
| `excluded` | En B está excluido, o B declara ignorado ese control. | No |
| `new` | Solo aparece en B. | — |

Comparaciones guardadas en [`evidence/comparisons/`](../evidence/comparisons/):

| A → B | Qué cambia | Comparable | Estados |
|---|---|---|---|
| `demo-led-A-drc` → `demo-led-B-drc` | corrección geométrica | sí | 1 `resolved` |
| `demo-led-B-drc` → `demo-led-unconnected-drc` | regresión en `unconnected_items` | sí | 1 `new` |
| `demo-led-B-drc` → `demo-led-parity-value-drc` | regresión en `schematic_parity` | sí | 1 `new` |
| `demo-led-A-drc` → `demo-led-marker-exclusion-drc` | exclusión por marcador: no cambia `rulesHash` | sí | 1 `excluded` |
| `knowledge-rule-A-drc` → `knowledge-rule-B-drc` | corrección con regla personalizada | sí | 1 `resolved` |
| `knowledge-rule-A-drc` → `knowledge-exclusion-A-drc` | exclusión por regla: cambia `rulesHash` | no: `rules_changed` | 1 `not_comparable` |
| `same-name-last-0.8-drc` → `same-name-last-0.3-drc` | reordenar reglas del mismo nombre: cambia `rulesHash` | no: `rules_changed` | 1 `not_comparable` |
| `knowledge-erc-A` → `knowledge-erc-B` | ERC: conflicto de pines corregido | sí | 1 `resolved` |
| `knowledge-erc-sin-cable` → `knowledge-erc-B` | ERC: cable agregado | sí | 3 `resolved` |
| `demo-led-A-drc` → `invalid-truncated-drc` | B no terminó | no: `run_not_completed` | 1 `not_comparable` |

La sonda del repo ([`pcbqa/examples/kicad-10.0.8-sonda/`](../../../../pcbqa/examples/kicad-10.0.8-sonda/)) permite observar una pista que sigue presente y otra que cambia de posición. El hallazgo de separación desaparece en B, pero el reporte omite exclusiones y queda `not_comparable`. Si cambia el alcance de paridad, toda la comparación queda pendiente.

## Lo que el motor hace y conviene saber

Cada punto tiene su prueba o su evidencia.

1. **El motor trunca el reporte y no lo avisa.** En placas sintéticas con n pistas sueltas (n hallazgos `track_dangling` y 2·n conexiones pendientes por construcción), el reporte trae como máximo 199 hallazgos por código en `violations` y 499 en `unconnected_items`, para n = 300, 1000 y 3000. No hay aviso en el reporte ni en stderr, y `--all-track-errors` o `--severity-all` no cambian el tope. `truncation.suspected` marca los conteos que llegan a esos valores. No se midió el tope de `schematic_parity`, del ERC ni de otras versiones. Evidencia: [`evidence/stress/stress.json`](../evidence/stress/stress.json).
2. **Exclusión por marcador y exclusión por regla no son lo mismo.** Un marcador en `drc_exclusions` del `.kicad_pro` no cambia `rulesHash`: el hallazgo sigue en el reporte con `excluded: true` (y su comentario) y la comparación lo da `excluded`. Una regla con `(severity exclusion)` cambia `rulesHash`: la comparación queda `rules_changed`. En ningún caso es `resolved`.
3. **Formato del marcador excluido.** `tipo|x|y|uuid principal|uuid auxiliar`, con x e y en nanómetros, solo o como `[texto, comentario]`. Para `track_width` la posición es el punto medio de la pista, no la que el reporte da para el objeto.
4. **Reglas con el mismo nombre.** KiCad no rechaza dos reglas con el mismo nombre. Gobierna la última del archivo: con «Separacion» 0,8 mm y luego 0,3 mm no hay hallazgo sobre dos pads a 0,50 mm; en orden inverso hay un `clearance`. Coincide con el manual local del PCB Editor 10.0.7 («Rules are evaluated in reverse order… Once a matching rule is found… no further rules will be checked»). El intérprete agrupa por nombre base (sin mayúsculas, tildes ni sufijos de copia) y marca la sombra solo cuando condición y capa son idénticas.
5. **Un valor sin unidad no es milímetros.** Con `(constraint clearance (min 0.8))` el motor no reporta la separación de 0,50 mm que sí reporta con `0.8mm`. El intérprete deja esos valores sin convertir y los lista en `missing`.
6. **El código 5 también sale si solo quedan exclusiones o advertencias.**
7. **El formato de KiCad 10 no trae códigos de red.** `pcb upgrade` reescribe `(net 3 "X")` como `(net "X")` y quita la tabla de la raíz. El intérprete lee ambas formas y dice de dónde sacó las redes (`netsSource`).
8. **`pcb upgrade` no es reproducible byte a byte.** Agrega los campos Datasheet y Description a cada huella con UUID aleatorios. Dos actualizaciones difieren en bytes y son idénticas para el diff semántico.

## Lo que un DRC o un ERC no establecen

- Que el circuito funcione, que un valor sea correcto o que soporte la carga.
- Fabricabilidad con un proveedor concreto, salvo que sus reglas estén en el proyecto.
- Integridad de señal o de potencia, EMC, térmica, mecánica ni seguridad.
- Cumplimiento de una norma. Eso requiere laboratorio o revisión de la norma.
- Nada sobre los controles listados en `coverage.ignoredChecks`.
