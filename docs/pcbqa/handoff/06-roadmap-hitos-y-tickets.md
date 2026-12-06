# 06 · Roadmap, hitos y tickets

## 6.1 Objetivo común

> **Cambió el 2026-12-06:** el producto ahora diseña la placa desde la descripción del usuario. El objetivo, los hitos D1 a D5 y los pasos por persona están en [`OBJETIVO-DISENO.md`](../OBJETIVO-DISENO.md). Lo que sigue en este archivo es el bucle de verificación, que pasa a ser una etapa de ese flujo.

Un agente recibe un diseño de hardware, lo mide con motores reales, explica lo que falla, propone variantes, las prueba en copias y compara cada una con métricas medidas. Una persona decide qué entra al diseño.

Cada ticket aporta una pieza de ese bucle. **Si una pieza no sirve para el bucle, no entra al roadmap.**

## 6.2 Problema y premisa (para el equipo)

- Iterar un diseño es caro y lento. Cada vuelta pasa por revisión manual, reglas en otra herramienta y espera a prototipo.
- El conocimiento de ingeniería (reglas, normas, criterios de fabricación, cálculos) puede estar en un sistema que corre herramientas reales, cita fuentes y mide cada propuesta.
- **El valor no es que el agente sepa más que un ingeniero.** Es que el conocimiento se aplica en cada iteración y que cada afirmación queda medida.

### Valor frente a hoy

| Sin la plataforma | Con la plataforma |
|---|---|
| Una persona revisa a mano cada vuelta | El motor revisa en cada vuelta y guarda el resultado |
| La corrección se prueba cuando hay prototipo | La corrección se prueba en una copia antes de fabricar |
| No queda claro si la corrección empeoró otra cosa | La comparación muestra cada hallazgo nuevo o no resuelto |
| El conocimiento vive en la cabeza de quien lo aplicó | El conocimiento queda en la fuente citada y en el registro de cada intento |
| «Cumple» se dice a ojo | Cada prueba dice qué comprobó y qué no |

### Métricas de la demo (pendientes de medir)

No se presentan sin medir:

- Tiempo de una vuelta de revisión: **[medir]** antes y **[medir]** con la plataforma.
- Hallazgos resueltos sin introducir nuevos: **[medir]** sobre la fixture.
- Intentos del agente en el caso con trampa: **[medir]**.

## 6.3 Guion de la demo (un paso, un valor, un límite)

| Paso | Valor | Límite |
|---|---|---|
| 0 · Subir la placa | El sistema toma el archivo sin instalar nada ni preparar reglas | Solo acepta archivos de KiCad 10; lo demás se rechaza con su motivo |
| 1 · Revisión de reglas | El DRC real encuentra la infracción y la explica con el mensaje del motor | Un DRC aprobado no significa que la placa funcione |
| 2 · Corrección en copia | La corrección se prueba antes de tocar el original, y el resultado es medible | La corrección necesita aprobación de Luis antes de aplicarse |
| 3 · Iteración | Si la primera propuesta crea otro problema, el sistema lo detecta y corrige | Máximo tres intentos; si no se resuelve, se entrega el estado a Luis |
| Cierre | Resumen con la evidencia de cada paso | Lo que no se comprobó aparece en la misma pantalla |

Reparto de la demo: Caldera el recorrido y el texto; Hitschfeld que pasos 1 y 2 corran sobre la fixture real; Fiora la fixture con trampa y las cifras medidas; Guayllán que cada paso muestre su límite.

## 6.4 Los 6 principios del bucle (no se rompen)

1. El motor decide el resultado. La IA explica y propone.
2. La revisión original no cambia. Cada variante es una revisión nueva con su hash.
3. Las reglas quedan congeladas por corrida. Cambiarlas cambia el `rulesHash`; eso nunca cuenta como mejora.
4. Una mejora se mide, no se describe. Sin fuente, sale como «no medido».
5. Nada es certificación. Las 🟡 son pre-compliance; las 🔬 se listan como pendientes.
6. Aprobación humana antes de tocar la fuente o gastar.

