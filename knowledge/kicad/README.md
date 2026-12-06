# Carril 1 · DRC y ERC en KiCad

Cinco pruebas CAD reproducibles con la CLI de KiCad 10.0.8. Se ejecutaron 13 corridas sobre diseños sintéticos el 5 de diciembre de 2026 en Santiago. Cada prueba tiene estado `ejecutado`. Cada ID aparece en el [catálogo](catalog.json) y en la sección `pruebas` de la [evidencia](evidencia/resultados.json).

| ID | Cambio entre A y B | A observado | B observado |
| --- | --- | --- | --- |
| KICAD-DRC-001 | Conservar una regla personalizada de 0,80 mm y aumentar el espacio entre pads de 0,50 a 1,00 mm | 1 `clearance`, código 5 | 0 hallazgos, código 0 |
| KICAD-DRC-002 | Aplicar el mismo cambio geométrico con el mínimo definido por la netclass de SIG_B | 1 `clearance`, código 5 | 0 hallazgos, código 0 |
| KICAD-DRC-003 | Conservar los pads a 0,50 mm y cambiar la severidad de la regla a `exclusion` | 1 `clearance` activo, código 5 | 1 `clearance` excluido, código 5 |
| KICAD-ERC-001 | Sustituir el símbolo de salida de U2 por uno de entrada sobre la misma conexión con la salida de U1 | 1 `pin_to_pin`, código 5 | 0 hallazgos, código 0 |
| KICAD-ERC-002 | Añadir el cable entre U1.1 y U2.1 | 2 `pin_not_connected` y 1 `pin_not_driven`, código 5 | 0 hallazgos, código 0 |

Las dos primeras pruebas vuelven a ejecutar la geometría A sin el archivo que impone el mínimo de 0,80 mm. Ambas dan cero hallazgos. En la tercera, un control adicional filtra por errores y advertencias. KiCad devuelve 0 y omite la exclusión. Al incluir todas las severidades, el informe conserva los mismos dos pads, `severity="error"` y `excluded=true`. La separación física sigue siendo de 0,50 mm.

## Reproducir

Se requiere Python 3.9 o superior y el ejecutable 10.0.8. Desde este directorio se puede repetir la batería completa con

```sh
python3 verificar.py
```

El [verificador](verificar.py) usa la CLI de la aplicación instalada en macOS. También admite `--cli /ruta/a/kicad-cli`. En cada corrida reúne copias de los archivos declarados en una carpeta temporal propia bajo este directorio. El proyecto ERC, la tabla y la biblioteca de símbolos deben acompañar al esquema para que KiCad pueda comprobar los símbolos locales. Para la PCB se copia únicamente la configuración indicada por la prueba.

El comando devuelve 0 cuando se cumplen las aserciones y los resultados normalizados y huellas SHA-256 de los archivos de entrada coinciden con la evidencia guardada. Cualquier discrepancia interrumpe la verificación. Para generar una nueva evidencia tras ejecutar las 13 corridas se usa `python3 verificar.py --guardar-evidencia`. La sustitución del registro ocurre después de verificar toda la batería.

## Qué comprueba el verificador

- Lee el JSON generado en la corrida y exige versión, formato, unidades, archivo de origen, severidades incluidas y código de salida esperados.
- Compara el conjunto completo de marcadores con multiplicidad, tipo, severidad, exclusión y UUID de cada objeto. La traducción y el orden de los mensajes pueden variar. Un segundo marcador inesperado falla incluso cuando el código sigue siendo 5.
- En DRC comprueba también las listas `unconnected_items` y `schematic_parity`. La paridad esquema–PCB está desactivada. En ERC comprueba que el informe contiene la única hoja raíz y revisa todos sus marcadores.
- Conserva fecha UTC, argumentos relativos, huellas de todas las entradas, controles ignorados y marcadores normalizados por corrida. Las descripciones localizadas, los perfiles de KiCad, los mensajes de consola y las rutas del equipo quedan fuera de la evidencia. Las cuatro variantes B de corrección dieron cero errores y cero advertencias con las exclusiones visibles.

## Construcción y alcance

La [sonda PCB existente](../../pcbqa/examples/kicad-10.0.8-sonda/README.md) aportó el contorno cerrado de 30 × 30 mm, las redes SIG_A/SIG_B y los identificadores geométricos. Sus dos pistas abiertas generaban `track_dangling`. Los [fixtures PCB](fixtures/pcb) usan dos pads SMD en F.Cu de 4 × 1 mm en un único footprint de ensayo. Cada red tiene un solo pad. El hueco se calcula restando 1 mm a la distancia entre centros. Los UUID se conservan entre revisiones. La comparación con la sonda sirve como procedencia de la geometría, sin atribuir identidad física entre sus pistas y estos pads.

Los [fixtures ERC](fixtures/erc) usan dos símbolos locales de un pin. En KICAD-ERC-001 el cable permanece entre los mismos terminales. En KICAD-ERC-002 quitarlo deja ambos pines abiertos y la entrada U2.1 sin excitación. Las tres infracciones de A están previstas individualmente.

Los umbrales ilustran el comportamiento del motor en una capa y con la configuración suministrada. La lista `controles_ignorados` registra los controles desactivados por defecto en esta versión. La cobertura de exclusiones abarca una regla completa. Las excepciones manuales por marcador, el umbral geométrico exacto, las tolerancias de fabricación y la compatibilidad con otras versiones quedan pendientes de pruebas independientes. El nivel de las cinco fichas es **CAD**. Para sostener conclusiones de simulación, banco o certificación harían falta modelos eléctricos, mediciones o requisitos aplicables al producto.

## Fuentes primarias

Se verificaron las secciones en los manuales ingleses distribuidos con la aplicación, bajo `Contents/SharedSupport/help/en/`. Los tres se declaran basados en KiCad **10.0.7** y actualizados el **6 de octubre de 2026**. La CLI ejecutada y los informes identifican **10.0.8**. El catálogo contiene las secciones, anclas y fechas por prueba. Los enlaces siguientes identifican las secciones de la edición pública 10.0. La consulta se hizo sobre los archivos locales el 5 de diciembre de 2026.

- *KiCad Command-Line Interface*, §§ 4.1 y 5.1, opciones de informe, filtros y códigos de salida. [PCB DRC](https://docs.kicad.org/10.0/en/cli/cli.html#_pcb_drc) · [Schematic ERC](https://docs.kicad.org/10.0/en/cli/cli.html#_schematic_erc)
- *PCB Editor*, §§ 4.3.6 y 15.5.2, asignación por patrón, sintaxis y severidad de reglas. [Net classes](https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html#board-setup-net-classes) · [Custom rule syntax](https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html#_custom_rule_syntax) · [Severity Clause](https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html#_severity_clause)
- *Schematic Editor*, §§ 2.20.5 y 4.6.5, compatibilidad entre tipos de pin y diagnósticos de conexión. [Pin conflicts map](https://docs.kicad.org/10.0/en/eeschema/eeschema.html#_erc_violation_severity_and_pin_conflicts_map) · [Connections ERC checks](https://docs.kicad.org/10.0/en/eeschema/eeschema.html#_connections_erc_checks)
