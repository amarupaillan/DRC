# Inventario de una revisión KiCad

El [issue #18](https://github.com/amarupaillan/DRC/issues/18) fija el punto de entrada para clasificación, capas, 3D y grafo. Los consumidores usan el mismo identificador de huella y pad. El inventario conserva relaciones declaradas por KiCad. La interpretación funcional corresponde a [#21](https://github.com/amarupaillan/DRC/issues/21).

## Lectura

Enviar `GET /api/pcbqa/inventario?runId=<id>` después de cargar una placa mediante `POST /api/pcbqa/runs`. La respuesta 200 contiene `runId`, `boardHash` e `inventario`. El servidor lee la copia archivada y verifica su SHA-256 antes de reutilizar un inventario. La caché en memoria se separa por hash y versión del contrato.

Para una referencia del repositorio, usar `GET /api/pcbqa/inventario?ref=cm4io`. Esa respuesta contiene `ref` e `inventario`. Las referencias admitidas coinciden con las del visor 3D.

| Campo en `inventario` | Contenido |
| --- | --- |
| `version` | Versión del formato JSON. La inicial es 1. |
| `capas` | ID y nombre de KiCad, tipo y alias cuando existe. Se respeta el orden de declaración. |
| `componentes` | ID estable, UUID de origen cuando existe, referencia, valor, librería de huella, capa, posición, giro, hoja declarada por KiCad y pads. |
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

## Recorrido en el panel

1. En `/pcbqa`, elegir **Raspberry Pi CM4 IO** o una corrida con placa.
2. En **Capas y componentes**, aislar una capa de cobre o cambiar su opacidad y comprobarlo en 2D. La lista incluye capas técnicas declaradas, aunque el visor solo controla la geometría 2D que representa.
3. Abrir **Grafo**, entrar a una hoja y elegir un componente. Expandir una red para ver los miembros conectados y sus pads. Los vínculos del grafo proceden de la placa.
4. Cerrar el grafo y comprobar la selección en 2D y en el inspector. Cambiar a 3D para identificar la misma huella cuando la escena tenga geometría para esa pieza. En 3D el selector de cara orienta la cámara, y el visor mantiene controles propios para su textura.

Las capas e IDs se toman del inventario. La clasificación funcional y su confianza se incorporan en #21, y los cambios CAD por componente se desarrollan en #19.