(Equivalen a RU-1, RU-6, RU-17, RU-24, RU-26 a RU-27 y RU-22 de [01](01-reglas-universales.md).)

## 6.5 El bucle y dónde se construye

| Paso | Qué ocurre | Dónde |
|---|---|---|
| 1. Ver | Cargar y ejecutar comprobaciones reales | Sprint: E2, C2 |
| 2. Explicar | Mostrar el hallazgo con la evidencia | Sprint: F3, A3 |
| 3. Proponer | Propuesta citando el hallazgo | P2-7 |
| 4. Copiar y medir | Aplicar a una copia y volver a medir | IT-2 |
| 5. Medir eficiencia | Área, capas, pistas, vías, márgenes | IT-3, CA-1 a CA-3 |
| 6. Comparar | Estado de hallazgos y delta de métricas | P2-4, IT-4 |
| 7. Decidir | La persona elige | IT-5, IT-6 |

## 6.6 Hitos

| Hito | Qué es | Depende de |
|---|---|---|
| **H0 · Sprint** | Un DRC real de A con un hallazgo explicado, la misma prueba en B y el estado verificado | — |
| **H1 · Primer bucle** | Propuesta aplicada a copia, medida con DRC y comparada con A. Solo estados de hallazgos, sin métricas | P2-7, P2-4 |
| **H2 · Eficiencia** | Cuánto mejora o empeora cada variante en área, capas, pistas, vías y longitud, sin mezclarlo con hallazgos | IT-3, IT-4 |
| **H3 · Cálculos** | Ancho de pista, aislamiento y margen térmico, cada uno con fuente citada | H2 |
| **H4 · Eléctrico y regulatorio** | ERC completo, SPICE con modelos declarados, MTBF con modelo visible, RoHS/REACH desde el BOM | E3, P2-10, BOM |
| **H5 · Multi-objetivo** | El agente genera variantes y presenta las no dominadas. La persona elige. Solo empieza cuando H1 a H3 son estables | H1–H3 |
| **H6 · Mecánica y fabricación** | Fases 3 y 4: encaje con carcasa, paquete de fabricación, cotización | — |
| **H7 · Especializados** | Fase 5 y pruebas 🟡 que requieren herramientas propias. Fuera del camino crítico | — |

## 6.7 Mapa de pruebas: cuándo entra cada una

✅ simulable con motor o cálculo · 🟡 solo pre-compliance · 🔬 requiere laboratorio (solo se lista)

| Prueba | Método | Estado | Hito |
|---|---|---|---|
| DRC | `kicad-cli pcb drc` | ✅ | H0 |
| ERC | `kicad-cli sch erc` | ✅ | H4 |
| DFM | Por definir | ✅ si hay regla fija | H2 |
| IPC-2221 / IPC-2152 (ancho de pista) | Cálculo | ✅ | H3 |
| Distancias (IEC 62368-1) | Tabla de la norma | ✅ | H3 |
| SPICE y secuencia de encendido | ngspice | ✅ | H4 |
| Integridad de señal y potencia | Simulación especializada | 🟡 | H7 |
| EMC emisiones | Heurísticas de layout | 🟡 / 🔬 | H7 |
| EMC inmunidad | Heurísticas de layout | 🟡 / 🔬 | H7 |
| Hipot y UL 94 | Ensayo físico | 🔬 | — |
| Térmico (Tj y derating) | Cálculo con datasheet | ✅ | H3 |
| ASHRAE | Clasificación térmica | 🟡 | H7 |
| Ambiental y mecánico | Ensayo físico | 🔬 | — |
| MTBF | Modelo declarado | ✅ | H4 |
| Fatiga de soldaduras | Ensayo o modelo especializado | 🔬 | — |
| RoHS / REACH | Lista contra BOM | ✅ | H4 |
| CE, FCC, SEC, SUBTEL | Laboratorio y registro | 🔬 | — |

## 6.8 Herramientas abiertas: qué entra y cuándo

