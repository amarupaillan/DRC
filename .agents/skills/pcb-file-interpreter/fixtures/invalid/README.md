# Entradas inválidas o incompletas

Derivadas de fixtures propias para comprobar que el intérprete falla con un código estable o
reporta lo ausente. Se generan con `fixtures/tools/build_variants.py`.

| Archivo | Qué tiene | Resultado esperado |
|---|---|---|
| truncated.kicad_pcb | primera mitad de demo-led A, cortada en fin de línea | `invalid`, `sexpr_unbalanced` |
| extra-paren.kicad_pcb | un paréntesis de cierre de más | `invalid`, `sexpr_unbalanced` |
| empty.kicad_pcb | vacío | `invalid`, `empty` |
| bad-json.kicad_pro | coma sobrante | `invalid`, `json_invalid`; rulesHash = error de entrada |
| gerber-as-board.kicad_pcb | Gerber con extensión de placa | detectado como `gerber`, `extensionMatches=false` |
| gerber-no-units.gbr | Gerber real sin `%MO` | `parsed`, `units.value = null` y `missing.units` |
| gerber-no-fs.gbr | Gerber real sin `%FS` | `invalid`, `gerber_incomplete` |
| drill-no-units.drl | Excellon real sin METRIC/INCH | `parsed`, unidades ausentes |
| bom-minimal.csv | sin huella, Qty ni MPN; referencia duplicada | columnas ausentes y R3 duplicada |
| unknown.txt | texto libre | `unsupported` |
| binary.bin | bytes binarios | `invalid`, `binary_unknown` |
