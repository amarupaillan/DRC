# Ensayo: editar placas existentes

Base de desarrollo: `origin/main` **693e7c9**. Se leyó también
`origin/rescate/raspberry-3d` **3b880c8**, que propone mover una pieza Pi 4 con DRC
pendiente. No se fusionó esa rama ni se modificaron sus rutas.

Encargo: probar diez maneras de modificar una PCB existente, incluida su forma,
con Raspberry como caso de aprendizaje para una capacidad general. Se interpretó
«formatos» como casos de modificación, no extensiones CAD. No se midió soporte de
diez formatos de archivo. El usuario autorizó el ensayo en copias; ninguna hija se
adopta como diseño funcional ni se envía a fabricar.

## Ejecución

Node 24.23.0 arm64, KiCad CLI 10.0.8. Se usó el servidor de desarrollo ya abierto en
3002, con su estado habitual `.pcbqa-state/`. Los originales permanecen intactos.
El runner guardó las copias y evidencia del proyecto completo en
`.pcbqa-state/edicion-existentes-20261206/evidencia-01/`. Cada `resultado-api.json`
identifica la corrida, sus hashes y la comparación; `verificacion/` conserva los
reportes originales, argumentos, versiones y hashes de ERC, DRC y netlist. Las
`base-{cm4,pi4,propia}/` conservan la medición completa de cada base.

La API se ejercitó con subida real, previsualización, aprobación del hash,
confirmación repetida y descarga. Las diez hijas se leyeron en 2D y se convirtieron
a escena 3D. Esto comprueba lectura y construcción de geometría; no constituye una
inspección visual del render ni validación mecánica. Se comprobaron HTTP 400 sin
aprobación, 409 con base o propuesta ajena, 422 con polígono cruzado, 413 por cuerpo
grande y 400 por JSON inválido. Un cambio en la placa propia se realizó por la misma
ruta, como control fuera de Raspberry.

## Resultados medidos

Las diez ediciones generaron archivos distintos, con `rulesHash` y versión de motor
conservados, sin tocar los originales. Todas terminaron con `findings`.

| Caso | Fuente | Nuevos DRC API | Área hija (mm²) | DRC de proyecto completo, entradas |
| --- | --- | ---: | ---: | ---: |
| Mover R48 0,5 mm | Pi 4 comunitaria | 20 | no medido | 846 |
| Girar R48 90° | Pi 4 comunitaria | 19 | no medido | 847 |
| C1 de 100n a 220n | CM4 IO | 0 | 14 389,289 | 518 |
| Quitar un punto de prueba | CM4 IO | 3 | 14 389,289 | 519 |
| Desplazar un tramo 0,2 mm | CM4 IO | 0 | 14 389,289 | 517 |
| Ensanchar un tramo 0,1 mm | CM4 IO | 0 | 14 389,289 | 517 |
| Ajustar al cobre, margen 1 mm | CM4 IO | 6 | 14 707,350 | 507 |
| Rectángulo con 5 mm menos de ancho | CM4 IO | 57 | 13 950 | 570 |
| Achaflanar cuatro esquinas | CM4 IO | 31 | 14 350 | 524 |
| Muesca de 10 × 10 mm | CM4 IO | 44 | 14 300 | 550 |

Base CM4: área 14 389,289 mm²; API 723 entradas; proyecto completo 517 entradas de
DRC y 1018 de ERC. Base Pi 4: sin Edge.Cuts medible; API 738 entradas; proyecto
completo 846 de DRC y 736 de ERC. Ambos proyectos exportaron netlist. Son fuentes
con hallazgos previos; no son patrones limpios de aceptación funcional. El recuento
de «nuevos» corresponde solo a la comparación de la API bajo el mismo alcance.

El entorno aislado del verificador conserva avisos `lib_symbol_issues` y
`footprint_link_issues`. La biblioteca Pi 4 `../lib/` está fuera de la carpeta de
revisión que copia ese adaptador y no se resuelve allí. Por tanto, «proyecto
completo» identifica la ruta que intenta ERC/paridad/netlist, no garantiza que
todas las dependencias externas estén resueltas. Estos controles deben repetirse
con bibliotecas materializadas y configuradas antes de aceptar una revisión.

La API no transporta esquema/bibliotecas: lo declara pendiente. El ensayo usa el
verificador completo por separado, con relleno y paridad. Cambiar C1 agrega
`footprint_symbol_mismatch`: el esquema no se actualizó. Quitar el punto de prueba
deja dos conexiones pendientes. Reducir el rectángulo deja ocho; la muesca deja
tres. La base CM4 tiene cero conexiones pendientes en ese mismo control. No basta
con que el archivo abra o que un DRC sin paridad no encuentre diferencias.

## Qué aprendimos para la siguiente PCB

1. Elegir una fuente con esquema, ruteo y contorno real antes de medir reducción.
   El contorno aproximado del visor Pi 4 no sirve como dimensión CAD verificada.
2. Usar identidad canónica de inventario para las piezas y reconocer `tstamp` al
   editar pistas antiguas. La implementación previa de pistas buscaba solo UUID
   entre comillas y no podía editar la CM4 IO original.
3. Hacer determinista la propuesta antes de pedir confirmación. El recorte de
   Manos generaba un UUID aleatorio por llamada; su adaptador Panel lo estabiliza
   sin reescribir las reglas ni el resto de bloques.
4. No asumir que recortar al cobre reduce área. En esta placa la incrementó.
5. Cambiar forma o mover componentes no vuelve a rutear. Las variantes con cobre
   cortado necesitan un paso explícito de ruteo y nuevas verificaciones.
6. Verificar paridad después de valores o retiradas. Una modificación de PCB sola
   no es una modificación coherente del proyecto completo.
7. Mantener los ejercicios separados del aprendizaje estadístico de producción.
   Este ensayo no registra éxitos funcionales ni actualiza el Markov de divisores.

Pendientes: edición coordinada del esquema, ruteo general, revisión de las
bibliotecas y hallazgos heredados, impedancias y pares rápidos, encaje físico y
ensayos de banco. No se ha demostrado que una Raspberry modificada funcione.

## Controles de la aplicación

`npm test`: 36 archivos pasan, 1 omitido; 210 pruebas pasan, 1 omitida.
`npm run typecheck`, `npm run lint`, `npm run build` y `git diff --check`: código 0.
Lint conserva una advertencia previa de una variable sin usar en el archivo local
`.pcbqa-state/auditoria-general-20261206/recorrido.mjs`. Build conserva avisos de
trazado dinámico de disco en rutas previas. Logs en
`.pcbqa-state/edicion-existentes-20261206/{tests,typecheck,lint,build}.log`.
La app abierta respondió HTTP 200 en `/pcbqa?revision=<hija>#editar` y sus rutas de
geometría/descarga se ejecutaron durante los diez casos. No se hizo una inspección
visual nueva del panel; el informe HTML sí se renderizó a 728 y 390 px sin errores
de consola. El ensayo y las lecciones están en el carril Panel; la extracción del
adaptador geométrico al carril Manos y su vínculo con las skills quedan ofrecidos
al coordinador en el tablero, sin editar rutas ajenas.