| Herramienta | Uso | Decisión | Ola |
|---|---|---|---|
| kicad-cli DRC | Revisión de reglas | **Adoptar ahora** (E2) | 0 |
| kicad-cli ERC | Esquema | Adoptar en H4; probar con esquema jerárquico antes | 0 |
| KiBot | Fabricación, BOM, preflight | Evaluar en H6. Requiere entorno Linux en Windows | 2 |
| Cálculo propio IPC-2152 | Ancho de pista | Implementar con cita (CA-1). Validar contra casos conocidos | 0 |
| Tabla propia | Aislamiento | Con cita (CA-2) | 0 |
| Cálculo con datasheet | Térmico simple | Adoptar primero (CA-3) | 0 |
| ElmerFEM | Térmico por elementos finitos | Diferir a H7; solo si CA-3 no alcanza | 4 |
| OpenFOAM | Térmico CFD | Diferir; sin caso que lo justifique | — |
| ngspice | SPICE | Adoptar en H4 (P2-10). Licencia BSD-3-Clause verificada | 1 |
| Xyce | SPICE alternativo | No adoptar por ahora; ngspice cubre el caso | — |
| openEMS + gerber2ems | EMC y SI | Diferir a H7, solo pre-compliance | 4 |
| Verilator y Yosys | Simulación digital | Fase 5 | 5 |
| IfcOpenShell | BIM | Fase 5 | 5 |
| FreeCAD sin interfaz (`freecadcmd`) | CAD mecánico, STEP, plano | Revisar al empezar Fase 3 | 3 |

Reglas de integración:

- **Un procesos separado por motor**, no librerías enlazadas. Así no se hereda la licencia de cada herramienta (muchas son GPL). Revisar con asesoría legal antes de distribuir binarios.
- **No se integra una herramienta de la siguiente ola** hasta que la anterior tenga su caso de prueba en `evals` o en las pruebas del adaptador.
- **Cada motor nuevo** exige ampliar `checkType` en el contrato (RU-34).
- Licencias marcadas «verificar» en `ARQUITECTURA-TESTS.md` deben confirmarse en el repo de cada herramienta antes de integrar.
- `kicad-cli`: los parámetros exactos de cada subcomando se confirman con `kicad-cli <subcomando> <acción> -h` antes de fijarlos en el adaptador.

## 6.9 Tickets del sprint (estado al corte)

Dueños según `linear-plan.md`. Estado según `backlog.md`.

| Ticket | Dueño | Prioridad | Hora objetivo | Depende de | Estado al corte |
|---|---|---|---|---|---|
| **C1** Repo, entorno local, contrato, arranque | Caldera | P0 | T+1 | — | **Hecho** (`main`) |
| **E1** Ejecutor local de `kicad-cli` | Hitschfeld | P0 | T+2 | C1 | En curso |
| **E2** DRC por API, normalizado | Hitschfeld | P0 | T+5 | E1 | En curso |
| **E3** ERC del esquema | Hitschfeld | P1 | Después de C2 | C2 | Bloqueado |
| **A1** Diseño de cuatro vistas | Guayllán | P0 | T+2 | C1 | Hecho o en curso (sin confirmar) |
| **A2** Panel integrado en T3 | Guayllán | P0 | T+5 | C1 | En curso |
| **A3** Flujo de demo usable | Guayllán | P0 | T+10 | C2 | Bloqueado |
| **F1** Requisitos y rúbrica | Fiora | P0 | T+2 | — | Pendiente |
| **F2** Fixture A/B con evidencia | Fiora | P0 | T+4 | Coordina con E1 | En curso |
| **F3** Validación y afirmaciones | Fiora | P0 | T+10 | C2 | Bloqueado |
| **C2** Carga → análisis → hallazgo → B → comparación | Caldera | P0 | T+7 | E2, F2, A2 | Bloqueado |
| **C3** Congelar alcance, humo, guion, respaldo | Caldera | P0 | T+12 / T+14 | C2, A3, F3 | Bloqueado |
| **C4** Herramientas MCP para el chat | Caldera | P1 | — | E2 | Bloqueado |

