# Fixture A/B para el demo de separación

La prueba reutiliza las placas pequeñas versionadas en la [sonda KiCad 10.0.8](../../examples/kicad-10.0.8-sonda/README.md). Son diseños propios de dos pistas. A y B usan las mismas reglas por defecto y mantienen los UUID de las pistas. En B, SIG_B se desplaza y la distancia aumenta. Los reportes históricos y los hashes de origen están en la sonda.

| Revisión | Resultado esperado con KiCad 10.0.8 |
| --- | --- |
| [A](../../examples/kicad-10.0.8-sonda/A/placa.kicad_pcb) | Un error `clearance` y dos avisos `track_dangling`. |
| [B](../../examples/kicad-10.0.8-sonda/B/placa.kicad_pcb) | Dos avisos `track_dangling`. |
| [Inválida](../../examples/kicad-10.0.8-sonda/invalido/placa.kicad_pcb) | El motor no puede cargar la placa y la corrida registra `tool_error`. |

La comparación A → B registra `clearance` como resuelto y conserva los dos avisos, uno con ubicación desplazada. Es una prueba del DRC y del cambio entre revisiones. La fixture limpia prevista en PCBQA-F2 sigue pendiente.

## Ensayo local

Arranca la app con KiCad 10.0.8 y un directorio `PCBQA_STATE_DIR` dedicado al ensayo. Si la detección automática no encuentra el motor, define `PCBQA_KICAD_CLI` con la ruta de `kicad-cli`. Desde la raíz y con Node 24, ejecuta:

```sh
node pcbqa/scripts/demo-smoke.mjs http://localhost:3000
```

La prueba crea un ID de proyecto nuevo, ejecuta las tres entradas contra el servidor, comprueba los archivos de ambas revisiones, la geometría 2D y que la comparación se pueda volver a consultar. Las corridas quedan en ese directorio de estado para abrirlas en `/pcbqa`. Selecciona A y el hallazgo de separación, abre la vista 3D y luego compara A con B. La visualización se revisa en el navegador, ya que el ensayo automatizado verifica las respuestas HTTP y los datos de entrada del visor.
