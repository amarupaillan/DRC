# Interfaces rápidas: cómo el agente agrega lo difícil

Creado el 2026-12-06. Cubre USB 2.0, USB 3, USB-C, HDMI, Ethernet, PCIe, MIPI CSI/DSI, SDIO y antena de 50 Ω.

**Principio.** El agente no inventa el diseño de alta velocidad. Combina un bloque ya validado, respeta las restricciones de una ficha con fuente y deja que el motor y los verificadores decidan. Lo que no se pueda comprobar queda como pendiente, nunca como aprobado.

## Las seis piezas

| # | Pieza | Archivo | Estado |
| - | ----- | ------- | ------ |
| 1 | **Ficha de interfaz:** impedancia, desfase, vías, componentes obligatorios, reglas de ruteo, prueba en hardware | [`interfaces.json`](interfaces.json) | Valores con fuente para 9 interfaces; los que no tienen fuente están marcados `Supuesta` |
| 2 | **Bloque de referencia** con ruteo validado, extraído de diseños probados | [`bloques.md`](bloques.md) | Extraídos de la CM4 IO y la CM5 IO con `pcb extraer-referencia`; falta el DRC de KiCad 10 de las placas compuestas |
| 3 | **Apilado del fabricante** con anchos y separaciones por impedancia | [`apilado.md`](apilado.md) | Medidas de la CM4 IO y apilados de JLCPCB; anchos de JLCPCB por calcular |
| 4 | **Reglas de DRC por interfaz** | [`plantillas/interfaces.kicad_dru`](plantillas/interfaces.kicad_dru) | Carga de las 14 reglas comprobada con canario en KiCad 10.0.8; aplicación y límites requieren el perfil del producto |
| 5 | **Verificadores propios** para lo que el DRC no revisa | [`verificadores.md`](verificadores.md) | Implementados en `pcb verificar-diseno` y calibrados: 0 hallazgos en la CM4 IO y la CM5 IO ([casos](../diseno/casos.md)) |
| 6 | **Prueba en hardware** por interfaz | Campo `prueba_hardware` de cada ficha | Definida; sin ejecutar |

Pruebas del catálogo: `IFZ-LINEA`, `IFZ-DRC`, `IFZ-GEOM` e `IFZ-BANCO` en [`../integridad/catalog.json`](../integridad/catalog.json).

La plantilla anterior llevaba comentarios al final de sus restricciones y KiCad 10.0.8 no cargaba el conjunto. Se movieron a líneas propias, conservando los 14 bloques de reglas. Un control con la plantilla anterior no aplicó la regla canario; el archivo corregido sí la aplicó. La prueba real se repite en `src/server/runs/verificar-reglas.test.ts`; los reportes de esta intervención se conservan en `.pcbqa-state/incrementos-alcance-20261206/reglas-canario/`. Esto verifica carga, no integridad de señal ni un perfil de fabricante aprobado.

## Cómo agrega el agente una interfaz rápida

1. **Fuente disponible.** Confirma en la hoja de datos del procesador o módulo que la interfaz existe, en qué pines y con qué reglas propias. Las reglas del fabricante de la fuente mandan sobre las generales.
2. **Ficha.** Carga la ficha de `interfaces.json`. Si un valor obligatorio está `Supuesta`, la entrega queda en revisión humana.
3. **Ubicación.** Conector en el borde y lo más cerca posible de la fuente: un tramo corto reduce todos los riesgos.
4. **Bloque.** Inserta el bloque validado: conector, protección ESD, condensadores de acoplo, filtro y ruteo de los pares.
5. **Unión.** Rutea solo el tramo entre el bloque y la fuente, con la clase de red de la interfaz.
6. **Verificación.** DRC con las reglas de la plantilla, verificadores propios y comparación con la revisión anterior.
7. **Entrega.** Lista de lo comprobado, de lo pendiente (simulación del canal, EMC, prueba en hardware) y de los datos `Supuesta` usados.

## Autonomía por interfaz

Usa los niveles de [C2](../../docs/pcbqa/CONOCIMIENTO-PRACTICO.md#c2-autonomía-del-agente-por-tipo-de-cambio).

| Nivel | Requisito para alcanzarlo |
| ----- | ------------------------- |
| C · Solo asiste | Estado actual de todas las interfaces de esta carpeta |
| B · Propone y una persona revisa | Ficha sin valores obligatorios `Supuesta`, bloque extraído de un diseño probado, reglas de DRC que KiCad acepta y evaluaciones del agente aprobadas |
| A · Aplica sola en copia | Varias placas fabricadas con esa interfaz que pasaron su prueba en hardware |

**Quitar** una interfaz no necesita subir de nivel: se borra el bloque, se limpian las redes que quedan sueltas y se verifica.

## Fuentes

| ID | Documento | Marca |
| -- | --------- | ----- |
| CM4-DS | Raspberry Pi, *Compute Module 4 datasheet*, Release 4, 30/06/2026, §2.2–2.8 y §2.11 ([PDF](https://datasheets.raspberrypi.com/cm4/cm4-datasheet.pdf)) | `V`: leído en el texto el 2026-12-06 |
| TI-HS | Texas Instruments, *High-Speed Interface Layout Guidelines*, SPRAAR7J, revisado en febrero de 2023 ([PDF](https://www.ti.com/lit/an/spraar7j/spraar7j.pdf)) | `V`: §3 es general. Las tablas del apéndice A son **por procesador de TI**; usarlas solo si la fuente no publica sus propios límites |
| CM4IO-DS | Raspberry Pi, *CM4 IO Board datasheet* ([PDF](https://datasheets.raspberrypi.com/cm4io/cm4io-datasheet.pdf)); esquemas hechos en KiCad 5.99 | `Extraída`: piezas usadas en el diseño |

Las normas de HDMI, PCIe y MIPI son de pago o solo para miembros. Las de USB se descargan gratis desde USB-IF y deben reemplazar los valores `Supuesta` de USB-C.