### Criterios de aceptación clave

- **C1:** los otros tres pueden empezar con un ejemplo de JSON aunque el motor no esté listo.
- **E1:** se genera un JSON real en CLI. Incluye `.kicad_pcb` y conserva `.kicad_pro` y `.kicad_dru` si existen. `GET /api/pcbqa/health`.
- **E2:** 0 = sin infracciones reportadas; 5 = infracciones, no error; fallo, timeout o reporte ausente van como error de herramienta y **nunca como aprobado**.
- **A1:** cada vista muestra qué ocurrió, dónde, la evidencia, la sugerencia y qué no se comprobó.
- **A2:** la interfaz funciona con los datos de ejemplo, marca los datos de prueba como tales, y cambia a la API real cuando esté lista.
- **A3:** el flujo se recorre de punta a punta sin ayuda. La vista de placa en SVG es P1; el visor 3D no bloquea.
- **F1:** la rúbrica prohíbe inventar tolerancias, sugerir saltarse reglas e inferir que la placa funciona.
- **F2:** A tiene infracción reproducible; B la corrige sin ocultarla ni relajar la regla.
- **F3:** queda documentado qué afirmaciones se pueden usar ante el jurado y cuáles requieren simulación o prueba física. Probar archivo inválido y caso sin esquema.
- **C2:** una ejecución completa desde el panel guarda las dos revisiones y sus reportes.
- **C3:** a T+14, entrega hecha y estados cerrados con links.
- **C4:** en un hilo del chat, el agente lista corridas, explica el hallazgo de A citando el mensaje del motor y el puntero, y compara A → B. La explicación queda en el chat, separada del resultado de la herramienta.

### Dependencias

```
C1 ─┬─> E1 ──> E2 ─┐
    ├─> A2 ────────┼─> C2 ─┬─> A3 ─┐
    └─> (A1, F1)   │       ├─> F3 ─┼─> C3
        F2 ────────┘       └─> E3  │
        (F2 coordina con E1)       ┘
```

### Fase 2 (producto PCB) — tickets

| Ticket | Dueño | Entregable | Aceptación |
|---|---|---|---|
| P2-1 | Hitschfeld | Project y Revision como registros propios, con revisión de origen | Revisión nueva ligada a su origen; historial con `boardHash` y `rulesHash` |
| P2-2 | Guayllán | Visor de placa (SVG de la misma revisión) con ubicación del hallazgo | Marcador en coordenadas del reporte; mismo `boardHash` |
| P2-3 | Guayllán | Diferencias antes/después: geometría y hallazgos | Se ve qué cambió junto al estado de cada hallazgo |
| P2-4 | Caldera | Un hallazgo se marca corregido solo si B no trae `new` bajo las mismas reglas | Corrección que introduce un hallazgo nuevo no se muestra como resuelta |
| P2-5 | Hitschfeld | Reglas por proyecto guardadas y reutilizadas | Mismo `rulesHash` sin volver a subir |
| P2-6 | Guayllán | Exportación de informe (HTML o PDF) | Se puede rastrear al reporte original por hash |
| P2-7 | Caldera | ChangeProposal: propuesta aplicada en copia | Original sin cambio; nueva revisión medida; nada se aplica sin aprobación |
| P2-8 | Hitschfeld | Aislamiento de red del ejecutor | Corrida sin red; DRC de la fixture con mismo resultado |
| P2-9 | Hitschfeld | ERC con esquema completo | Sin esquema → «no ejecutada»; con esquema, reporte real |
| P2-10 | Fiora | Simulación ngspice solo con modelos compatibles | Sin modelos → «no ejecutada»; nunca desde un DRC |
| P2-11 | Fiora | Prueba de la puerta de salida desde clon limpio | Dos correctos y tres negativos, con un comando |

### Fases 3 a 5 (resumen)

