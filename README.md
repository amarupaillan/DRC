<img src="assets/icon.svg" width="64" height="64" alt="">

# hardby · PCB QA

Espacio de ingeniería con IA basado en [T3 Code](https://github.com/pingdotgg/t3code). Esta primera versión recibe un proyecto KiCad, corre comprobaciones reales con `kicad-cli`, explica los hallazgos con la evidencia del reporte, propone correcciones revisables y vuelve a medir una nueva revisión.

El motor determina los resultados y la IA los explica. Un DRC no valida el funcionamiento eléctrico, no simula y no certifica nada.

Repositorio privado. No se publica ni se despliega.

## Arranque

Requisitos: Node `26.13.1` y pnpm `12.14.0` (los que fija el upstream).

```sh
# Node: con fnm (o nvm) se lee .node-version
fnm install && fnm use
# pnpm: con corepack se lee "packageManager" de package.json
corepack enable && corepack prepare pnpm@12.14.0 --activate

pnpm install
pnpm dev
```

`pnpm dev` levanta el servidor en `http://127.0.0.1:13773` y la web en `http://127.0.0.1:5733`. La primera vez hay que abrir la **URL de emparejamiento** que imprime la consola (`…/pair#token=…`); el origen a secas no autentica un navegador nuevo. El panel queda en `http://127.0.0.1:5733/pcbqa` y en el enlace «PCB QA» de la barra lateral.

- El estado de desarrollo vive en `~/.t3/dev`, separado de la app T3 Code instalada.
- Si dos personas comparten máquina o los puertos están ocupados: `T3CODE_PORT_OFFSET=10 pnpm dev`.
- KiCad no viene con el repo. `kicad-cli` debe estar instalado para correr comprobaciones reales (en macOS queda en `/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli`).

## Dónde está cada cosa

| Qué                                   | Dónde                                                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Contrato RUN / HALLAZGO / comparación | [`packages/contracts/src/pcbqa.ts`](packages/contracts/src/pcbqa.ts), explicado en [`docs/pcbqa/CONTRACT.md`](docs/pcbqa/CONTRACT.md) |
| JSON de ejemplo                       | [`pcbqa/examples/`](pcbqa/examples/) y `GET /api/pcbqa/examples`                                                                      |
| Ejecutor de KiCad y API               | `apps/server/src/pcbqa/`                                                                                                              |
| Panel                                 | `apps/web/src/components/pcbqa/`                                                                                                      |
| Fixtures A/B y evidencia              | `pcbqa/fixtures/`, `pcbqa/evidence/`                                                                                                  |
| Propiedad de archivos y ramas         | [`docs/pcbqa/OWNERSHIP.md`](docs/pcbqa/OWNERSHIP.md)                                                                                  |
| Plan del sprint                       | [`docs/pcbqa/linear-plan.md`](docs/pcbqa/linear-plan.md)                                                                              |

## Pruebas

```sh
pnpm --filter @t3tools/contracts test          # contrato y ejemplos
pnpm exec vp test run apps/server/src/pcbqa    # servidor PCB QA
pnpm exec vp run --filter t3 --filter @t3tools/web typecheck
```

## Origen y licencia

El código base es una copia de T3 Code en el commit `167440c`. Ver [`UPSTREAM.md`](UPSTREAM.md) para el commit exacto, lo que se dejó fuera y los avisos de licencia. El README original está en [`README.t3code.md`](README.t3code.md).
