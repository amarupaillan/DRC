# Comprobar la carga del conjunto de reglas, no solo su salida DRC

Aplica a KiCad CLI 10.0.8 y a la plantilla `knowledge/interfaces/plantillas/interfaces.kicad_dru`, observación del 6 de diciembre de 2026. Antes de interpretar un DRC con reglas personalizadas, usa el control canario del adaptador. El código de salida y la existencia de un reporte no demuestran por sí solos que las reglas se hayan cargado.

El conjunto original de 14 reglas no aplicaba el canario. Cada regla aislada sí lo aplicaba. Quitar únicamente los comentarios inline hizo que cargara el conjunto. La corrección mueve esos 14 comentarios a líneas anteriores a sus reglas: los bloques de condiciones y restricciones se conservaron exactamente; no se quitaron reglas ni se relajó ningún valor.

Evidencia reproducible: `src/server/runs/verificar-reglas.test.ts` comprueba la carga de la plantilla con el motor real, además de los controles con una regla válida y una restricción mal escrita. Evidencia local de la intervención: `.pcbqa-state/incrementos-alcance-20261206/{canario-reglas.json,canario-comentarios.json,plantilla-corregida.json}` y `reglas-canario/{antes,despues}/`, con entradas, versión, argumentos, reportes originales y hashes.

La conclusión se limita a este archivo y esta versión. No implica que cualquier comentario inline falle en cualquier versión, que todas las condiciones del archivo se activen en una placa dada ni que las cifras genéricas sean un perfil válido del fabricante. El caso de cámaras conserva separados el mapa CSI, el cobre, ERC, DRC, paridad y la prueba física.
