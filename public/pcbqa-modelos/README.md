# Raspberry Pi 4 Model B rev. 1.4 · modelos del visor

`pi4-rev-1.4.glb` combina las posiciones del proyecto [pi4-boardview, de dpetzel y colaboradores](https://github.com/dpetzel/pi4-boardview), con modelos de la [biblioteca KiCad Packages3D](https://gitlab.com/kicad/libraries/kicad-packages3D) y 14 formas nominales del [STEP de Innerscene, CC0](https://www.innerscene.com/tools/library/3d-parts/raspberry-pi-4-model-b-layout-821bd96d). La combinación se distribuye bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Las condiciones de la biblioteca se detallan en la [licencia de KiCad](https://www.kicad.org/libraries/license/).

Se generó con KiCad 10.0.8. El visor indica la fuente al seleccionar una pieza. Los USB apilados J11 y J12 se muestran arriba, como en el STEP de referencia. Las piezas sin modelo asociado se dibujan con volumen estimado. Las huellas que el boardview dibuja fuera de su contorno aproximado se pueden activar por separado.

```sh
kicad-cli pcb export glb --no-board-body --subst-models --user-origin 0x0mm \
  --output pi4-kicad.glb \
  pcbqa/references/raspberry-pi/pi4-boardview/1.4/pi4_rev_1.4.kicad_pcb
```

La exportación necesita la biblioteca 3D de KiCad 10. Si KiCad no detecta la ruta, pasar `--define-var KICAD10_3DMODEL_DIR=/ruta/a/3dmodels`.

Convierte `raspberry-pi-4.step` con `cascadio.step_to_glb('raspberry-pi-4.step', 'pi4-innerscene.glb')`. Para combinar ambos GLB, instala `@gltf-transform/core` y `@gltf-transform/functions` en una carpeta temporal y apunta `NODE_PATH` a su `node_modules`.

```sh
node pcbqa/scripts/armar-modelos-pi4.mjs pi4-kicad.glb pi4-innerscene.glb public/pcbqa-modelos/pi4-rev-1.4.glb
```
