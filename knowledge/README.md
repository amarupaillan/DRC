# DRC Hardware Knowledge

Base técnica de ingeniería civil y electrónica de baja tensión. Comienza por el [catálogo de pruebas](tests/catalog.json) para elegir una comprobación y por la [matriz de cobertura](COVERAGE.md) para saber qué evidencia existe. Las [fuentes](SOURCES.md), los [datos faltantes](GAPS.md) y el [historial por tanda](CHANGELOG.md) delimitan cada conclusión.

Usa [`$knowledge-drc`](skills/knowledge-drc/SKILL.md) para traducir un objetivo de hardware a pruebas, coordinar las skills y los agentes de DRC, reconstruir una placa o comparar generaciones de diez variantes con Monte Carlo. Por ejemplo, «quiero reducir el tamaño de esta Raspberry Pi conservando sus puertos y su rendimiento bajo carga».

## Checkpoint del 5 de diciembre de 2026

Ocho disciplinas, 32 pruebas con ID único. **18 ejecutadas**, **0 implementadas pendientes de ejecución** y **14 documentadas**. Las cuatro pruebas `IFZ-` (interfaces rápidas, 6 de diciembre) están documentadas; su base está en [interfaces/](interfaces/README.md). La matriz contiene los ocho subhilos T3 y los tiempos de ejecución. Las ocho pruebas KiCad y la simulación de flexión mecánica se reprodujeron en la revisión de integración.

| Para revisar primero | Comando desde la raíz del repo | Resultado de referencia |
| --- | --- | --- |
| [DRC y ERC](kicad/README.md) | `python3 -B knowledge/kicad/verificar.py` | Cinco IDs, 13 invocaciones. Cada corrección geométrica o eléctrica elimina los marcadores previstos. La exclusión conserva su marcador al mostrar exclusiones. |
| [Voladizo](mecanica/README.md) | `python3 -B knowledge/mecanica/runner.py` y luego repetir con `--control-signo` | Flecha analítica −0,300000 mm. La integración con 64 tramos da −0,299982 mm. El control de signo devuelve 1. |
| [Catálogo](tests/catalog.json) | `python3 -B knowledge/tests/validar_catalogo.py` | 32 IDs distintos, con evidencia local por prueba y procedencia verificable. |

## Cómo leer un resultado

Cada ID tiene un único estado. **Documentado** significa que existe un protocolo con un resultado esperado. **Implementado** significa que hay una fixture o rutina reproducible y falta una ejecución aceptada. **Ejecutado** exige resultados observados y contrastados con el criterio de aceptación. Variantes A/B, perfiles o barridos de un mismo ID cuentan una vez. El campo «nivel» distingue comprobación CAD, simulación, banco y certificación. Una prueba puede estar documentada para banco sin existir evidencia física.

DRC comprueba reglas geométricas y ERC examina conectividad y tipos eléctricos declarados. Un circuito que pasa ambos puede tener un valor incorrecto o fallar bajo carga. Las simulaciones describen las hipótesis y los modelos consignados. Validar un producto requiere los ensayos pertinentes y revisión profesional.

## Reproducir el perfil DRC

Desde la raíz del repositorio, ejecuta `python3 knowledge/tests/check_kicad_profile.py`. Usa KiCad CLI 10.0.8 en PATH, el paquete macOS o la variable `KICAD_CLI`. La rutina copia las placas a directorios temporales y compara código de salida, cobertura y hallazgos. La salida es JSON. [Evidencia de referencia](tests/evidence/PCB-PROFILE-001.json).

Para reproducir el barrido alrededor del límite, ejecuta `python3 -B knowledge/tests/check_clearance_boundary.py`. En estas dos pistas rectas del mismo ancho, la separación entre bordes es g = d − w, con g, d (distancia perpendicular entre centros) y w (ancho) en metros. Para d = 0,000449 m y w = 0,000250 m, g = 0,000199 m. Esta resta se deduce de la geometría paralela con solapamiento longitudinal. El DRC original confirma 0,100 mm de separación con d = 0,350 mm. Un cruce a 90° rompe la hipótesis de paralelismo. La regla del proyecto y la geometría de ambos objetos determinan la distancia que KiCad comprueba. [Formato del segmento](https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/) · [Reporte original](../pcbqa/examples/kicad-10.0.8-sonda/A/drc.json) · [Barrido ejecutado](tests/evidence/PCB-GAP-001.json).

Para comprobar el ancho de una pista contra el servicio de dos capas de OSH Park, ejecuta `python3 -B knowledge/tests/check_fab_width.py`. El control conserva la geometría y cambia el mínimo de proyecto para mostrar cuándo aparece el hallazgo. El precio y los plazos del proveedor se tratan por separado. [Resultado DRC](tests/evidence/PCB-DFX-001.json) · [Condiciones publicadas del servicio](https://docs.oshpark.com/services/two-layer/).

## Usar el catálogo

El campo `fichero_origen` enlaza cada registro con la ficha de su disciplina. Las rutas en `evidencia_desde_knowledge` parten de esta carpeta. En un test documentado, una ruta puede apuntar al protocolo. En un test ejecutado lleva al registro observable. Desde la raíz del repositorio, `python3 -B knowledge/tests/validar_catalogo.py` comprueba la consistencia entre el catálogo y las fichas de origen.
