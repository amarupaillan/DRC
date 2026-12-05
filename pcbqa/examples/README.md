# Ejemplos del contrato

Datos escritos a mano, no producidos por `kicad-cli`. Todos llevan `isSampleData: true` y versión de motor `SAMPLE`.

Se generan desde `packages/contracts/src/pcbqaExamples.ts`:

```sh
node scripts/pcbqa-write-examples.ts
```

| Archivo                     | Caso                                                    |
| --------------------------- | ------------------------------------------------------- |
| `run-a-findings.json`       | Revisión A con una infracción de separación             |
| `run-b-no-findings.json`    | Revisión B sin infracciones reportadas                  |
| `run-tool-error.json`       | Timeout del motor: error de herramienta, nunca aprobado |
| `run-erc-not-executed.json` | ERC sin esquema: no ejecutado                           |
| `comparison-a-b.json`       | Comparación A → B con el hallazgo resuelto              |

La carpeta [`kicad-10.0.8-sonda/`](kicad-10.0.8-sonda/) es distinta: contiene salida **real** de `kicad-cli` sobre una placa mínima, para escribir el normalizador contra el formato verdadero.
