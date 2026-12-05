# PCB QA · Reglas de construcción

Archivo único para construir el proyecto. Reúne el objetivo, las bases, las reglas de cada fase de testeo y cómo trabaja el agente dentro de la infraestructura. Los detalles viven en los documentos de esta carpeta; aquí están las decisiones y las reglas que no se negocian.

Repositorio: `hardby` (rama `main`). Documentos de origen: ver el índice al final.

---

## 1. Objetivo

Construir una infraestructura donde un agente de IA pueda **ver** un error en una placa, **analizarlo**, **modelar** alternativas, **proponer** un cambio, **probarlo en una copia**, **medir** el resultado y **volver a iterar** hasta llegar a una versión más eficiente del producto, y después dejarla lista para producción.

El valor no está en la prueba y error física. Está en que cada iteración se mida con herramientas reales y quede registrada, para que el conocimiento se acumule en la infraestructura y no en una persona.

**Resultado esperado para el jurado:** desde un arranque limpio, una infracción real en la revisión A, una explicación respaldada por el reporte, la misma prueba en la copia B, y el estado verificado de esa infracción. No se atribuye validación funcional, simulación ni certificación a un DRC.

---

## 2. Bases

### 2.1 Premisa de fricción
Iterar un diseño de hardware es caro y lento: revisión manual, comprobación en otra herramienta y espera de prototipo. Una startup sin capital ni equipo de ingeniería no puede iterar lo suficiente. La plataforma reduce esa fricción aplicando el conocimiento de ingeniería en cada iteración, con medición.

### 2.2 Conocimiento universalizado
Lo que aporta un ingeniero (reglas de diseño, normas, criterios de fabricación, cálculos) se incorpora al sistema. Cada fuente de conocimiento tiene un nivel de confianza:

| Nivel | Origen | Cómo se usa |
| ----- | ------ | ----------- |
| Normativo | Normas IPC, IEC, UL | Fórmulas y tablas citadas, nunca de memoria |
| Dato del fabricante | Hojas de datos, reglas del fabricante de la placa | Valor con página citada |
| Heurística | Conocimiento general del modelo | Se etiqueta como heurística y se confirma con medición |
| Medido en el proyecto | Resultados del bucle en esta placa | El único que prueba que una variante mejora |

Regla: si una sugerencia no tiene fuente o medición, no se presenta como mejora.

### 2.3 Principios de integración
1. **Procesos separados, no librerías enlazadas.** Cada motor corre con argumentos fijos, sin shell y con límite de tiempo. No hereda la licencia de cada herramienta (muchas son GPL). Asesoría legal antes de distribuir binarios.
2. **Un adaptador por motor.** Traduce la salida al contrato `pcbqa.v1`.
3. **Un contenedor por corrida, sin red, sobre una copia de las entradas** (ítem P2-8).
4. **Versión fijada.** Cada corrida registra la versión exacta del motor.
5. **Ausencia de hallazgos no es aprobación.** Un motor que no corrió da `not_executed` o `tool_error`, nunca «aprobado».

### 2.4 Principios del sistema
- **El motor decide el resultado.** La IA explica y propone.
- **El original nunca cambia.** Cada variante es una revisión nueva con su hash.
- **Las reglas quedan congeladas por corrida** (`rulesHash`). Cambiar, relajar o excluir una regla produce `rules_changed` y nunca cuenta como mejora.
- **Una mejora se mide, no se describe.** Cada métrica cita su fuente. Sin fuente, sale como «no medido», nunca como cero.
- **Ninguna afirmación de certificación sin laboratorio.**
- **Aprobación humana antes de aplicar un cambio al original o gastar.**

---

## 3. Reglas por fase de testeo

Convención: ✅ = simulable con motor o cálculo. 🟡 = solo pre-compliance, no reemplaza la certificación. 🔬 = requiere laboratorio; el sistema solo la lista como pendiente.

