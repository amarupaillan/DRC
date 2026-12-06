# Roadmap PCB QA: el bucle de mejora

Este documento es el mapa para el equipo. El detalle de cada ticket del sprint está en [`linear-plan.md`](linear-plan.md), y el estado vivo y las fases de producto en [`docs/backlog.md`](../backlog.md). Aquí se explica por qué existe cada pieza y en qué orden se construye.

## Objetivo común

**Cambió el 2026-12-06:** el producto ahora diseña la placa a partir de lo que describe el usuario. Ver [`OBJETIVO-DISENO.md`](OBJETIVO-DISENO.md), que agrega los hitos D1 a D5 y los pasos de cada persona.

Este documento sigue siendo el plan del bucle de verificación y mejora, que pasa a ser las etapas 7 a 9 de ese flujo: un agente mide la placa con motores reales, explica lo que falla, propone variantes, las prueba en copias y compara cada una con métricas medidas. Una persona decide qué entra al diseño.

## Reglas que nadie rompe

1. **El motor decide el resultado.** La IA explica y propone; nunca declara que una placa pasa.
2. **La revisión original no cambia.** Cada variante es una revisión nueva con su propio hash.
3. **Las reglas quedan congeladas por corrida.** Cambiar, relajar o excluir reglas cambia el `rulesHash` y la comparación queda como `rules_changed`. Eso nunca cuenta como mejora.
4. **Una mejora se mide, no se describe.** Cada métrica cita su fuente (reporte, cálculo o dato del fabricante). Si no hay fuente, la métrica sale como «no medido».
5. **Nada de lo que hace el sistema es certificación.** Las pruebas marcadas 🟡 son pre-compliance; las de laboratorio se listan como pendientes y no se simulan.
6. **Aprobación humana antes de tocar la fuente o gastar.** Ninguna propuesta se aplica al archivo original ni sale a un proveedor sin aprobación.

## El bucle que el sistema debe permitir

| Paso | Qué ocurre | Dónde se construye |
| ---- | ---------- | ------------------ |
| 1. Ver | Cargar la placa y ejecutar las comprobaciones reales | Sprint: E2, C2 |
| 2. Explicar | Mostrar el hallazgo con la evidencia del reporte | Sprint: F3, A3 |
| 3. Proponer | El agente propone un cambio citando el hallazgo | P2-7 |
| 4. Copiar y medir | Aplicar el cambio a una copia y volver a medir | IT-2 |
| 5. Medir eficiencia | Área, capas, pistas, vías, márgenes: cada una con fuente | IT-3, CA-1 a CA-3 |
| 6. Comparar | Estado de cada hallazgo y delta de cada métrica entre revisiones | P2-4, IT-4 |
| 7. Decidir | La persona elige la variante; el sistema solo informa | IT-5, IT-6 |

Sin el paso 5, el sistema solo sabe qué está mal. Con el paso 5, sabe si una variante es mejor.

## Mapa de pruebas: cuándo entra cada una

✅ = simulable con motor o cálculo. 🟡 = solo pre-compliance. 🔬 = requiere laboratorio; el sistema solo la lista como pendiente.

| Prueba | Método | Estado | Hito |
| ------ | ------ | ------ | ---- |
| DRC (reglas de diseño) | `kicad-cli pcb drc` | ✅ | H0 (sprint) |
| ERC (esquema) | `kicad-cli sch erc` | ✅ | H4 (E3, P2-9) |
| DFM | Motor o reglas de fabricación del fabricante: por definir | ✅ si hay regla fija | H2 |
| IPC-2221 / IPC-2152 (ancho de pista) | Cálculo con corriente, temperatura y capa | ✅ | H3 (CA-1) |
| Distancias de aislamiento (IEC 62368-1) | Comparación con tabla de la norma | ✅ | H3 (CA-2) |
| SPICE y secuencia de encendido | ngspice con modelos declarados | ✅ | H4 (P2-10) |
| Integridad de señal y potencia (DDR, PCIe) | Simulación especializada | 🟡 | H7 |
| EMC emisiones (CISPR 32, FCC Part 15) | Heurísticas de layout | 🟡 / 🔬 | H7 |
| EMC inmunidad (IEC 61000-4-x) | Heurísticas de layout | 🟡 / 🔬 | H7 |
| Hipot y UL 94 | Ensayo físico | 🔬 | — |
| Térmico (Tj y derating) | Cálculo con datasheet citado | ✅ | H3 (CA-3) |
| ASHRAE (servidores) | Clasificación térmica | 🟡 | H7 |
| Ambiental y mecánico (IEC 60068-2) | Ensayo físico | 🔬 | — |
| MTBF | Modelo declarado con supuestos visibles | ✅ | H4 (CA-4) |
| Fatiga de soldaduras | Ensayo físico o modelo especializado | 🔬 | — |
| RoHS / REACH | Lista de sustancias contra el BOM | ✅ | H4 (CA-5) |
| CE, FCC, SEC, SUBTEL | Laboratorio y registro | 🔬 | — |

