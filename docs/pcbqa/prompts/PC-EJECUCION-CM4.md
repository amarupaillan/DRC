# Prompt para el PC de ejecución: línea base de la CM4 IO

Copiar el bloque de abajo, tal cual, en el agente del PC que tiene KiCad. Ejecuta las pruebas `IFZ-LINEA` e `IFZ-DRC` y la primera medición 3D de [`BIBLIOTECA-3D.md`](../BIBLIOTECA-3D.md).

```text
Trabajas en el repo amarupaillan/DRC, en tu carril según AGENTS.md (este trabajo es del carril Motores). Antes de tocar nada, lee:
AGENTS.md, tu archivo del tablero, README.md, .agents/skills/verificar-placa/SKILL.md, knowledge/interfaces/README.md (y lo que enlaza),
docs/pcbqa/CONTRACT.md y docs/pcbqa/BIBLIOTECA-3D.md.

Objetivo: medir la línea base de la placa Raspberry Pi CM4 IO (diseño probado en hardware), extraer de ella los datos
que faltan en knowledge/interfaces/, probar la plantilla de reglas por interfaz y medir la exportación 3D.

Reglas:
- Nunca modifiques el proyecto original. Trabaja en copias, en carpetas de salida nuevas y fuera de la carpeta del proyecto.
- No corrijas hallazgos de la línea base: se registran y se clasifican.
- No relajes ni excluyas reglas para que algo pase.
- Guarda los archivos CAD de Raspberry Pi FUERA del repo hasta confirmar que su licencia permite copiarlos. En el repo solo van
  resúmenes JSON y Markdown de evidencia.
- Registra en cada resultado: versión de KiCad CLI, comando exacto, código de salida, hashes de entradas y fecha.
- Si falta una herramienta, dime cuál y para qué antes de instalarla.

Paso 0 · Entorno
- `kicad-cli version` debe ser 10.0.8. Node 24+ y Python 3 disponibles.
- Si las bibliotecas de KiCad no están en la ruta por defecto, define KICAD_CLI, KICAD10_SYMBOL_DIR y KICAD10_FOOTPRINT_DIR.
- Calibra el motor: `python3 -B knowledge/kicad/verificar.py` debe reproducir los resultados de referencia. Si no, detente y reporta.

Paso 1 · Obtener la CM4 IO
- Si no está en este PC, descarga el zip «CM4IO-KiCAD» de https://pip.raspberrypi.com/categories/1098-design-files
  (opcional: CM4IOUSB3-KiCAD y el de CM5 IO) en ~/hw-ref/cm4io/original/.
- Registra URL, fecha, sha256 del zip y el texto de su archivo de licencia.
- Está hecha en KiCad 5.99: no la abras ni la guardes en el original.

Paso 2 · Línea base (prueba IFZ-LINEA)
- Corre `./pcbqa/pcb verificar ~/hw-ref/cm4io/copia-a/<proyecto>.kicad_pro ~/hw-ref/cm4io/evidencia-base-01`.
- Si el formato antiguo impide la corrida, migra OTRA copia a KiCad 10 (revisa `kicad-cli pcb upgrade -h` y
  `kicad-cli sch upgrade -h`; si no existen, dime cómo propones migrar) y repite en evidencia-base-02. Conserva ambos resultados.
- Lee verificacion.json y los reportes originales. Clasifica los hallazgos por código y separa tres grupos:
  causados por la migración o las bibliotecas, de reglas del proyecto, y posibles problemas reales de diseño.
- Interpreta los códigos de salida 0/1/2/3 como indica la skill verificar-placa.

Paso 3 · Extraer datos para knowledge/interfaces/
- Apilado completo (capas, espesores, material) → pcbqa/evidence/cm4io/apilado.json.
- Clases de red, anchos y separaciones de pares del proyecto.
- Por cada par diferencial de HDMI, USB, Ethernet, PCIe y MIPI: largo de P y N, desfase dentro del par, vías por miembro
  y capa. Escribe en tu carril (src/server/) un lector pequeño del .kicad_pcb que lo mida.
- Compara cada par con los límites de knowledge/interfaces/interfaces.json y guarda la tabla en
  pcbqa/evidence/cm4io/pares.json. Si la CM4 IO no cumple un límite, es un dato valioso: anótalo, no lo ocultes.
- Para los bloques de referencia: lista en pcbqa/evidence/cm4io/bloques.json las piezas de cada bloque (HDMI, Ethernet, USB, PCIe, MIPI, microSD) con
  referencia, valor y huella.

Paso 4 · Plantilla de reglas (prueba IFZ-DRC)
- En otra copia, asigna las redes a las clases USB2, HDMI, ETH, PCIE y MIPI y carga
  knowledge/interfaces/plantillas/interfaces.kicad_dru.
- Corre el DRC con el comando fijo de docs/pcbqa/CONTRACT.md. Anota cada regla que KiCad 10 rechace y corrige la sintaxis
  (en especial `skew ... (within_diff_pairs)` y `via_count`). Guarda la versión que funciona en pcbqa/evidence/cm4io/interfaces.kicad_dru.
- Haz una variante A con un par HDMI desigualado a propósito y comprueba que solo A produce el hallazgo.

Paso 5 · Exportación 3D
- Cuenta cuántos componentes de la CM4 IO tienen modelo 3D que se resuelve en la biblioteca de KiCad y lista los que no.
- Exporta `kicad-cli pcb export glb` con componentes y otra vez con --no-components (revisa las opciones con -h).
  Registra peso de cada archivo y tiempo.
- Exporta las capas F.Cu, B.Cu, F.Mask, B.Mask, F.Silkscreen y Edge.Cuts en SVG.
- Guarda el resumen en pcbqa/evidence/cm4io/3d.json.

Paso 6 · Entrega
- Commits chicos, solo de tus rutas (git add <rutas>, nunca git add -A). No hagas push ni fusiones: Base integra.
- En tu archivo del tablero: «Hecho» con comandos y salidas, y en «Pido» a Base que actualice knowledge/interfaces/ (apilado.md,
  bloques.md, plantilla corregida) y el estado de IFZ-LINEA e IFZ-DRC en los catálogos, con la evidencia como respaldo.
- Respóndeme con: hallazgos de la línea base por grupo, tabla de pares contra límites, reglas de la plantilla que
  funcionaron y las que no, cobertura 3D y pesos, y lo que quedó bloqueado con su motivo.
```

## Qué esperar

- **Hallazgos en una placa que funciona.** Es normal que una placa diseñada en KiCad 5.99 dé hallazgos en KiCad 10 por bibliotecas o reglas nuevas. La línea base sirve justamente para separarlos de los problemas reales.
- **La infraestructura ya existe.** `./pcbqa/pcb verificar` corre ERC, DRC y paridad sobre cualquier proyecto KiCad, copia los archivos y registra hashes. Lo que falta es el lector que mide pares (paso 3), que el agente escribe en esta corrida.
- **Carriles.** El prompt sigue `AGENTS.md`: la evidencia va en `pcbqa/evidence/cm4io/` (carril Motores) y los cambios en `knowledge/` y `docs/` los integra Base.