- **Fase 3 · Diseño y mecánica:** especificación desde requisitos (P3-1), FreeCAD sin interfaz (P3-2), cambios de placa desde chat (P3-3), encaje con carcasa (P3-4), visor 3D y de planos (P3-5). Puerta: un cambio pedido en el chat actualiza el artefacto editable, vuelve a probar y deja trazabilidad. **Un render por sí solo no pasa.**
- **Fase 4 · Fabricación y cotización:** paquete de fabricación con `kicad-cli` (P4-1), quote con tres estados (P4-2), camino manual (P4-3), integración con proveedor con aprobación humana (P4-4). Puerta: estimación y cotización en modo de prueba. **Nunca se simula un cobro exitoso.**
- **Fase 5 · Especializados:** simulación digital (P5-1) y BIM (P5-2). Fuera del camino crítico. Nunca se declara listo para fabricar o construir por pasar pruebas.

## 6.10 Tickets nuevos del roadmap (IT, CA, PC)

| Ticket | Dueño | Entrega | Aceptación |
|---|---|---|---|
| **IT-1** Variantes como revisiones con origen | Caldera | Variante = revisión nueva ligada a su origen, con hash y `rulesHash` | Revisión original conserva su hash |
| **IT-2** Ciclo propuesta → copia → DRC → comparación | Caldera | Aplica propuesta a copia, ejecuta DRC, guarda resultado. Límite de 3 intentos | Tras 3 propuestas, registro de cada intento con motivo y resultado; ninguno toca el original |
| **IT-3** Extractor de métricas | Hitschfeld | Área, capas, pistas, vías, longitud, hallazgos por tipo | Cada valor con fuente; si no se mide, «no medido», nunca cero |
| **IT-4** Delta de métricas entre revisiones | Caldera | Cambio de cada métrica junto al estado de hallazgos | Si una métrica empeora, aparece aunque los hallazgos mejoren |
| **IT-5** Historial de variantes en el panel | Guayllán | Tabla de variantes con métricas, estado y enlace a reporte | Se puede abrir cualquier variante y ver su origen y sus reglas |
| **IT-6** Regla de decisión | Caldera | Variante «candidata» solo con `rulesHash` igual, sin `new`, sin métricas que empeoren sin declararlo | Variante que mejora solo por exclusión nunca es candidata |
| **CA-1** Ancho de pista IPC-2152 | Hitschfeld (spec: Fiora) | Cálculo con corriente, temperatura, cobre, capa; cada parámetro con fuente | Fórmula y constantes citadas. Datos incompletos → `not_executed` |
| **CA-2** Aislamiento IEC 62368-1 | Hitschfeld (spec: Fiora) | Separación real vs tabla de la norma por tensión de red | Solo cuando el DRC no cubre la regla; sin declarar cumplimiento total |
| **CA-3** Margen térmico por componente | Fiora | Tj y reducción de carga con datasheet | Cada entrada cita página. Sin datos → `not_executed` |
| **CA-4** MTBF con modelo declarado | Fiora | Modelo, tasa de fallas y supuestos visibles | El número solo no se presenta |
| **CA-5** RoHS y REACH desde BOM | Fiora | Cada componente contra lista de sustancias, con versión | Sin datos → «no verificado» |
| **PC-1** Etiqueta de estado por prueba | Guayllán | ✅ / 🟡 / 🔬 y alcance en cada prueba del informe | Ninguna 🟡 o 🔬 sin etiqueta |

### Quién hace qué ahora (según `ROADMAP.md`)

| Persona | Foco inmediato | Después |
|---|---|---|
| Caldera | C1 hecho; C2 cuando E2, F2 y A2 estén listos | IT-1, IT-2, IT-4, IT-6 |
| Hitschfeld | E1 y E2 | IT-3, CA-1, CA-2 |
| Guayllán | A1 y A2 | IT-5, PC-1 |
| Fiora | F2 y F1 | Especificaciones CA-1 a CA-5 |

## 6.11 Evaluación de la IA (resumen)

Detalle en [04 §4.4](04-procesos-de-testeo.md#44-evals-de-la-ia). Dueño de los casos: Fiora. Dueño del bucle y las herramientas: Caldera. Visibilidad en el panel: Guayllán.
