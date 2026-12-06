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
| `clasificacion` | Fichas por ID de huella en la respuesta HTTP. Cada ficha trae función primaria, secundarias, bloque, estado, evidencia y la marca `requiereRevision`. |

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
3. Abrir **Grafo**, entrar a un bloque y elegir un componente. Expandir una red para ver los miembros conectados y sus pads. Las líneas punteadas indican pertenencia inferida al bloque. En placas sin bloques catalogados se muestran las hojas que KiCad declara.
4. Cerrar el grafo y comprobar la selección en 2D y en el inspector. En **Componentes**, buscar por referencia, red, función, confianza o «por revisar». Abrir **Evidencia de clasificación** para ver las reglas y fuentes, y cambiar a 3D para identificar la misma huella cuando esté en la escena.
5. Para corregir un rol, abrir **Revisar función**, elegir la función e indicar el motivo. La corrección se guarda en el navegador para la referencia o proyecto. Si cambia la evidencia de la pieza, el inspector devuelve la corrección a revisión. La API conserva la clasificación automática.

## Fuentes y verificación

La clasificación usa una corrección vigente primero. Para las versiones exactas de CM4 IO y CM5 IO, consulta los roles documentados en el esquema y adjunta el BOM y el bloque extraído cuando existe una coincidencia. En cualquier placa, usa indicios de la biblioteca de huellas y la topología de pads. Una huella sin evidencia suficiente conserva una ficha desconocida y revisable.

Con la app y KiCad 10.0.8 en marcha, ejecutar `node pcbqa/scripts/demo-smoke.mjs http://localhost:3000`. El guion comprueba las 151 fichas de CM4 IO, ejemplos con evidencia para los seis roles del issue #21, los hashes de las corridas A y B y el resultado de una entrada inválida. Los cambios CAD por componente se desarrollan en #19.
