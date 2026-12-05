# DRC · banco de reglas para placas

Prueba un diseño de KiCad (`.kicad_pcb`) contra capas de reglas, regla por regla, y arma el paquete de contexto para el modelo.

```
npm install
npm run dev        # http://localhost:5173  ·  agrega ?demo para abrir el ejemplo y correrlo
npm test           # motor, lector de KiCad e intérprete
npm run build
```

## Las tres áreas

| Área | Qué hace | Código |
|---|---|---|
| 01 Reglas | Cada archivo subido es una capa. Se activa, desactiva o quita. | `src/lib/rules.ts` |
| 02 Prueba | Dibuja la placa y ejecuta el plan paso a paso. Cada hallazgo tiene medida y posición. | `src/lib/kicad.ts`, `src/lib/engine.ts` |
| 03 Contexto y entrenamiento | Corrección por hallazgo, veredicto del usuario, contexto de la placa y exportación. | `src/lib/solutions.ts`, `src/lib/bundle.ts` |

**Quién mide:** el motor (`engine.ts`), con geometría exacta. El modelo traduce reglas de texto a chequeos y propone soluciones; no decide si una regla pasa.

## Formato de una capa de reglas

`.json` — el formato completo:

```json
{
  "name": "Fabricación · clase estándar",
  "author": "quien la sube",
  "rules": [
    { "title": "Ancho mínimo de pista", "text": "Texto original de la regla",
      "severity": "error", "check": { "type": "track_width", "min": 0.127, "nets": "GND|+*V", "layers": ["F.Cu"] } },
    { "text": "Regla solo en texto: la interpreta la heurística o el modelo" }
  ]
}
```

Tipos de chequeo: `track_width`, `clearance`, `via_drill`, `via_diameter`, `annular_ring`, `hole_size`, `hole_to_hole`, `edge_clearance`, `layer_count`. Valores en mm (`"8mil"` y `"0.2mm"` también valen). `nets` acepta `*` y alternativas con `|`.

También se aceptan `.kicad_dru` (reglas personalizadas de KiCad; solo condiciones `A.NetName == '…'`) y `.md` / `.txt` con una regla por línea.

Una regla sin chequeo queda **PEND**: no se ejecuta y no cuenta como aprobada.

## Contrato del modelo

La URL se configura en el área 03. Dos rutas, JSON por POST:

```
POST {url}/interpret   { "text": "regla en lenguaje natural", "board": { resumen de la placa } | null }
                    →  { "check": { "type": "...", "min": 0.2, ... } | null, "note": "opcional" }

POST {url}/solve       { "finding": {...}, "rule": {...}, "base_solution": "...",
                         "user_context": { "boardType", "fabricator", "notes" }, "board": {...} }
                    →  { "solution": "texto" }
```

El `check` que devuelve `/interpret` se valida con `normalizeCheck`; si no es válido, la regla sigue pendiente. El servicio debe permitir CORS desde el origen de la app.

El paquete exportado (`schema: drc-contexto/1`) trae reglas con su interpretación, resumen de la placa, pasos, hallazgos, corrección base, propuesta del modelo y veredicto.

## Límites conocidos

- El lector de `.kicad_pcb` está probado solo contra `public/samples/demo.kicad_pcb`, que es sintética (la genera `scripts/gen-demo.mjs`). Falta probarlo con placas reales exportadas de KiCad.
- Las zonas de cobre se dibujan pero no entran en el chequeo de separación.
- Los pads `roundrect` y `custom` se miden por su caja exterior (conservador).
- No hay perfiles ni almacenamiento: las capas viven en la sesión del navegador.
- El cliente de `/interpret` y `/solve` no se ha probado contra un servicio real.
