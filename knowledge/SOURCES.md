# Fuentes primarias y procedencia

Fecha de consulta inicial: 2026-12-05, America/Santiago. Los extractos son paráfrasis. Se conserva el enlace y la sección para permitir una revisión de versión y alcance.

| Referencia | Edición y acceso | Uso verificado |
| --- | --- | --- |
| [KiCad Command-Line Interface, PCB DRC y Schematic ERC](https://docs.kicad.org/10.0/en/cli/cli.html#_pcb_drc) | 10.0, lectura libre | Formato JSON, selección de severidades y códigos 0/5 con `--exit-code-violations`. El código 3 de la entrada ilegible es una observación local en 10.0.8. |
| [KiCad PCB Editor, Design Rules](https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html) | 10.0, lectura libre | El perfil de reglas y las clases forman parte de las condiciones de una corrida. |
| [Sonda DRC original](../pcbqa/examples/kicad-10.0.8-sonda/README.md) | Repositorio, base efc5abf | Geometría original A/B e inválida. Los reportes históricos sirven de contraste independiente de la nueva ejecución. |

## Índice por disciplina

Cada ficha de disciplina identifica los apartados usados, la versión consultada y las limitaciones de acceso. Los valores de catálogo de un producto o un servicio conservan sus condiciones originales.

| Disciplina | Fuente directa y dato contrastado | Investigación y demás fuentes |
| --- | --- | --- |
| KiCad | El manual 10.0 distingue severidades, exclusiones y conflictos de pines. Se cotejó la CLI 10.0.8 con los manuales instalados basados en 10.0.7. [Manual ERC](https://docs.kicad.org/10.0/en/cli/cli.html#_schematic_erc) · [Formato de pistas](https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/) | [Reglas y fixtures](kicad/README.md#fuentes-primarias) |
| Electrónica | El manual de ngspice 45 documenta OP, AC y TRAN. La tabla 7 del MOSFET 2N7002 rev. 7 distingue umbral de puerta y resistencia de conducción. [ngspice](https://ngspice.sourceforge.io/docs/ngspice-45-manual.pdf) · [Nexperia](https://assets.nexperia.com/documents/data-sheet/2N7002.pdf#page=5) | [Cálculos, medidas y datos de fabricante](electronica/README.md#fuentes-primarias) |
| SI, PI, EMC y seguridad | La respuesta al pulso se simuló con capacitancias ideales. La aplicabilidad y edición normativa dependen del equipo y mercado. Para IEC 62368-1:2023 y 60664-1:2020+AMD1:2025 se consultó el resumen público, con texto íntegro de pago. [Analog Devices](https://www.analog.com/media/en/training-seminars/tutorials/mt-101.pdf) · [IEC 62368-1](https://webstore.iec.ch/en/publication/69308) · [IEC 60664-1](https://webstore.iec.ch/en/publication/107319) | [Fuentes y normas candidatas](integridad/README.md) |
| Mecánica | El caso publicado del MIT proporciona una referencia para la flecha de un voladizo con carga terminal. La regla trapezoidal se contrastó con NIST. [MIT, 2.002, primavera de 2004](https://ocw.mit.edu/courses/2-002-mechanics-and-materials-ii-spring-2004/bc25a56b5a91ad29ca5c7419616686f7_lec2.pdf) · [NIST DLMF §3.5](https://dlmf.nist.gov/3.5#i) | [Fuentes y alcance](mecanica/README.md#fuentes-y-alcance-de-la-consulta) |
| Metrología | El JCGM publica guías distintas para incertidumbre y evaluación de la conformidad. [Publicaciones BIPM/JCGM](https://www.bipm.org/en/committees/jc/jcgm/publications) | [Fixture de encaje y regla de decisión](metrologia/README.md) |
| Materiales | Isola distingue coeficientes típicos por eje y régimen térmico del laminado. Se contrastó el cálculo de expansión libre con un ejemplo de la monografía 180 de NIST. [370HR, rev. B](https://www.isola-group.com/wp-content/uploads/data-sheets/370hr-laminate-prepreg.pdf) · [NIST](https://nvlpubs.nist.gov/nistpubs/Legacy/MONO/nistmonograph180.pdf#page=30) | [Manufactura, térmica y confiabilidad](materiales/README.md#fuentes-primarias) |
| Proveedores y procesos | El servicio de dos capas publica 6 mil de ancho y separación, y tarifa por superficie para tres copias. Condiciones consultadas el 5 de diciembre de 2026, sin solicitud de oferta. [OSH Park](https://docs.oshpark.com/services/two-layer/) | [Condiciones y preparación de cotización](proveedores/README.md) |
| Digital | Icarus documenta la elaboración y el motor vvp. El manual de AMD distingue simulación funcional y verificación de tiempos. [Manual de Icarus](https://steveicarus.github.io/iverilog/usage/simulation.html) · [Icarus 13.0](https://github.com/steveicarus/iverilog/releases/tag/v13_0) · [AMD UG900 2024.2](https://docs.amd.com/r/2024.2-English/ug900-vivado-logic-simulation/Behavioral-Simulation) | [Lógica, simulación, síntesis, STA y CDC](digital/README.md) |
