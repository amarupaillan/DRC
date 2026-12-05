# Arquitectura de testeo: qué herramientas abiertas conectar

Este documento responde: qué open source usamos en cada fase de testeo, cómo se conecta al sistema y en qué orden. Va después de [`ROADMAP.md`](ROADMAP.md) (qué construir) y [`IA-TESTS.md`](IA-TESTS.md) (cómo se comprueba la IA).

Ninguna herramienta se usa como caja negra en el producto. Cada una entra por un adaptador que produce el mismo registro: entradas con hash, reporte original, versión, alcance y lo no comprobado. Si una herramienta no entrega eso, no entra.

## Principios de integración

1. **Procesos separados, no librerías enlazadas.** Cada motor corre como proceso propio con argumentos fijos, sin shell y con límite de tiempo. Así el sistema no hereda la licencia de cada herramienta (muchas son GPL) y puede cambiar de motor sin reescribir el resto. Revisar con asesoría legal antes de distribuir binarios.
2. **Un adaptador por motor.** El adaptador traduce la salida del motor al contrato. Toda la complejidad del motor queda en ese adaptador, no en el orquestador ni en la IA.
3. **Un contenedor por corrida.** Cada corrida se ejecuta aislada, sin red (ítem P2-8 del backlog), con una copia de las entradas. Así un motor no puede modificar el original ni leer credenciales.
4. **Versión fijada.** Cada corrida registra la versión exacta del motor. Cambiar de versión puede cambiar los resultados; el sistema lo informa como `engineVersionChanged`.
5. **Nunca se declara aprobación por ausencia de hallazgos.** Un motor que no corrió o no tiene datos da `not_executed` o `tool_error`, nunca «aprobado».

## Mapa de herramientas por prueba

Licencias marcadas como *verificada* se confirmaron en la búsqueda de esta revisión. Las demás se deben verificar en el repositorio antes de integrar.

