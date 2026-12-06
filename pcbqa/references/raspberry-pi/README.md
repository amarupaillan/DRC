# Raspberry Pi · diseños públicos de referencia

Fuentes originales de **Raspberry Pi Ltd**, incluidas para visualizar y estudiar
las placas IO de Compute Module 4 y 5. Los archivos importados conservan los bytes
de las fuentes descargadas; no se modificó el diseño.

| Carpeta / archivo | Contenido | Fuente |
| --- | --- | --- |
| `CM4IO/` | CM4 IO v5: PCB, proyecto, esquemas jerárquicos, símbolos, huellas y Gerber originales | [Portal CM4 IO](https://pip.raspberrypi.com/categories/1210-design-files) |
| `CM5IO/` | CM5 IO revisión 2: PCB, proyecto, esquemas jerárquicos, símbolos, huellas y BOM original | [Portal CM5 IO](https://pip.raspberrypi.com/categories/1098-design-files) |
| `raspberry-pi-4-reduced-schematics.pdf` | Esquema reducido oficial de Raspberry Pi 4; no contiene su PCB | [PDF original](https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-reduced-schematics.pdf) |
| `pi4-boardview/` | Reconstrucción comunitaria de la Pi 4 Model B rev. 1.4 | [dpetzel y colaboradores, CC BY-SA 4.0](pi4-boardview/README.md) |
| `sources.json` | URL de cada fuente, hash de los ZIP originales, archivos incluidos con tamaño y SHA-256, y exclusiones | — |

Las placas CM4 IO y CM5 IO son placas portadoras de Compute Module. No son los
diseños de las placas Raspberry Pi 4 o Raspberry Pi 5.

## Abrir y visualizar

- Abrir `CM4IO/CM4IOv5.kicad_pro` o `CM5IO/CM5IO.kicad_pro` en KiCad. Los README
  originales indican KiCad 6 y KiCad 9, respectivamente.
- El visor de desarrollo `/pcbqa` lee `CM4IO/CM4IOv5.kicad_pcb` de esta carpeta.
  Ya no requiere una descarga en `~/Downloads`.
- `/pcbqa?placa=pi4` abre la reconstrucción 3D con su contorno aproximado y [los modelos exportados de KiCad](../../../public/pcbqa-modelos/README.md).
- Para revisar o modificar, crear primero una copia de trabajo. Conservar los
  originales de referencia y sus hashes.

La importación no ejecuta DRC, ERC, simulaciones ni validación funcional. Estos
archivos no son fixtures propias con infracciones conocidas y no tienen una
corrida asociada. El visor muestra la geometría que su lector soporta.

## Procedencia y condiciones de uso

Copyright de los diseños: Raspberry Pi Ltd y los titulares indicados en los
archivos originales. Esta inclusión no implica patrocinio ni respaldo de
Raspberry Pi al proyecto PCB QA.

La [política oficial de licencias](https://www.raspberrypi.com/licensing/), sección
«Design file licensing», permite usar, copiar, modificar y distribuir los diseños
publicados por Raspberry Pi, salvo indicación diferente en el archivo. Los diseños
se proporcionan sin garantía; se mantienen las condiciones y avisos originales.

El PDF es documentación original sin modificar. La política de documentación de
Raspberry Pi establece, salvo aviso específico, [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/).
Se conserva su atribución y el enlace directo a la fuente; no se publica una versión
modificada del PDF.

Los README originales avisan que los modelos 3D de fabricantes tienen términos
propios. **No se incluyen STEP/STP ni los ZIP que los contienen**, porque Raspberry
Pi no concede su redistribución cuando no consta una licencia específica. Los
enlaces oficiales de descarga están en `sources.json` y en los README originales.
Sin esos modelos y las bibliotecas estándar necesarias, la vista 3D en KiCad puede
estar incompleta. Su disponibilidad en el visor web sigue sin conectar.

Tampoco se incluyen preferencias `.kicad_prl` ni la caché `fp-info-cache`.
