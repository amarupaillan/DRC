# Integración del candidato circular de cámara, Wi-Fi y sensores BLE

Fecha: 2026-12-06. Base de código revisada: `origin/main efbf65e`, con el sector de agentes local añadido. Este documento describe el transporte de CAD y evidencia; no aprueba el circuito ni sus prestaciones.

## Identidad del candidato

La fuente oficial disponible es el proyecto KiCad Seeed XIAO ESP32S3 Sense V1.51, descargado desde [Seeed](https://files.seeedstudio.com/wiki/SeeedStudio-XIAO-ESP32S3/res/XIAO_ESP32S3-Sense_V1.51_SCH%26PCB_260611.zip). El ZIP local tiene SHA-256 `fe511942c4654e92dd0b7e8d198f4d5307c87ee843a00bf9dc749c745a92a88a`; sus seis archivos CAD tienen un manifiesto independiente en `.pcbqa-state/agentes-unificados-20261206/camara-wifi-ble/fuentes/xiao-sense-v1.51/manifest-fuente.json`.

La placa oficial no se presenta como circular. El candidato de esta tarea debe tener su propio archivo PCB con un contorno circular real, sus medidas calculadas desde `Edge.Cuts` y un hash diferente. La composición, el esquema y el ruteo conservados se comparan contra la referencia antes de incorporar resultados a la aplicación. El alcance de cámara es un conector para una cámara externa compatible; la compra y la revisión concreta de la cámara siguen sujetas a su pinout y documentación.

Los sensores BLE son dispositivos externos. El circuito del ESP32-S3 puede formar parte del receptor; descubrirlos, interpretar sus servicios GATT y transportar los datos por Wi-Fi requiere firmware y ensayos de coexistencia. La aplicación debe informar esas comprobaciones como pendientes cuando sólo dispone de CAD.

## Ruta que conserva el proyecto

El proyecto completo incluye la PCB, el proyecto KiCad, el esquema raíz, tres hojas jerárquicas y las bibliotecas locales que existan. La importación no debe pasar por el formulario actual de tres archivos como si éste conservara los esquemas: `crearCorrida` sólo transporta PCB, proyecto y reglas, y declara `inputs.schematics: []`.

El adaptador `correrMotorProducto` ya copia un proyecto completo con límite de 64 MiB y 512 archivos, rechaza enlaces simbólicos, congela reglas y registra `entradas-proyecto.json`. Ejecuta KiCad con argumentos fijos, sin shell, y permite DRC, ERC y DRC con paridad. Recibe identidad y hashes; no necesita inventar una receta `RevisionProducto` para ejecutar esos motores.

Para un proyecto externo se debe conservar un manifiesto verificable en la corrida. La suite debe reconocer ese manifiesto y transportar todos sus archivos al repetir el ensayo. La presencia del manifiesto no convierte el proyecto en una de las recetas del constructor: la inspección estática de pinout sólo se ejecuta si existe un verificador aplicable, y SPICE, Monte Carlo y banco permanecen sin ejecutar sin modelos y requisitos.

La interfaz puede abrir una corrida importada mediante `/pcbqa/agentes?runId=<id>`. El mismo `runId` sirve para la biblioteca, las vistas 2D y 3D y el cálculo de encaje. Se conserva la revisión base al mostrar los resultados y se ofrece una hija por enlace; no se sustituye silenciosamente por otra placa.

## Nombres canónicos y jerarquía

Los motores de la app usan `board.kicad_pcb`, `board.kicad_pro` y `board.kicad_sch`. Renombrar únicamente el archivo del esquema raíz puede perder las instancias: en el proyecto Seeed las hojas contienen nodos `(instances (project "XIAO ESP32S3_V1.51" ...))`.

Si se normalizan nombres en una copia, hay que actualizar sólo esos nodos de proyecto de todas las hojas, mantener los nombres de `Sheetfile`, los UUID, las referencias, las redes y los símbolos, y guardar los hashes anteriores y posteriores. La PCB fuente y el proyecto descargado no se sobrescriben. Una netlist exportada antes y después debe conservar las referencias y conexiones; un cambio de serialización no se presenta como cambio del circuito.

Los paths de bibliotecas, modelos 3D o hojas que apunten fuera del proyecto no se materializan automáticamente. Su ausencia es cobertura incompleta, no un cero de errores. Las bibliotecas y modelos disponibles se guardan con sus fuentes y atribuciones; el importador no cambia la configuración global de KiCad.

## Qué debe verificar la incorporación

1. La PCB importada contiene el círculo real y coincide con el hash del candidato, no con la referencia rectangular.
2. Todos los archivos del manifiesto se copian sin modificación durante los ensayos y conservan sus hashes al terminar.
3. La geometría determina el diámetro desde el CAD. La caja envolvente sirve para ancho/largo, pero no demuestra por sí sola circularidad ni encaje.
4. DRC, ERC, paridad y exportación de netlist entregan resultados individuales con su evidencia. Los hallazgos de la referencia o de la candidata permanecen visibles.
5. Una prueba sin operador o sin modelos se rotula `not_executed`, con su motivo. Un fallo del motor se rotula `tool_error`.
6. Cámara, sensores BLE, firmware, coexistencia de radio, temperatura, autonomía y montaje físico no se dan por comprobados a partir de los archivos CAD.

## Estado de la integración

La interfaz unificada y los visores admiten una corrida con PCB circular sin añadir una familia nueva. `pcbqa/scripts/importar-proyecto-completo.mjs` registra la copia completa por DRC con paridad y ERC, conserva el snapshot original y el canónico, y produce un ZIP con atribución y manifiesto. No llama a `construir`, no introduce una aprobación y no modifica la entrevista del usuario.

El script se ejecuta con Node 24 desde la raíz:

```sh
node pcbqa/scripts/importar-proyecto-completo.mjs \
  /ruta/proyecto/original.kicad_pro \
  14d1f938-c36f-4259-938b-026dd144a995 \
  'Candidata circular · revisión de ingeniería' \
  --padre-run run-AAAAMMDDHHMMSS-abcdef \
  --atribucion /ruta/ATRIBUCION.txt \
  --evidencia /ruta/derivacion.json
```

`--padre-run`, `--atribucion` y `--evidencia` son opcionales; el padre debe existir y pertenecer al mismo proyecto. Las entradas se guardan en `.pcbqa-state/proyectos-importados/<revisionId>/`. Las corridas conservan `entradas-proyecto.json`, su hash en `reports` e `importacion-proyecto.json`; los reensayos reconocen el manifiesto sin fingir que se trata de una receta `RevisionProducto`.

### Registro realizado

Proyecto de la entrevista del usuario: `14d1f938-c36f-4259-938b-026dd144a995`.

| Revisión | Identidad | PCB SHA-256 | Corrida DRC con paridad | Resultado registrado |
| --- | --- | --- | --- | --- |
| Referencia Seeed, contorno original | `66664e56-8d86-458c-9d49-6e4432405ff0` | `d20724aa7198a897871cc1ce87f1a322d0b9cf77521fd2fc4ccda61bc5e4af6c` | `run-20261206132807-443984` | 320 entradas DRC/paridad; 589 entradas ERC |
| Candidata circular de diámetro 60 mm | `dbc3c2f8-9aba-40b9-a8a6-5456535d2f04` | `d864da95a328f4ecaa7579983a47b67ab946b0f9d035853976e36ac607972bc8` | `run-20261206132817-881f84` | 274 entradas DRC/paridad; 589 entradas ERC |
| Hija circular con planos GND recortados y rellenos | `60dc45c1-a43a-43bc-8461-f5007cd6599a` | `d63d9319261eadd1eebc725a0404499494975e8aaf71cc225356e091dadd401c` | `run-20261206133727-4bcc9f` | 274 entradas DRC/paridad; 589 entradas ERC; ninguna conexión pendiente informada |

Estas cifras son las entradas de los reportes KiCad, incluyen avisos y exclusiones, y no constituyen una clasificación de todos los problemas como resueltos. El esquema y los hallazgos pendientes se conservan. La circularización fue realizada en una copia: retiró los objetos `Edge.Cuts` de la referencia y añadió un `gr_circle`, conservando componentes y geometría del circuito. La evidencia de derivación distingue expresamente la PCB host de la expansión de cámara externa.

El enlace a la última hija registrada es `/pcbqa/agentes?runId=run-20261206133727-4bcc9f&modo=testear`. Su ZIP está en `.pcbqa-state/proyectos-importados/60dc45c1-a43a-43bc-8461-f5007cd6599a/proyecto-completo.zip`; contiene los cuatro esquemas, PCB, proyecto, atribución actualizada y `recorte-zonas.json`. La comprobación independiente con `zipfile` validó CRC y todos los SHA-256 del manifiesto. Las tres revisiones y sus ZIP anteriores se conservan; los archivos fuente mantuvieron sus hashes al terminar los motores.

La última hija intersecta los planos GND con el margen circular y rellena las zonas con KiCad 10.0.8. La validación geométrica midió 22.566 vértices de relleno, todos con al menos 0,5000215 mm hasta el borde. El contorno, circuito y reglas permanecen; este margen de desarrollo no sustituye un perfil de fabricación ni verifica el retorno de corriente. El `rulesHash` de la app, `5cf2a8e1a4eb8d6025f1ba3f3b09cf193bbb6103f2e43fceeda0c01ae07b3088`, coincide con el padre. El CLI de plataforma calcula otro digest a partir de sus entradas; su valor `b88d1c92…` también coincide antes y después, sin intercambiar ambos algoritmos de hash.

La comparación de la última hija con su padre, `cmp-mxbvzwar-7bdc67`, es comparable: 268 hallazgos permanecen y 6 cambian de posición, sin hallazgos clasificados como resueltos ni nuevos. Quedan 74 diferencias de paridad y otros hallazgos CAD; cero conexiones pendientes en DRC no demuestra que la cámara o la radio funcionen. La variante de relleno simple con margen aproximado de 0,0055 mm y los intentos de serialización intermedios no se registraron como revisiones elegidas.

La suite `b8b60aa7-9de4-4f96-80b9-057af88a6ad2` exportó la netlist de la copia canónica. Se compararon 70 componentes para PCB con sus valores y 74 redes con sus pares referencia/pin contra la exportación del proyecto original: iguales. La comparación declara dos diferencias de formato: KiCadXML incluye cuatro logotipos marcados `exclude_from_board`, omitidos por KiCadSexpr, y el segundo formato representa `/` dentro de nombres mediante `{slash}`. La comparación elimina únicamente esos cuatro símbolos explícitamente excluidos y decodifica ese escape. Evidencia: `.pcbqa-state/camara-wifi-ble-20261206/comparacion-netlist-normalizacion.json`. No equivale a eliminar los hallazgos de paridad entre PCB y esquema.

La evidencia resumida está en `.pcbqa-state/camara-wifi-ble-20261206/verificacion-importacion.json`, junto a los registros completos `importacion-fuente.json` e `importacion-circular.json`. Los cambios de contrato y una receta nueva del constructor siguen separados de esta importación explícita.

La última incorporación añade `importacion-circular-recorte.json`, `verificacion-importacion-recorte.json`, `comparacion-recorte.json` y `http-integracion-recorte.json` en la misma carpeta de evidencia. El sector de agentes, la geometría, la biblioteca y el alcance completo de ensayos respondieron HTTP 200 para el nuevo hash; la comparación se guardó mediante el endpoint real con HTTP 201.
