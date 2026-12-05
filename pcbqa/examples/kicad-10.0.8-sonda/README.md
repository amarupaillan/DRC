# Sonda real de `kicad-cli` 10.0.8

Salida real del motor, obtenida el 2026-12-05 en macOS (arm64) con KiCad 10.0.8. Sirve para escribir el normalizador y el panel contra el formato verdadero.

**No es la fixture de la demo.** Es una placa mínima de dos pistas hecha por el coordinador para validar el contrato. La fixture A/B de la demo es PCBQA-F2 y va en `pcbqa/fixtures/`.

## Comando

Desde la carpeta de cada revisión, sin `.kicad_pro` ni `.kicad_dru` (reglas por defecto del motor):

```sh
/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli pcb drc --format json --exit-code-violations -o drc.json placa.kicad_pcb
```

## Resultados

| Carpeta     | Entrada                              | Código de salida | Reporte      | Contenido                                                  |
| ----------- | ------------------------------------ | ---------------- | ------------ | ---------------------------------------------------------- |
| `A/`        | Pistas SIG_A y SIG_B a 0,10 mm       | 5                | `drc.json`   | 1 `clearance` (error) y 2 `track_dangling` (warning)       |
| `B/`        | SIG_B desplazada a 1 mm de SIG_A     | 5                | `drc.json`   | 2 `track_dangling` (warning); el `clearance` ya no aparece |
| `invalido/` | Archivo de texto que no es una placa | 3                | No se genera | `stderr.txt`: «Failed to load board…»                      |

sha256:

```
5835ed6da76eb54a8415ccf95923cfb1937c6c6f11d3fb19ca0e82b873cf6338  A/drc.json
0f7c4879dc290ba11052c9742dc70645b00c87439df146b6c25942e226422007  A/placa.kicad_pcb
a29ddc8884647c18a22385ca4dd44ec2c5a303f9a2d917af6e1866060fd0dc64  B/drc.json
4fe2f4ce8edb97843fffd7566b44792fb7e334fdb6df69256a617e0ffd86967e  B/placa.kicad_pcb
```

## Lo que enseña esta sonda

- **El código 5 también sale con advertencias.** B corrige la separación y aun así devuelve 5 por las dos `track_dangling`. Para que la revisión B de la demo dé 0, la fixture no puede tener ninguna otra infracción.
- **Las descripciones vienen en el idioma del sistema** («Infracción de margen», «Pista [SIG_A]…»). `type`, `severity`, `uuid` y `pos` no cambian con el idioma; la huella no debe depender del texto.
- **El `uuid` del objeto se conserva entre revisiones.** La `track_dangling` de SIG_B aparece en A y en B con el mismo `uuid` y otra posición (`y` 60,35 → 61,0): es el caso `moved` del contrato.
- **El reporte declara lo que no revisó:** `ignored_checks` y `included_severities`. Van a `coverage` en el RUN.
- **El motor escribe junto a la placa.** Cada corrida dejó un `placa.kicad_prl` en la carpeta. Por eso las entradas se copian a una carpeta por corrida y no se ejecuta sobre los archivos fuente.
- **`date` no trae zona horaria.** La fecha del RUN la pone el servidor.
- **Archivo inválido:** código 3, sin reporte y con el motivo en stderr. Es `tool_error`, nunca aprobado.
