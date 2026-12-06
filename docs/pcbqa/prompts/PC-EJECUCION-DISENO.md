# Prompt para el PC de ejecución: rutear, verificar y evaluar placas compuestas

Copiar el bloque de abajo, tal cual, en el agente del PC que tiene KiCad 10. Cierra los puntos del diseño autónomo que este PC no puede hacer: abrir las placas compuestas en KiCad, rutear lo pendiente con Freerouting y correr el DRC (pruebas `IFZ-DRC` e `IFZ-GEOM`).

```text
Trabajas en el repo amarupaillan/DRC, carril Motores según AGENTS.md. Antes de tocar nada, lee:
AGENTS.md, tu archivo del tablero, knowledge/diseno/README.md (y lo que enlaza), knowledge/interfaces/verificadores.md
y .agents/skills/disenar-placa/SKILL.md.

Objetivo: comprobar que las placas que compone `pcb disenar` abren en KiCad 10, se terminan de rutear con
Freerouting y pasan el DRC, y medirlas contra la CM4 IO.

Reglas:
- Trabaja en carpetas de salida nuevas, fuera del repo. No modifiques pcbqa/references/.
- No relajes ni excluyas reglas para que algo pase. Un hallazgo se registra y se clasifica.
- Registra en cada resultado: versión de kicad-cli, de Freerouting y de Java, comando exacto, código de salida,
  hashes de entrada y fecha.
- Si falta una herramienta, dime cuál y para qué antes de instalarla.

Paso 0 · Entorno
- `kicad-cli version` = 10.0.8. Node 24+. Python de KiCad (trae pcbnew).
- Freerouting 2.6.0 (https://github.com/freerouting/freerouting/releases) con Java 25.

Paso 1 · Componer en este PC
- `./pcbqa/pcb disenar knowledge/diseno/fichas/cm4io-ida.json ~/diseno/ida`
- `./pcbqa/pcb disenar knowledge/diseno/fichas/cm4-mini.json ~/diseno/mini`
- Guarda los JSON que imprimen. Deben coincidir con knowledge/diseno/casos.md (casos 1 y 2). Si no, detente y reporta.

Paso 2 · Abrir en KiCad 10
- `kicad-cli pcb drc --format json --severity-all --output ~/diseno/ida/drc-sin-rutear.json ~/diseno/ida/cm4io-ida.kicad_pcb`
- Lo mismo con la placa mini. Si KiCad no abre el archivo, guarda el mensaje exacto: es un error del compositor.
- Compara el DRC de la ida y vuelta con el de la CM4 IO original (mismo comando sobre una copia): deben tener los mismos
  hallazgos. Cualquier diferencia es un error del compositor.

Paso 3 · Rutear lo pendiente (solo la mini)
- "<python de KiCad>" plataforma/scripts/rutear_freerouting.py ~/diseno/mini/cm4-mini.kicad_pcb ~/diseno/mini-ruteo \
    --freerouting <ruta>/freerouting-2.6.0.jar --informe ~/diseno/mini/informe.json
- El script bloquea el ruteo de los bloques, quita las redes de plano, rutea, importa, rellena zonas y corre el DRC.
- Si la API de pcbnew de KiCad 10 difiere (ExportSpecctraDSN, ImportSpecctraSES, ZONE_FILLER), corrige el script, anota
  el cambio y vuelve a correr. No cambies la lógica de qué se rutea.

Paso 4 · Verificar y evaluar
- `./pcbqa/pcb verificar-diseno ~/diseno/mini-ruteo/cm4-mini-ruteada.kicad_pcb` (con zonas rellenas V-REF es exacto).
- `./pcbqa/pcb evaluar-diseno cm4io ~/diseno/mini-ruteo/cm4-mini-ruteada.kicad_pcb`
- Lo esperado: conexiones iguales, 0 redes incompletas, V-COSTURA y V-REF pueden fallar en las uniones nuevas.

Paso 5 · Migrar las referencias (prepara mezclar CM4 IO y CM5 IO)
- `kicad-cli pcb upgrade` sobre COPIAS de CM4IOv5.kicad_pcb y CM5IO.kicad_pcb. Corre `pcb extraer-referencia` sobre
  cada copia migrada y compara con knowledge/diseno/referencias/: deben salir los mismos bloques.

Entrega: un resumen en evidencia/diseno-<fecha>.md con la tabla de cada paso (comando, código, resultado), los DRC
clasificados en tres grupos (del compositor, de reglas, del diseño) y los cambios que hiciste al script.
No hagas commit en main: abre una rama y avisa a Base en el tablero.
```
