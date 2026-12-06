# Inventario de una revisión KiCad

El [issue #18](https://github.com/amarupaillan/DRC/issues/18) fija el punto de entrada para clasificación, capas, 3D y grafo. Los consumidores usan el mismo identificador de huella y pad. El inventario conserva relaciones declaradas por KiCad. La interpretación funcional corresponde a [#21](https://github.com/amarupaillan/DRC/issues/21).

## Lectura

Enviar `GET /api/pcbqa/inventario?runId=<id>` después de cargar una placa mediante `POST /api/pcbqa/runs`. La respuesta 200 contiene `runId`, `boardHash` e `inventario`. El servidor lee la copia archivada y verifica su SHA-256 antes de reutilizar un inventario. La caché en memoria se separa por hash y versión del contrato.

| Campo en `inventario` | Contenido |
| --- | --- |
| `version` | Versión del formato JSON. La inicial es 1. |
| `capas` | ID y nombre de KiCad, tipo y alias cuando existe. Se respeta el orden de declaración. |
| `componentes` | ID estable, UUID de origen cuando existe, referencia, valor, librería de huella, capa, posición, giro y pads. |
| `componentes[].pads` | ID y UUID del pad, número, capas, posición y nombre de red. `red: null` indica que el archivo no aporta una red. |
| `redes` | Identificador, nombre y lista de IDs de pads de la red. |
| `pistas`, `vias`, `zonas` | Elementos geométricos de la placa con capas y red cuando está declarada. |

Las posiciones están en milímetros y los giros en grados de KiCad. El identificador usa el UUID de origen cuando está disponible. En archivos antiguos, la clave de respaldo suele mantenerse al mover la pieza y editar su valor. Si el archivo declara huellas o pads indistinguibles, se conserva cada registro y el ID de respaldo se desambigua mediante el orden del archivo. Renombrar o reordenar elementos indistinguibles de un archivo antiguo puede cambiar ese ID.

En pistas, vías y zonas sin UUID, el ID ordinal sirve para identificar el elemento dentro del inventario de esa revisión. Insertar otro elemento del mismo tipo puede cambiar ese ID.

| Código | Significado |
| --- | --- |
| 400 | El ID de corrida tiene un formato inválido. |
| 404 | Falta la corrida o su copia archivada. |
| 409 | La copia archivada presenta un hash distinto. |
| 422 | El lector no pudo interpretar el archivo como placa KiCad. |

El inventario también se puede usar sin servidor mediante `construirInventario(texto)` en `plataforma/src/kicad/inventario.ts`. Para las pruebas usar `node --test plataforma/test/inventario.test.ts` desde la raíz.
