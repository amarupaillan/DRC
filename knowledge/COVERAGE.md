# Cobertura por disciplina

## Cierre de las dos tandas

**32 IDs aceptados.** 18 ejecutados, 0 implementados pendientes de ejecución y 14 documentados. El 6 de diciembre se sumaron cuatro pruebas documentadas de interfaces rápidas (`IFZ-LINEA`, `IFZ-DRC`, `IFZ-GEOM`, `IFZ-BANCO`) en integridad. De los 18 ejecutados, nueve son comprobaciones CAD y nueve simulaciones, incluyendo modelos numéricos. Los ocho subhilos T3 terminaron con modelo ejecutado `gpt-6.2-astra` y esfuerzo configurado `high`. El máximo de cuatro subhilos activos se verificó por intersección de sus intervalos. Las horas UTC de la tabla corresponden al 6 de diciembre; en Santiago todas las corridas fueron el 5 de diciembre de 2026.

| Disciplina | Ejecutados | Implementados | Documentados | Inicio–fin UTC | Subhilo completado |
| --- | ---: | ---: | ---: | --- | --- |
| [kicad](kicad/README.md) | 8 | 0 | 0 | 02:30:29–02:36:59 | [KiCad · DRC/ERC y fixtures A/B](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A09fcbe73-4f6f-4678-a44d-03a808bfd1ba) |
| [electronica](electronica/README.md) | 1 | 0 | 2 | 02:30:48–02:37:08 | [Baja tensión · SPICE y referencias analíticas](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A81f79d75-6635-44a7-8469-25bb3355f598) |
| [integridad](integridad/README.md) | 1 | 0 | 9 | 02:30:56–02:35:09 | [Integridad de señal y alimentación · EMC y seguridad](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A9cf745a7-1cbb-4e79-8765-aefc200b45af) |
| [mecanica](mecanica/README.md) | 3 | 0 | 0 | 02:30:39–02:35:03 | [Mecánica · prueba de flexión reproducible](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A4544b981-0786-4020-b3aa-3faa26a20783) |
| [metrologia](metrologia/README.md) | 2 | 0 | 1 | 02:35:18–02:40:17 | [Metrología y CAD · encajes y sensibilidad](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3Ae4140a74-75b3-4b89-8b71-755c74a4cb96) |
| [materiales](materiales/README.md) | 1 | 0 | 0 | 02:35:26–02:38:22 | [Materiales y manufactura · térmica y confiabilidad](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3Ad526da34-0430-4e3b-9c1a-34dbb5623ada) |
| [proveedores](proveedores/README.md) | 0 | 0 | 2 | 02:37:18–02:41:30 | [Proveedores y DFx · condiciones y cotización](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3Ac4293538-d5ff-4b44-bd58-18973718673a) |
| [digital](digital/README.md) | 2 | 0 | 0 | 02:37:28–02:41:25 | [Lógica digital · HDL/FPGA y validación](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A72a6dbd9-c21c-45fa-b186-dc8fd8536b33) |

[Catálogo con IDs y evidencias](tests/catalog.json) · [Revisión de la integradora](tests/evidence/revision.json) · [Pendientes](GAPS.md).

## Tanda 1 · apertura, 5 de diciembre de 2026, Santiago

La coordinadora verificó la rama base remota en `efc5abf2de67e5f6ee301a4fa86742193300a4a6` y el modelo heredado GPT-6.2 Astra, esfuerzo high. T3 devolvió un hilo y una corrida por cada uno de los cuatro encargos siguientes, con ese modelo y esfuerzo configurados. La respuesta inicial de T3 fue `starting`. La aceptación técnica se registra aparte al revisar los archivos.

| Línea | Alcance | Despacho inicial | Evidencia aceptada al abrir |
| --- | --- | --- | --- |
| 1 | KiCad DRC/ERC, reglas y excepciones | [KiCad · DRC/ERC y fixtures A/B](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A09fcbe73-4f6f-4678-a44d-03a808bfd1ba) | PCB-PROFILE-001, coordinadora |
| 2 | DC, AC, transitorios y potencia | [Baja tensión · SPICE y referencias analíticas](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A81f79d75-6635-44a7-8469-25bb3355f598) | Pendiente de revisión |
| 3 | SI/PI, preevaluación EMC y seguridad | [Integridad de señal y alimentación · EMC y seguridad](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A9cf745a7-1cbb-4e79-8765-aefc200b45af) | Pendiente de revisión |
| 4 | Mecánica estática, vibración y fatiga | [Mecánica · prueba de flexión reproducible](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A4544b981-0786-4020-b3aa-3faa26a20783) | Pendiente de revisión |
| 5 | Metrología, CAD y tolerancias | En cola | — |
| 6 | Materiales, manufactura y térmica | En cola | — |
| 7 | Proveedores, condiciones DFx y cotización | En cola | — |
| 8 | Lógica digital y HDL/FPGA | En cola | — |

El primer checkpoint cuenta una prueba ejecutada, con cinco invocaciones de KiCad. La sonda existente del repositorio aporta las entradas. Los reportes de esta corrida son nuevos. [Evidencia](tests/evidence/PCB-PROFILE-001.json).

## Tanda 2 · despacho de la expansión

Las plazas se liberaron por pares. Cerraron primero mecánica e integridad y luego KiCad y electrónica. Los enlaces a los cuatro subhilos de expansión son los devueltos por T3.

- Línea 5. [Metrología y CAD · encajes y sensibilidad](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3Ae4140a74-75b3-4b89-8b71-755c74a4cb96)
- Línea 6. [Materiales y manufactura · térmica y confiabilidad](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3Ad526da34-0430-4e3b-9c1a-34dbb5623ada)
- Línea 7. [Proveedores y DFx · condiciones y cotización](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3Ac4293538-d5ff-4b44-bd58-18973718673a)
- Línea 8. [Lógica digital · HDL/FPGA y validación](t3-thread://v2/b3666526-6e93-4b28-83ad-544a66685bdf/thread:delegated-task:command%3Amcp%3A5f1c3da1-7287-42f2-a572-dcd2e4833be3%3Adelegate-task%3A72a6dbd9-c21c-45fa-b186-dc8fd8536b33)
