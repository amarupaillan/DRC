# Ensayo del explorador PCB

El demo usa la CM4 IO del repositorio. Para revisar capas y modelos se puede elegir la referencia directamente. Para editar una pieza, primero se carga la placa como una revisión y KiCad ejecuta el DRC.

## Arranque

Con Node 24 y KiCad 10.0.8, ejecutar `npm ci`, `npm run build` y `npm start` desde la raíz. Para un ensayo aislado, arrancar con `PCBQA_STATE_DIR` apuntando a una carpeta vacía. Si KiCad no está en la búsqueda automática, indicar su ejecutable con `PCBQA_KICAD_CLI`.

En otra terminal ejecutar:

```sh
node pcbqa/scripts/demo-explorador.mjs http://localhost:3000
```

El script crea un proyecto independiente con A y dos variantes de una misma huella. Prueba que previsualizar y rechazar un hash obsoleto preserva el estado, aplica un movimiento en B y un giro en C, y vuelve a medir ambas con KiCad. Comprueba los hashes y que se conserva el ID de la huella.

## Recorrido

1. En `/pcbqa` elegir **Raspberry Pi CM4 IO**. En **Capas y componentes**, aislar una capa de cobre, cambiar su opacidad y verificar el efecto en 2D. Las capas técnicas con geometría disponible incluyen cuerpos y serigrafía KiCad.
2. Abrir **Grafo**, entrar a un bloque y elegir una pieza. Seguir una red hasta los pads vecinos. Las relaciones inferidas usan línea punteada. Cerrar el grafo para verificar la selección en el inspector, 2D y 3D. La ficha muestra función, confianza y evidencia. Las correcciones humanas se guardan en el navegador para la referencia o proyecto y se vuelven a revisar si cambia su evidencia.
3. Si se dispone del GLB exportado por KiCad para esa revisión, abrir **Modelos GLB** y cargarlo con origen 0,0. El visor vincula modelos por referencia y posición. Las piezas sin modelo compatible conservan su representación estimada.
4. Elegir A del proyecto de ensayo. Filtrar por una huella, pulsar **Editar** y previsualizar. Cancelar sirve para ensayar sin escribir. Si se aplica, el servidor comprueba ambos hashes y crea una revisión hija. El editor admite movimiento, giro y cambio de valor. Un valor modificado solo en PCB deja pendiente la paridad con el esquema.
5. En **Comparar**, elegir A, B y C. Abrir la evidencia de cada alternativa. El panel compara área medida y hallazgos resueltos. Si una variante introduce hallazgos o faltan métricas comparables, muestra el motivo y la excluye de la recomendación.

## Evidencia de aceptación

Se ejecutaron dos ensayos HTTP en Windows con KiCad 10.0.8. Ambos devolvieron 151 huellas, 944 pads y 22 capas. Las dos variantes de cada ensayo conservaron la placa original y devolvieron comparaciones válidas. El ensayo se diseñó para mostrar el riesgo del cambio: mover R10 introdujo 20 y 18 hallazgos nuevos en las dos corridas. Girarlo introdujo 28 y 22. Los recuentos pertenecen a cada corrida y se guardan con su ID de comparación.

El [control de separación A/B](../../pcbqa/fixtures/demo-separacion/README.md) se ejecutó por separado. Resolvió el hallazgo de separación y conservó dos avisos.

Chrome en Windows, a 1440 y 390 px, comprobó capas, navegación de grafo, función, vista previa cancelable y evidencia A/B/C. El primer lienzo 3D tardó 1,67 s en el ensayo de escritorio sin aceleración dedicada de modo headless. La importación de un GLB CM4 IO exportado con KiCad 10.0.8 vinculó 85 modelos en esa prueba. El tiempo es una observación de ese equipo y corrida.
