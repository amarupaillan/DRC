# Edición aprobada, solo sobre una copia

Una edición es una revisión nueva con su propio hash (RU-6). El archivo original no se abre para escritura en ningún paso. Nada se aplica sin aprobación de una persona (RU-22) y ninguna operación puede tocar reglas (RU-23).

## Qué se puede editar hoy

| Operación | Argumentos | Efecto en el archivo |
|---|---|---|
| `set_track_width` | `uuid`, `width` (mm, entre 0 y 50) | Cambia el valor de `(width …)` de un segmento o arco. |
| `move_track` | `uuid`, `dx`, `dy` (mm, hasta 1000) | Suma el desplazamiento a `start`, `end` (y `mid` en arcos). |
| `move_footprint` | `reference` o `uuid`, `dx`, `dy` | Suma el desplazamiento a `(at x y)` de la huella. Los pads se mueven con ella porque son relativos. |
| `set_footprint_value` | `reference` o `uuid`, `value` | Cambia el campo Value de la huella. |

Solo placas `.kicad_pcb` (KiCad 5 a 10). El cambio se hace sobre el texto: se reemplazan únicamente los caracteres del valor y todo lo demás queda byte a byte igual.

**No se puede editar:** esquemáticos, proyecto, reglas personalizadas, artefactos de fabricación ni reportes. Tampoco agregar o quitar objetos, cambiar redes, capas, zonas o stackup. Una operación cuyo nombre toque reglas, severidades, exclusiones, clases de red o `design_settings` se rechaza con `rule_change_forbidden`.

## Flujo

```sh
S=.agents/skills/pcb-file-interpreter
pcbfi() { python3 -I -B "$S/scripts/pcbfi.py" "$@"; }

# 1. Proponer. ops.json es una lista de operaciones; cites.json cita el hallazgo que motiva el cambio.
pcbfi edit propose --board demo.kicad_pcb --ops ops.json --cites cites.json \
       --reason "Corregir track_width de /violations/0" --out plan.json

# 2. Una persona revisa plan.json y completa "approval":
#    {"approvedBy": "<quién>", "approvedAt": "<cuándo>", "planHash": "<planHashToApprove>"}

# 3. Aplicar en una carpeta nueva.
pcbfi edit apply --plan plan.json --board demo.kicad_pcb --project demo.kicad_pro --out-dir revision-B/
```

El plan (`pcbfi.editplan.v1`, [esquema](../schema/edit-plan.v1.schema.json)) queda ligado al sha256 de la placa y a las operaciones exactas. `planHash` es el sha256 del plan sin el campo `approval`: si alguien cambia una operación después de aprobar, la aprobación deja de valer.

`edit apply`, en este orden:

1. Valida las operaciones y la aprobación, y compara el sha256 de la placa con el del plan.
2. Lee el original, aplica los reemplazos en memoria y comprueba que la copia se puede volver a leer.
3. Escribe la copia en `--out-dir`, que no puede ser la carpeta del original, junto con una copia del proyecto y de las reglas.
4. Calcula el diff semántico y geométrico entre original y copia.
5. Calcula `rulesHash` de ambos. Debe ser igual.
6. Ejecuta el DRC del original y de la copia con el mismo vector y las mismas reglas, y los compara (A → B).
7. Reexporta la fabricación desde la copia (`fab/`), la vuelve a interpretar y la compara, archivo por archivo, con la exportación del original.
8. Vuelve a calcular el sha256 del original y lo deja en el reporte.

La copia conserva el proyecto y las reglas del mismo nombre base que la placa cuando se encuentran junto al original. Para indicar otras fuentes, pásalas explícitamente. La CLI devuelve código 2 si la validación queda incompleta y registra `validationComplete: false`. Con `--no-engine` se omiten los pasos 6 y 7, y el reporte dice `not_executed` en vez de un resultado.

## Rechazos