## Hitos

**H0 · Sprint (hoy, hasta dom 10:40).** Un DRC real de A con un hallazgo explicado, la misma prueba en B y el estado verificado. Criterio completo en [`linear-plan.md`](linear-plan.md).

**H1 · Primer bucle.** Una propuesta del agente se aplica a una copia, se mide con DRC y se compara con A. Sin métricas todavía: solo estados de hallazgos. Depende de P2-7 y P2-4.

**H2 · Métricas de eficiencia.** El sistema reporta cuánto mejora o empeora cada variante en área, capas, pistas, vías y longitud, sin mezclarlo con los hallazgos. Depende de IT-3 y IT-4.

**H3 · Cálculos de diseño.** Ancho de pista, distancias de aislamiento y margen térmico, cada uno con su fuente citada. Depende de H2.

**H4 · Eléctrico y regulatorio desde datos.** ERC completo, SPICE con modelos declarados, MTBF con modelo visible y RoHS/REACH desde el BOM. Depende de E3, P2-10 y del BOM del proyecto.

**H5 · Optimización multi-objetivo.** El agente genera variantes y presenta las que no son dominadas (por ejemplo, área contra margen térmico). La persona elige. Solo empieza cuando H1 a H3 son estables.

**H6 · Mecánica y fabricación.** Fases 3 y 4 de [`backlog.md`](../backlog.md): encaje con la carcasa, paquete de fabricación y cotización.

**H7 · Especializados.** Fase 5 del backlog, y las pruebas 🟡 que requieren herramientas propias. Fuera del camino crítico.

## Tickets nuevos del roadmap

Los tickets de la fase 2 ya existentes en `backlog.md` (P2-1 a P2-11) siguen igual. Estos son los que faltan para el bucle, en orden de construcción.

### H1 · Bucle en copia

**IT-1 · Variantes como revisiones con origen** · Dueño: Benjamín Caldera · Depende de: P2-1
- *Entrega:* cada variante es una revisión nueva ligada a su origen, con su hash y su `rulesHash`.
- *Aceptación:* la revisión original conserva su hash después de crear variantes.

**IT-2 · Ciclo propuesta → copia → DRC → comparación** · Dueño: Benjamín Caldera · Depende de: P2-7, P2-4
- *Entrega:* el sistema aplica una propuesta a una copia, ejecuta el DRC y guarda el resultado. Tiene un límite de intentos por ciclo.
- *Aceptación:* tras 3 propuestas, queda un registro de cada intento con su motivo y su resultado; ninguno toca el original.

### H2 · Eficiencia

**IT-3 · Extractor de métricas de la placa** · Dueño: Eduardo Hitschfeld · Depende de: E2
- *Entrega:* área de placa, número de capas, pistas, vías, longitud total de pistas y hallazgos por tipo, leídos del `.kicad_pcb` de cada revisión.
- *Aceptación:* cada valor apunta a su fuente; si el archivo no permite medirlo, sale como «no medido», nunca como cero.

**IT-4 · Delta de métricas entre revisiones** · Dueño: Benjamín Caldera · Depende de: IT-3
- *Entrega:* la comparación A → B muestra el cambio de cada métrica junto al estado de los hallazgos.
- *Aceptación:* si una métrica empeora, aparece aunque los hallazgos mejoren.

