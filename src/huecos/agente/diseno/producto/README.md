# Diseño desde una idea: constructores ejecutables

## Flujo disponible

`/pcbqa/crear` → idea → entrevista con VibeProxy (`gpt-6.1-sol`, `high`) → plan con fuentes, componentes e hipótesis → aprobación humana → proyecto KiCad → geometría 2D → ruteo en hija → DRC / ERC / paridad / comprobación estática → revisión de resultados con el agente.

**Preparar primer diseño** permite revisar un candidato sin completar todas las decisiones opcionales. No equivale a haber confirmado esos datos. La aceptación del plan es el paso explícito antes de construir. Las medidas, carga y tensiones no se exigen al usuario para las recetas de producto: sus decisiones eléctricas están documentadas en el catálogo y sus límites permanecen visibles.

Las conversaciones anteriores que quedaron bloqueadas pueden usar **Actualizar plan con los constructores disponibles**. El plan antiguo no se aplica con fuentes o capacidades distintas: se vuelve a calcular y requiere nueva aprobación.

## Capacidades reales

| Constructor | CAD producido | Alcance |
| --- | --- | --- |
| `gps-usb` | Esquema y portadora de XIAO ESP32C3 + SAM-M8Q-0-10 con antena integrada, desacoplo, planos GND, área sin pistas bajo GNSS | Prototipo USB con UART cruzada; hardware para consulta cercana. Firmware, recepción RF y aplicación pendientes. |
| `temperatura-usb` | Esquema y PCB de XIAO + TMP36GT9Z; desacoplo y salida lógica opcional para una interfaz externa | Medición analógica y salida de control de baja tensión. No controla directamente cargas ni red. |
| `cm4io` / `cm5io` | PCB, proyecto, reglas e informe mediante el compositor existente de `plataforma/src/diseno/` | Una fuente por placa. Sin esquema por composición, ni ruteo automático de pares rápidos. |
| Divisor DC | Se conserva el laboratorio anterior | Es una familia independiente. No sustituye a un GPS ni a un termostato. |

Las recetas de producto no implementan batería, cargador, pantalla, microSD, enlace celular ni variantes arbitrarias de conectores. Un requisito incompatible deja el plan bloqueado con su dependencia concreta. No es un diseñador universal ni un resultado listo para fabricar.

## Fuentes y conocimiento

- `src/huecos/contexto/catalogo-productos.json`: pines y fuentes primarias, separados de propuestas de ingeniería.
- `src/huecos/contexto/conocimiento-diseno.ts`: paquete del hueco 5, catálogo ejecutable, bloques CM4/CM5 y recuperación acotada de Markdown nuevo bajo `knowledge/`.
- `src/huecos/contexto/evidencia-producto.ts`: devuelve estados y hallazgos normalizados con mensaje exacto, código y puntero. El agente no abre CAD ni reportes originales.
- El hash de la fuente del constructor incluye su implementación. Un cambio exige preparar y revisar otro plan.

Las huellas proceden de KiCad 10 y se distribuyen dentro del proyecto con atribución y hash de origen. La huella XIAO utiliza los contactos castellados 1–14; los contactos inferiores de servicio y batería no se utilizan. Las redes de esquema y PCB provienen de la misma topología; los pines sin uso llevan nombres de red que KiCad puede contrastar en paridad.

## Ejecución local

El servidor llama herramientas fijas, sin shell ni código generado por el modelo, con entorno acotado y límites de tiempo/salida. Cada operación guarda `proceso-<nombre>.json`, stdout y stderr. Estos nombres no colisionan con los reportes originales del motor.

- Node 24+ (`PCBQA_NODE`, o el Node del servidor).
- KiCad 10 y sus bibliotecas (`PCBQA_KICAD_CLI` según el adaptador existente).
- Python de KiCad con `pcbnew`: `PCBQA_KICAD_PYTHON`; ruta macOS detectada por defecto. El puente abre y normaliza el CAD antes de congelar sus hashes.
- Freerouting **2.6.0**: `~/.cache/drc-freerouting/freerouting-2.6.0.jar`, SHA256 `a2929fe37767a71d119f52ac99a1615a9aa2b0538742fa514ddafd72a7785729`.
- Java **25**: `PCBQA_JAVA` o `/usr/bin/java`. El adaptador comprueba la versión y desactiva GUI, servidor API y telemetría con `--usage_and_diagnostic_data.disable_analytics=true`.

No se descarga software ni se sube CAD durante una petición. En otra máquina deben prepararse esas dependencias. El ruteo crea una hija con su `origen.json`; la base y sus hashes permanecen intactos. No se presenta un cambio de `rulesHash` como mejora.

## Reportes y límites

El DRC usa el ejecutor y contrato existentes y queda visible en el panel de corridas. ERC y paridad operan sobre copias con esquema y bibliotecas. Las comprobaciones ausentes dicen `not_executed`. La comprobación eléctrica de estas recetas es estática: rangos nominales y topología. No ejecuta SPICE ni afirma comportamiento bajo carga. Markov no sustituye un ensayo físico o un modelo eléctrico.

El ZIP contiene PCB, esquema cuando existe, proyecto, tablas, bibliotecas locales, BOM, topología y atribución. El manifiesto y los reportes se descargan por separado con claves fijas del servidor.

La corrida local de desarrollo está en `.pcbqa-state/desarrollo-producto/resultado-servicio.json`. Sus datos están rotulados `isSampleData: true`. Produjo el proyecto GPS, su hija ruteada y resultados reales de KiCad; no registra aprobación de producto. DRC y ERC conservaron avisos de bibliotecas. KiCad 10 tiene un reporte upstream sobre este comportamiento: https://gitlab.com/kicad/code/kicad/-/issues/23222 . No se excluyeron esas comprobaciones.

Se ejecutaron los cuatro controles exigidos por AGENTS.md: `npm test` (79 tests pasaron, uno de integración optativa omitido), `npm run typecheck`, `npm run lint` y `npm run build`, todos con código 0. Los logs están en `.pcbqa-state/desarrollo-producto/`. La ruta y la API del producto respondieron HTTP 200 con la app local. La revisión manual de la interacción en navegador continúa pendiente; no se afirma que se haya realizado.

## Cómo extender

1. Registrar componente exacto, pines, huella y fuentes en el catálogo del carril correspondiente. Una entrada de documentación no se marca construible por sí sola.
2. Implementar un constructor o adaptador de composición con topología y límites verificables; añadir su ficha al contrato interno `construccion.ts`. El modelo nunca entrega scripts para ejecutar.
3. Incluir la nueva capacidad en el paquete del hueco 5 y en el plan, con restricciones y pruebas pendientes.
4. Construir una revisión aislada con aprobación y recoger evidencia de KiCad. Solo entonces anunciar esa capacidad.
5. Pedir a Base cualquier cambio de contrato compartido o dependencia. No modificar rutas ajenas.