`edit` devuelve código 3 y no escribe nada.

| Código | Motivo |
|---|---|
| `not_approved` | Falta `approval`, `approvedBy` o `approvedAt`. |
| `approval_mismatch` | `planHash` no corresponde al plan: se aprobó otra versión. |
| `original_changed` | El sha256 de la placa no es el del plan. |
| `rule_change_forbidden` | La operación toca reglas o exclusiones. |
| `operation_not_allowed` | Operación fuera de la lista. |
| `bad_argument`, `empty_plan`, `bad_plan` | Argumentos inválidos. |
| `target_not_found`, `target_malformed` | El objeto no existe o no tiene el campo. |
| `overlapping_edits` | Dos operaciones modifican el mismo texto. |
| `output_exists` | La carpeta de revisión ya existe. |
| `would_overwrite_original` | La carpeta de salida es la del original. |
| `edited_copy_unparseable` | La copia editada no se puede leer; no se escribe. |

## Qué trae `edit-report.json`

| Campo | Contenido |
|---|---|
| `original` | Nombre, `sha256Before`, `sha256After` y `unchanged`. |
| `copy` | Nombre y sha256 de la revisión nueva. |
| `textEdits` | Cada reemplazo: desplazamiento, texto anterior y nuevo. |
| `diff.semantic` | Huellas agregadas, quitadas o con campos cambiados; redes; capas; stackup; ajustes de placa; taladros; diferencias de conteo. |
| `diff.geometric` | Huellas movidas (dx, dy, rotación, distancia), pistas con ancho, capa, red o extremos cambiados, vías, contorno y diferencia de longitud por red. |
| `rulesHash` | Del original y de la copia, y si coinciden. |
| `drc` | Resultado, motor, versión, resumen y hash de cada reporte. Los originales del motor quedan en `drc-original.json` y `drc-copy.json` dentro de la revisión. |
| `comparison` | Estados A → B. Solo `resolved` cuenta como corregido y se lee junto a `new`. |
| `reexport` | Archivos exportados desde la copia con su sha256, su revalidación (todos legibles, capas, faltantes) y `fabricationDiff`. |
| `requiresHumanDecision` | Aplicar la copia al diseño original requiere otra aprobación. Este comando nunca lo hace. |

`fabricationDiff` compara las dos exportaciones ignorando las líneas de fecha. No reconstruye el cobre: dice qué archivos cambiaron y, en Gerber, qué aperturas aparecieron o desaparecieron.

## Ejemplo ejecutado

[`evidence/edit-demo-led-A/`](../evidence/edit-demo-led-A/) tiene las operaciones, el plan propuesto, el plan aprobado y el reporte de esta corrida sobre `fixtures/kicad/demo-led/A`:

| Qué | Resultado |
|---|---|
| Operación | `set_track_width` de la pista LED_A a 0,25 mm |
| Texto cambiado | 4 caracteres: `0.15` → `0.25` |
| Original | mismo sha256 antes y después |
| Copia | idéntica byte a byte a `fixtures/kicad/demo-led/B/demo.kicad_pcb` |
| Diff | semántico vacío; geométrico: ancho de una pista de 0,15 a 0,25 mm |
| `rulesHash` | igual en original y copia |
| DRC | original `findings` (1 `track_width`); copia `no_findings` |
| Comparación | 1 `resolved`, 0 `new` |
| Fabricación | cambian `board-F_Cu.gtl` (desaparece la apertura `C,0.150000`) y `board-job.gbrjob` (`MinLineWidth` 0,15 → 0,25); 13 archivos sin cambios |

La aprobación de ese plan la puso la herramienta de evidencia y el archivo lo dice. Sirve para ejercitar el flujo, no representa la decisión de una persona.

Otra prueba aplica una edición que empeora la placa (separa la pista de sus pads): el motor reporta hallazgos `new`, el `track_width` queda `moved` y nada aparece como `resolved`.
