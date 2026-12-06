# Raspberry Pi 4 Model B rev. 1.4 · modelos del visor

`pi4-rev-1.4.glb` combina las posiciones del proyecto [pi4-boardview, de dpetzel y colaboradores](https://github.com/dpetzel/pi4-boardview), con modelos de la [biblioteca KiCad Packages3D](https://gitlab.com/kicad/libraries/kicad-packages3D). El archivo es una exportación en GLB de ambos trabajos, distribuida bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Las condiciones de la biblioteca se detallan en la [licencia de KiCad](https://www.kicad.org/libraries/license/).

Se generó con KiCad 10.0.8. El visor dibuja la placa por separado y usa una forma estimada para las piezas sin modelo asociado.

```sh
kicad-cli pcb export glb --no-board-body --subst-models --user-origin 0x0mm \
  --output public/pcbqa-modelos/pi4-rev-1.4.glb \
  pcbqa/references/raspberry-pi/pi4-boardview/1.4/pi4_rev_1.4.kicad_pcb
```

La exportación necesita la biblioteca 3D de KiCad 10. Si KiCad no detecta la ruta, pasar `--define-var KICAD10_3DMODEL_DIR=/ruta/a/3dmodels`.