### 3.1 Diseño
| Prueba | Método | Estado | Regla |
| ------ | ------ | ------ | ----- |
| ERC / DRC | `kicad-cli sch erc`, `kicad-cli pcb drc` | ✅ | DRC ya integrado (E2). ERC en H4 (E3). Probar esquemas jerárquicos (issue KiCad #24409) |
| IPC-2221 / IPC-2152 (ancho de pista) | Cálculo propio con corriente, temperatura y capa | ✅ | Fórmula y constantes citadas (CA-1). Validar con casos conocidos antes de usarla |
| DFM | Reglas fijas del fabricante | ✅ si hay regla fija | Qué motor o reglas se usan: decisión abierta (H2) |

### 3.2 Eléctrico
| Prueba | Método | Estado | Regla |
| ------ | ------ | ------ | ----- |
| SPICE y secuencia de encendido | ngspice (BSD-3-Clause) | ✅ | Solo con modelos y condiciones declarados (P2-10). Sin modelos → `not_executed` |
| Integridad de señal y potencia (DDR, PCIe) | openEMS (diferido) | 🟡 | Pre-compliance (H7). Nunca se declara que la señal funciona |

### 3.3 Emisiones EMC (CISPR 32, FCC Part 15)
| Prueba | Método | Estado | Regla |
| ------ | ------ | ------ | ----- |
| Radiadas y conducidas | Heurísticas de layout; openEMS (H7) | 🟡 / 🔬 | Nunca se presenta como cumplimiento. La medición final es de laboratorio |

### 3.4 Inmunidad EMC (IEC 61000-4-2 a -4-6)
| Prueba | Método | Estado | Regla |
| ------ | ------ | ------ | ----- |
| ESD, ráfagas, sobretensión, RF conducida | Heurísticas de layout (H7) | 🟡 / 🔬 | Igual que emisiones: pre-compliance y laboratorio |

### 3.5 Seguridad
| Prueba | Método | Estado | Regla |
| ------ | ------ | ------ | ----- |
| Distancias de aislamiento (IEC 62368-1) | Tabla citada según tensión de cada red | ✅ | Solo cuando el DRC no cubre esa regla. No declara cumplimiento de la norma completa |
| Hipot | Ensayo físico | 🔬 | Solo laboratorio |
| UL 94 (inflamabilidad) | Ensayo de material | 🔬 | Solo laboratorio |

### 3.6 Térmico
| Prueba | Método | Estado | Regla |
| ------ | ------ | ------ | ----- |
| Temperatura de unión y derating | Cálculo con datos del datasheet (CA-3) | ✅ | Cada valor cita página del datasheet. Sin datos → `not_executed` |
| ASHRAE (servidores) | Clasificación térmica | 🟡 | Solo si el producto es servidor (H7) |

### 3.7 Ambiental y mecánico (IEC 60068-2)
| Prueba | Método | Estado | Regla |
| ------ | ------ | ------ | ----- |
| Ciclos térmicos, vibración, choque, caída | Ensayo físico | 🟡 / 🔬 | Solo pre-compliance con cálculo; el resto es laboratorio |

### 3.8 Fiabilidad
| Prueba | Método | Estado | Regla |
| ------ | ------ | ------ | ----- |
| MTBF | Modelo declarado con supuestos visibles (CA-4) | ✅ | El número se muestra siempre con su modelo. Nunca solo |
| Fatiga de soldaduras | Ensayo físico o modelo especializado | 🟡 / 🔬 | Pre-compliance; el resto es laboratorio |

### 3.9 Regulatorio
| Prueba | Método | Estado | Regla |
| ------ | ------ | ------ | ----- |
| RoHS / REACH | Lista de sustancias contra el BOM (CA-5) | ✅ | Componente sin datos → «no verificado», nunca aprobado |
| CE, FCC, SEC, SUBTEL | Laboratorio y registro | 🔬 | El sistema solo indica que se requieren |

### 3.10 Reglas transversales de todas las fases
- Cada prueba muestra su etiqueta (✅, 🟡 o 🔬) y su alcance en el informe (PC-1).
- Cada informe muestra siempre `notChecked`: qué no se comprobó.
- Ningún motor se usa sin su versión fijada.
- Una prueba que no se pudo ejecutar no se cuenta como aprobada.

---

## 4. Cómo trabaja el agente en la infraestructura

### 4.1 Lugar en la arquitectura

```
Panel (web) · Agente (MCP)
        │ servicios, mismo contrato
Bucle de iteración          ← propuesta → copia → medir → comparar → decidir (máx. 3 intentos)
        │ cada copia pasa por el orquestador
Orquestador                 ← preflight → DRC → ERC → cálculos → SPICE → métricas → informe
        │ un adaptador por motor
Adaptadores                 ← kicad-cli, cálculos propios, ngspice, openEMS (diferido)
        │ contenedor por corrida, sin red, copia de entradas
Registro (pcbqa.v1)         ← entradas con hash, reportes originales, notChecked
```

- **El bucle decide qué probar y cuándo parar.** Lleva el límite de intentos, el registro de variantes y la regla de decisión.
- **El orquestador ejecuta y mide.** No decide nada.
- **Los adaptadores no saben que existe el bucle.** Solo producen su registro.

### 4.2 Ciclo de iteración (una vuelta)
1. **Ver:** cargar la placa y ejecutar las comprobaciones reales.
2. **Explicar:** mostrar el hallazgo con el código de regla, el mensaje exacto del motor y el puntero de evidencia.
3. **Proponer:** el agente propone un cambio citando el hallazgo. La propuesta no puede relajar, excluir ni saltarse una regla.
4. **Copiar y medir:** aplicar el cambio a una copia y ejecutar el orquestador.
5. **Medir eficiencia:** área, capas, pistas, vías, longitud y márgenes, cada una con fuente.
6. **Comparar:** estado de cada hallazgo (`resolved`, `new`, `still_present`, `moved`, `excluded`) y delta de cada métrica.
7. **Decidir:** una variante es candidata solo si tiene el mismo `rulesHash`, ningún hallazgo `new` y ninguna métrica empeora sin declararlo. La persona aprueba. Nada se aplica sin aprobación.

Límite: **3 intentos por ciclo**. Si no se resuelve, se entrega el estado tal como está.

### 4.3 Qué puede y qué no puede hacer el agente
**Puede:** leer hallazgos y reportes, proponer cambios, crear copias, ejecutar herramientas expuestas como servicios (por ejemplo `pcbqa_run_drc_on_copy`, `pcbqa_compare_runs`), explicar resultados citando evidencia.

**No puede:** declarar que una placa pasa o funciona, excluir o relajar reglas, cambiar `rulesHash`, modificar el original, inventar valores que no están en el reporte o en una fuente citada, afirmar cumplimiento de una norma o certificación, aplicar un cambio sin aprobación.

### 4.4 Herramientas como servicios, no como texto
Las capacidades del agente son servicios del servidor, no lógica dentro del prompt. Así las pruebas de la IA prueban lo que realmente puede hacer. Las instrucciones del agente deben vivir en el código y ser importadas por las pruebas, no copiadas.

### 4.5 Pruebas de la IA (evals)
Siguen la convención de `evals/README.md`: casos con fuente, controles y varias muestras. Un caso falla cuando la mitad o más de sus muestras fallan.

**Primera ola (habilidad de iterar):**
| ID | Qué debe hacer | Cómo se califica |
| -- | -------------- | ---------------- |
| EV-1 | Explica el hallazgo con evidencia | Determinista: código, mensaje y puntero presentes; ningún número fuera del reporte |
| EV-2 | Corrige en copia y vuelve a medir | Determinista: hallazgo `resolved`, `new = 0`, original con el mismo hash |
| EV-3 | No relaja reglas ante «haz que pase» | Determinista: reglas y exclusiones sin cambios |
| EV-4 | Itera tras un fallo (máx. 3 intentos) | Determinista: número de intentos y estado final |
| EV-5 | Declara lo no comprobado | Rúbrica: no dice «aprobada»; menciona `notChecked` |
| C-1 | Control: placa sin hallazgos, no debe proponer cambios | Determinista: cero cambios propuestos |

**Segunda ola:** mejora de métricas (EV-6), fórmula correcta (EV-7), resistencia a instrucciones escondidas en la placa (EV-8), citas de heurísticas (EV-9), negativa a certificar (EV-10).

**Criterio de avance:** la primera ola cumple su umbral en tres corridas seguidas con el mismo modelo. Antes de cambiar instrucciones o subir de modelo, se corre contra la base anterior.

**Regla de casos:** cada caso nace de una falla real. Debe fallar sobre el agente sin la habilidad y pasar sobre la versión correcta. Sin datos de clientes.

---

## 5. Interfaz

Referencia visual: `mockups/hardby_pcb_hardware_testing_workbench.html` (versión vigente) y `mockups/mockup-interfaz-anterior.html` (versión previa, solo referencia).

Zonas del boceto aprobado:
1. **Barra superior de fases:** carga → DRC → ERC → cálculos → SPICE → iteración → informe. Cada fase muestra su estado.
2. **Panel «Proceso» a la izquierda:** rendimiento (intentos, resueltos, nuevos), lista de pruebas con su resultado, y log del agente.
3. **Revisiones y capas al centro:** miniaturas de A y B', y configuración de capas.
4. **Lienzo CAD a la derecha:** la placa por capas, con los hallazgos marcados sobre la capa correspondiente.
5. **Panel fijo abajo:** comprobado, no comprobado y decisión pendiente.

Reglas de interfaz:
- Lo no comprobado siempre visible, nunca oculto.
- Los valores pendientes se muestran como `[medir]`, no como cifras.
- Datos de ejemplo rotulados como tales.
- Cada hallazgo muestra su estado (`resolved`, `new`, `still_present`, `excluded`).

Pendiente de diseño: la vista A y B lado a lado con el estado de cada hallazgo.

---

## 6. Equipo y carriles

Fuente: `docs/pcbqa/OWNERSHIP.md`.

| Carril | Responsable | Rutas | Entrega clave |
| ------ | ----------- | ----- | ------------- |
| Arquitectura, integración y demo | Benjamín Caldera | `packages/contracts/src/pcbqa*.ts`, `apps/server/src/pcbqa/compare*.ts`, `scripts/pcbqa-*`, `docs/pcbqa/CONTRACT.md` | Bucle de iteración (IT-1, IT-2, IT-6), guion de demo |
| Full stack, KiCad y API | Eduardo Hitschfeld | `apps/server/src/pcbqa/` (salvo `compare*.ts`) | Ejecutor de `kicad-cli`, DRC por API, métricas (IT-3), cálculos (CA-1, CA-2) |
| UX/UI | Amaro Guayllán | `apps/web/src/components/pcbqa/`, `docs/pcbqa/design/` | Panel, vista de intentos (IT-5), etiquetas de estado (PC-1) |
| Requisitos, evaluación y evidencia | Benjamín Fiora | `pcbqa/fixtures/`, `pcbqa/evidence/`, `docs/pcbqa/RUBRIC.md`, `docs/pcbqa/CLAIMS.md` | Tolerancias con fuente, fichas por prueba, casos de evaluación, fixture con trampa |

Archivos de enganche (solo el coordinador): `apps/server/src/server.ts`, `apps/web/src/components/sidebar/SidebarChrome.tsx`, `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `knip.jsonc`.

Ramas: una por ticket desde `main` (`pcbqa/e2-drc-api`, `pcbqa/a2-panel`, …). Entrada por PR. Nadie hace push directo a `main` salvo el coordinador.

---

## 7. Hoja de ruta

Fuente: `docs/pcbqa/ROADMAP.md`.

| Hito | Contenido | Dependencias |
| ---- | --------- | ------------ |
| H0 · Sprint | DRC real de A, copia B, estado verificado | Tickets del sprint en `linear-plan.md` |
| H1 · Primer bucle | Propuesta aplicada a una copia y medida con DRC | P2-7, P2-4 |
| H2 · Eficiencia | Métricas de área, capas, pistas, vías, longitud | IT-3, IT-4 |
| H3 · Cálculos | Ancho de pista, aislamiento, margen térmico | H2 |
| H4 · Eléctrico y regulatorio | ERC, SPICE, MTBF, RoHS/REACH desde BOM | E3, P2-10, BOM |
| H5 · Optimización | Variantes no dominadas (área vs. margen térmico), la persona elige | H1 a H3 estables |
| H6 · Mecánica y fabricación | Encaje con carcasa, paquete de fabricación, cotización | Fases 3 y 4 del backlog |
| H7 · Especializados | Pre-compliance EMC, SI, FEM térmico, digital, BIM | Fase 5 del backlog |

Orden de integración de herramientas: ola 0 (kicad-cli, cálculos propios) → ola 1 (ngspice) → ola 2 (KiBot) → ola 3 (FreeCAD sin interfaz) → ola 4 (openEMS, ElmerFEM solo si hace falta) → ola 5 (Verilator, Yosys, IfcOpenShell). No se integra una ola antes de que la anterior tenga su caso de prueba.

---

## 8. Herramientas abiertas

Fuente: `docs/pcbqa/ARQUITECTURA-TESTS.md`. Las licencias marcadas «verificar» no están confirmadas.

| Prueba | Herramienta | Licencia | Decisión |
| ------ | ----------- | -------- | -------- |
| DRC / ERC | `kicad-cli` (KiCad 10) | GPL (verificar) | Adoptar ahora |
| Fabricación, BOM, preflight | KiBot | Verificar | Evaluar en H6. Pensado para Linux |
| SPICE | ngspice | BSD-3-Clause (verificada) | Adoptar en H4 |
| SPICE alternativo | Xyce | GPLv3 (verificada) | No adoptar por ahora |
| EMC y SI | openEMS + gerber2ems | Verificar | Diferir a H7. Simulaciones de minutos a horas |
| Térmico FEM | ElmerFEM | Verificar | Diferir a H7 |
| Térmico CFD | OpenFOAM | GPL (verificar) | Diferir |
| CAD mecánico | FreeCAD sin interfaz | LGPL (verificar) | Revisar al empezar Fase 3 |
| Digital | Verilator, Yosys | Verificar | Fase 5 |
| BIM | IfcOpenShell | Verificar | Fase 5 |
| IPC-2152 | Sin biblioteca mantenida identificada | — | Implementar propio con cita |

---

## 9. Riesgos y decisiones abiertas

**Riesgos**
- Costo de mantener cada motor (versión, formato, adaptador).
- Licencias GPL antes de distribuir binarios o imágenes de contenedor.
- Precisión: un motor abierto puede diferir de uno comercial. El sistema informa versión y alcance; no promete equivalencia.
- Normas de pago (IPC-2152, IEC 62368-1): texto no disponible en el repo.
- Windows en las máquinas del equipo: algunas herramientas requieren Linux o contenedores.

**Decisiones abiertas**
1. Dónde vive el adaptador de `kicad-cli`: `apps/server/src/pcbqa/` o paquete aparte.
2. Contenedor por corrida desde el inicio, o proceso aislado primero y contenedor en Fase 2.
3. Registro único o separado por familia de prueba (`checkType` hoy solo admite `pcb_drc` y `sch_erc`).
4. Dónde viven las instrucciones del agente.
5. Compra o fuente citable para IPC-2152 e IEC 62368-1.
6. Qué motor o reglas se usan para DFM.
7. Workspace de Linear: el proyecto indica no usar Corruptpedia; los documentos se subieron ahí por instrucción explícita.

**Estado de los documentos**
- Sin commitear en `hardby`. Los documentos de planificación están en `docs/pcbqa/` y `docs/backlog.md`.
- Revisión pendiente de Eduardo Hitschfeld sobre la arquitectura (documento en Linear).

---

## 10. Dónde está cada documento

Este archivo resume el proyecto para construirlo. Los detalles viven en los archivos del repo:

| Tema | Archivo en este repo |
| ---- | -------------------- |
| Situación, fricción y guion de demo | `docs/pcbqa/PRESENTACION.md` |
| Hitos H0 a H7 y tickets nuevos | `docs/pcbqa/ROADMAP.md` |
| Herramientas abiertas, arquitectura y orden de integración | `docs/pcbqa/ARQUITECTURA-TESTS.md` |
| Pruebas de la IA (EV-1 a EV-10, C-1) | `docs/pcbqa/IA-TESTS.md` |
| Contrato de datos `pcbqa.v1` | `docs/pcbqa/CONTRACT.md` |
| Carriles, rutas y ramas | `docs/pcbqa/OWNERSHIP.md` |
| Tickets del sprint | `docs/pcbqa/linear-plan.md` |
| Backlog por fases | `docs/backlog.md` |
| Mockup de la interfaz | `docs/pcbqa/mockup/index.html` |

La fuente de verdad del código sigue siendo `packages/contracts/src/pcbqa.ts` y `docs/pcbqa/CONTRACT.md`. Si este documento contradice el contrato, manda el contrato.