**IT-5 · Historial de variantes en el panel** · Dueño: Amaro Guayllán · Depende de: IT-4, P2-3
- *Entrega:* tabla de variantes con sus métricas, su estado y el enlace a su reporte.
- *Aceptación:* se puede abrir cualquier variante y ver de qué revisión sale y con qué reglas.

**IT-6 · Regla de decisión** · Dueño: Benjamín Caldera · Depende de: IT-4
- *Entrega:* una variante aparece como «candidata» solo si tiene `rulesHash` igual al original, ningún hallazgo `new` y ninguna métrica empeora sin declararlo.
- *Aceptación:* una variante que solo mejora porque se excluyó una regla nunca aparece como candidata.

### H3 · Cálculos de diseño

**CA-1 · Ancho de pista según IPC-2152** · Dueño: Eduardo Hitschfeld · Especificación: Benjamín Fiora
- *Entrega:* cálculo con corriente, temperatura, cobre y capa, cada parámetro con su fuente.
- *Aceptación:* la fórmula y sus constantes tienen cita. Un resultado sin datos completos sale como «no ejecutado».
- *Nota:* la norma es de pago y no está en el repo. Antes de cerrar el ticket hay que verificar la fórmula contra el texto de la norma o contra una fuente que el equipo pueda citar.

**CA-2 · Distancias de aislamiento según IEC 62368-1** · Dueño: Eduardo Hitschfeld · Especificación: Benjamín Fiora
- *Entrega:* comparación de la separación real de la placa con la tabla de la norma para la tensión de cada red.
- *Aceptación:* solo se reporta cuando el DRC no cubre esa regla; no se declara cumplimiento de la norma completa.

**CA-3 · Margen térmico por componente** · Dueño: Benjamín Fiora
- *Entrega:* con potencia, temperatura máxima de unión y resistencia térmica del datasheet, calcula la temperatura de unión y la reducción de carga.
- *Aceptación:* cada valor de entrada cita la página del datasheet. Sin datos del componente, sale «no ejecutado».

### H4 · Datos regulatorios y de fiabilidad

**CA-4 · MTBF con modelo declarado** · Dueño: Benjamín Fiora
- *Entrega:* MTBF con el modelo, la tasa de fallas y los supuestos visibles en el reporte.
- *Aceptación:* el informe muestra el modelo usado; el número por sí solo no se presenta.

**CA-5 · RoHS y REACH desde el BOM** · Dueño: Benjamín Fiora
- *Entrega:* revisión de cada componente del BOM contra la lista de sustancias, con la versión de la lista.
- *Aceptación:* un componente sin datos aparece como «no verificado», no como aprobado.

### Transversal

**PC-1 · Etiqueta de estado en cada prueba del informe** · Dueño: Amaro Guayllán · Depende de: P2-6
- *Entrega:* cada prueba del informe muestra ✅, 🟡 o 🔬 y su alcance.
- *Aceptación:* ninguna prueba 🟡 o 🔬 aparece sin su etiqueta.

## Qué hace cada persona ahora

| Persona | Foco inmediato | Después |
| ------- | -------------- | ------- |
| Benjamín Caldera | C1 hecho; C2 cuando E2, F2 y A2 estén listos | IT-1, IT-2, IT-4, IT-6 |
| Eduardo Hitschfeld | E1 y E2 (DRC por API) | IT-3, CA-1, CA-2 |
| Amaro Guayllán | A1 y A2 (panel) | IT-5, PC-1 |
| Benjamín Fiora | F2 (fixture A/B) y F1 (rúbrica) | Especificaciones CA-1 a CA-5 |

## Decisiones abiertas

- **Normas de pago.** IPC-2152 e IEC 62368-1 no están en el repo. Hay que decidir si se compran, si se usa una fuente abierta citable o si los cálculos quedan como estimación etiquetada.
- **DFM.** Falta definir qué motor o qué reglas de fabricación se usan.
- **Linear.** El workspace y el equipo siguen sin confirmar; ver [`backlog.md`](../backlog.md).
