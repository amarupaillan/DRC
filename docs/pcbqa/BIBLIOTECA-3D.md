# Biblioteca 3D y vista de la placa

Creado el 2026-12-06. Detalla la §6 de [`OBJETIVO-DISENO.md`](OBJETIVO-DISENO.md): de dónde sale cada modelo, cómo se arma la escena y cómo se muestra en el navegador con calidad cercana a Blender.

## 1. Blender no corre en el navegador: tres niveles de vista

Blender se usa en el servidor, nunca en el cliente. El navegador siempre muestra un GLB con three.js; lo que cambia es cuánto trabajo previo tiene ese GLB.

| Nivel | Cuándo aparece | Cómo se produce | Calidad |
| ----- | -------------- | --------------- | ------- |
| **1 · Vista inmediata** | En segundos, cada vez que se configura o modifica una placa | El servidor arma la escena con la placa exportada por KiCad y los modelos ya guardados en la biblioteca. Materiales físicos (PBR) y un mapa de entorno en three.js | Buena, interactiva |
| **2 · Vista horneada** | Minutos después; reemplaza a la 1 sin que el usuario haga nada | Blender en modo consola (`blender -b -P script.py`) hornea oclusión ambiental, relieve del cobre y la serigrafía en texturas, y exporta otro GLB | Cercana a Blender, igual de interactiva |
| **3 · Render fotográfico** | Solo cuando se pide (presentación, ficha de producto) | Blender Cycles en el servidor genera imágenes o un video de giro | Fotográfica, no interactiva |

**La «semivisión de menor calidad» es el nivel 1** y no necesita descargarse aparte: se arma al instante porque cada componente ya está convertido y guardado en la biblioteca. Solo la placa cambia en cada revisión.

Blender corre como proceso aparte en el servidor, por eso su licencia GPL no se extiende a nuestro código. En el teléfono se usa la versión liviana de cada modelo.

## 2. La placa: capas como texturas

[pcb2blender](https://github.com/30350n/pcb2blender) (GPL-3.0, 807 estrellas, versión 2.17.5 de abril de 2026) demuestra el método: exporta **cada capa como SVG**, los **componentes como modelos** y el **apilado** (grosor, color de máscara y serigrafía, acabado). No convierte cada pista en geometría: las capas se aplican como texturas sobre el contorno con grosor.

Para la web usamos el mismo método:

- Contorno de la placa con su grosor real.
- Cobre, máscara y serigrafía como texturas (color, metalizado y relieve) generadas desde el SVG de cada capa.
- Cada capa en un plano propio, lo que permite la animación de armado por capas.

pcb2blender soporta KiCad 9 y Blender 4.5 LTS / 5.1. **Hoy no soporta KiCad 10**, que es nuestra versión (issue abierto «Support KiCad 10 and Blender 5.2 LTS»). Lo usamos como referencia del método y, cuando soporte KiCad 10, para el nivel 3.

## 3. Biblioteca de modelos

### Orden de fuentes

1. Biblioteca 3D oficial de KiCad.
2. STEP del fabricante (Würth, Molex, CUI, JST, TE publican los suyos).
3. LCSC/EasyEDA con `easyeda2kicad`, cuando se aclare la licencia de sus modelos.
4. Generador paramétrico con CadQuery (pasivos, encapsulados estándar, BGA por tamaño).
5. Agente que lee el plano mecánico de la hoja de datos y escribe CadQuery.
6. IA de imagen a 3D, solo para piezas decorativas, marcadas como aproximadas. Preferir licencias abiertas (TRELLIS, TripoSG, Step1X-3D); evitar Hunyuan3D por sus restricciones territoriales.
7. Caja con el tamaño de la huella y la altura de la hoja de datos.

### Verificación de la biblioteca de KiCad (2026-12-06)

Revisado en el repositorio oficial `kicad-packages3D` (última actividad: 2026-12-03, 108 carpetas). Licencia CC-BY-SA 4.0 con excepción para los diseños; si redistribuimos la colección convertida, va con la misma licencia.

| Conector | Modelos STEP |
| -------- | ------------ |
| USB-C hembra | 7 |
| Micro-USB B / Mini-USB B | 1 / 1 |
| USB-A simple | 3 |
| HDMI tipo A / micro-HDMI | 4 / 3 |
| RJ45 | 3 (falta confirmar cuáles traen transformador) |
| microSD | 2 |
| Jack DC / jack 3,5 mm | 5 / 4 |
| U.FL / SMA / MMCX | 1 / 8 / 2 |
| FPC 0,5 mm de 15, 16 y 22 pines; FPC 1,0 mm | Sí |
| JST SH, PH, XH, GH | Gamas completas |
| Cabezal 1,27 mm 2×5 | Sí |
| Portapila CR2032 | Sí |
| Módulos ESP32 (WROOM-32, S3, C3) | Sí |
| BGA | 70, de tamaños fijos |

**Con huella pero sin modelo 3D:** USB-A doble apilado, USB 3 A apilado, USB-B y M.2. Se descargan del fabricante.

### Conversión y guardado

- STEP → GLB una sola vez por modelo, con `cascadio` (Python) u `opencascade-tools` (Node); se guarda por hash.
- Optimización con gltf-transform y dos niveles de detalle: alto para cerca, liviano para lejos y para el teléfono.
- Los componentes repetidos se dibujan como una sola geometría instanciada.
- Los archivos se sirven por HTTP, no por el websocket.

### Datos de cada modelo

| Campo | Para qué |
| ----- | -------- |
| Huella y MPN | Saber qué modelo va en cada componente |
| Fuente, licencia y fecha | Auditar y retirar si cambia la licencia |
| STEP original y hash | Reconvertir si cambia el proceso |
| GLB detallado y liviano | Rendimiento |
| Desplazamiento, rotación y escala | Se reutilizan los del `.kicad_pcb` |
| Exacto o aproximado | La interfaz lo indica |
| Validación | Caja del modelo contra la huella, altura contra la hoja de datos, pines sobre los pads, miniatura para revisión humana |

## 4. Primera prueba

El panel ya muestra la CM4 IO en 2D (`src/components/pcbqa/VistaRaspberry.tsx`) con el botón 3D desactivado; este documento es el plan para activarlo. En el PC de ejecución, con la CM4 IO (ver [`prompts/PC-EJECUCION-CM4.md`](prompts/PC-EJECUCION-CM4.md)):

1. Medir qué porcentaje de sus componentes tiene modelo 3D en la biblioteca de KiCad.
2. Exportar la placa con `kicad-cli pcb export glb`, con y sin componentes (`--no-components`). Registrar peso del archivo y tiempo.
3. Exportar las capas en SVG y probar en three.js el método de capas como texturas. Medir cuadros por segundo.