| Prueba | Herramienta abierta | Licencia | Estado de la herramienta | Decisión |
| ------ | ------------------- | -------- | ------------------------ | -------- |
| DRC | `kicad-cli pcb drc` (KiCad 10) | GPL (verificar) | Ya en uso en el sprint | **Adoptar ahora** (E2) |
| ERC | `kicad-cli sch erc` | GPL (verificar) | Existe; hay un issue abierto de KiCad 10 sobre hojas jerárquicas ([gitlab #24409](https://gitlab.com/kicad/code/kicad/-/issues/24409)) | **Adoptar en H4**. Probar con un esquema jerárquico antes de prometerlo |
| Exportación de fabricación, BOM, preflight | KiBot sobre KiCad | Verificar | Automatiza salidas y preflight de KiCad; orientado a Linux, en Windows requiere un entorno tipo Linux ([fuente](https://pypi.org/project/kibot/0.9.0)) | **Evaluar en H6**, no ahora. Agrega una capa de orquestación que hoy no necesitamos |
| Ancho de pista (IPC-2152) | Sin biblioteca mantenida encontrada | — | Hay herramientas de referencia, pero la norma tiene restricciones de copia | **Implementar la fórmula propia** con su cita (CA-1). Verificar contra el texto de la norma |
| Distancias de aislamiento | Sin herramienta abierta identificada | — | — | **Tabla propia** con cita (CA-2) |
| Térmico simple | Cálculo con datasheet | — | — | **Adoptar primero** (CA-3). Es suficiente para derating |
| Térmico por elementos finitos | ElmerFEM | Verificar (LGPL según la documentación general) | Documentado para térmica; con problemas de convergencia reportados en foros antiguos | **Diferir a H7**. Solo si CA-3 no alcanza |
| Térmico CFD | OpenFOAM | GPL (verificar) | Usado en electrónica, con curva de aprendizaje alta | **Diferir**, no hay caso que lo justifique aún |
| SPICE | ngspice | BSD-3-Clause (verificada) | Maduro, permisivo | **Adoptar en H4** (P2-10) |
| SPICE alternativo | Xyce | GPLv3 (verificada) | Más escalable, más complejo | **No adoptar** por ahora; ngspice cubre el caso |
| EMC y SI en placa | openEMS con gerber2ems | Verificar (GPL según documentación general) | Solver FDTD; requiere malla manual, simulaciones de minutos a horas ([fuente](https://antmicro.com/blog/2023/11/open-source-signal-integrity-analysis)) | **Diferir a H7**, como pre-compliance (🟡) |
| Simulación digital y síntesis | Verilator y Yosys | Verificar | Mencionados en el backlog (P5-1); no revisados en esta búsqueda | **Diferir a Fase 5** |
| Modelos BIM | IfcOpenShell | Verificar | Mencionado en el backlog (P5-2); no revisado | **Diferir a Fase 5** |
| CAD mecánico, STEP y plano | FreeCAD sin interfaz (`freecadcmd`) | LGPL (verificar) | Mencionado en el backlog (P3-2); no revisado | **Revisar al empezar Fase 3** |

## Qué ya está comprobado y qué no

- **kicad-cli 10:** la estructura de comandos (`pcb`, `sch`, `fp`, `sym`, `jobset`) se confirmó en la documentación oficial. Los parámetros exactos de cada subcomando se deben confirmar con `kicad-cli <subcomando> <acción> -h` antes de fijarlos en el adaptador. Algunos ejemplos encontrados en espejos de terceros no se verificaron.
- **ngspice y Xyce:** las licencias se confirmaron, aunque las fuentes no son primarias. Verificar el archivo LICENSE de cada repositorio antes de integrar.
- **IPC-2152:** no hay biblioteca mantenida identificada. Hay una fuente que advierte que las fórmulas de IPC-2152 pueden sobreestimar el ancho requerido. Por eso CA-1 debe validar contra casos conocidos antes de usarse.

## Arquitectura

```
          ┌──────────────────────────────────────────────────┐
  Luis ──>│ Panel (web)  ·  Agente (MCP)                     │
          └───────────────┬──────────────────────────────────┘
                          │ servicios (mismo contrato)
          ┌───────────────▼──────────────────────────────────┐
          │ Bucle de iteración (IT-1, IT-2, IT-6)            │
          │ propuesta → copia → medir → comparar → decidir   │
          │ máx. 3 intentos · registro de variantes          │
          └───────────────┬──────────────────────────────────┘
                          │ cada copia pasa por el orquestador
          ┌───────────────▼──────────────────────────────────┐
          │ Orquestador: etapas en orden                     │
          │ preflight → DRC → ERC → cálculos → SPICE → métricas (IT-3) → informe│
          └───────────────┬──────────────────────────────────┘
                          │ un adaptador por motor
   ┌──────────┬───────────┼────────────┬─────────────┐
   │ kicad-cli│ cálculo   │ ngspice    │ openEMS     │  (H7)
   │ DRC/ERC  │ IPC/aisl. │ (H4)       │ (H7)        │
   └────┬─────┴─────┬─────┴─────┬──────┴─────┬───────┘
        │   contenedor por corrida, sin red, copia de entradas
   ┌────▼───────────▼───────────▼────────────▼───────┐
   │ Registro: entradas con hash, reporte original,  │
   │ versión, alcance, notChecked (contrato pcbqa.v1)│
   └─────────────────────────────────────────────────┘
```

**Lo que cambia en el contrato.** Hoy `checkType` solo admite `pcb_drc` y `sch_erc`. Cada motor nuevo requiere ampliar ese enum en un PR que toque `packages/contracts/src/pcbqa.ts` y `CONTRACT.md`, como indica el propio contrato. Antes de agregar motores hay que decidir si el registro sigue siendo uno solo o se separa en un tipo por familia de prueba.

## Orden de integración

| Ola | Herramientas | Hito | Dueño |
| --- | ------------ | ---- | ----- |
| 0 · Ahora | kicad-cli DRC y ERC; cálculo propio de tablas y derating | H0 a H3 | Hitschfeld (motor), Fiora (especificaciones) |
| 1 · Fase 2 | ngspice | H4 | Fiora (modelos y condiciones) |
| 2 · Fase 4 | KiBot, si el paquete de fabricación lo justifica | H6 | Hitschfeld |
| 3 · Fase 3 | FreeCAD sin interfaz | H6 | Hitschfeld |
| 4 · H7 | openEMS (pre-compliance); ElmerFEM solo si CA-3 no alcanza | H7 | Hitschfeld |
| 5 · Fase 5 | Verilator, Yosys, IfcOpenShell | Fase 5 | Hitschfeld |

Regla de la ola: no se integra una herramienta de la siguiente ola hasta que la anterior tenga su caso de prueba en `evals` o en las pruebas del adaptador.

## Riesgos abiertos

- **Costo de mantener motores.** Cada motor agrega una versión que fijar, un formato que vigilar y un adaptador que mantener. Por eso entran en orden.
- **Licencias.** Verificar cada una antes de distribuir binarios o imágenes de contenedor.
- **Precisión.** Un motor abierto puede dar un resultado distinto al de una herramienta comercial. Cuando eso pase, el sistema informa su versión y su alcance; no promete equivalencia.
- **Windows.** El equipo desarrolla en Windows; algunas herramientas (KiBot, por ejemplo) están pensadas para Linux. Los contenedores resuelven esto, pero requieren Docker en cada máquina.
