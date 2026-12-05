# Origen del código base

|                      |                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------ |
| Upstream             | https://github.com/pingdotgg/t3code                                                        |
| Commit fijado        | `167440c952527ac3202e58b761d9f4761b4c84a1`                                                 |
| Fecha del commit     | 2026-12-05 (rama `main`)                                                                   |
| Licencia             | MIT, © 2026 T3 Tools Inc. Ver [`LICENSE`](LICENSE)                                         |
| Forma de importación | Copia del árbol en un solo commit, sin el historial del upstream. No es un fork de GitHub. |

## Qué se conserva

- [`LICENSE`](LICENSE), [`TRADEMARK.md`](TRADEMARK.md), [`third-party-licenses/`](third-party-licenses/) y `third-party-licenses.config.json`, tal como venían.
- El README original, renombrado a [`README.t3code.md`](README.t3code.md).

«T3 Code» y sus marcas pertenecen a sus dueños; ver `TRADEMARK.md` antes de usar el nombre o los íconos en una demo pública.

## Qué se dejó fuera

- `.repos/`: fuentes de referencia de otras bibliotecas (241 MB). No participan en la instalación ni en la compilación.
- `.github/`: workflows de CI, release y despliegue del upstream. Este repo no publica ni despliega.

## Cómo ejecutar la versión usada

Node `26.13.1` y pnpm `12.14.0`. Desde la raíz:

```sh
pnpm install
pnpm dev
```

Detalles en [`README.md`](README.md) y en [`docs/operations/00_development.md`](docs/operations/00_development.md).

## Cambios sobre el upstream

Todo lo propio vive en rutas con `pcbqa` en el nombre. Los únicos archivos del upstream que se modifican son los puntos de enganche, y solo los edita el coordinador:

- `packages/contracts/package.json`: exports `./pcbqa` y `./pcbqa-examples`.
- `apps/server/src/server.ts`: import y montaje de `PcbQaHttp.layer`.
- `apps/web/src/components/sidebar/SidebarChrome.tsx`: enlace «PCB QA».
- `apps/web/src/routeTree.gen.ts`: se regenera al agregar la ruta `/pcbqa`.
- `README.md`: reemplazado por el de este proyecto.
- `vite.config.ts`: el formateador ignora los reportes y fixtures de `pcbqa/`, que se guardan tal como los produce el motor. Además se quitó el paso de `knip` del hook de pre-commit. Sin los workflows del upstream, `knip` marca como no usados varios scripts que solo llamaba el CI.

Para ver la diferencia completa contra el upstream: `git diff 6f0a808 -- . ':!pcbqa' ':!docs/pcbqa'`.
