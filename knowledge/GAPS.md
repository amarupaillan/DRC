# Datos faltantes y límites

- **PCB-PROFILE-001.** Faltan esquema asociado, reglas de fabricante, restricciones del producto e intención de los extremos de pista. La prueba cubre dos pistas sintéticas y perfiles de reporte. La aceptación de una placa real requiere otros controles.
- **Evidencia física.** La tanda inicial se ejecutó en software. Mediciones de banco, certificados de material, evaluación normativa de un producto y cotizaciones firmes requieren evidencia adicional.

## Cola técnica tras la revisión

| Línea | Qué sigue abierto | Dato o condición para resolverlo |
| --- | --- | --- |
| DRC / ERC | Excepciones manuales por marcador, paridad entre esquema y PCB, zonas rellenadas, regresión entre versiones y reglas eléctricas del producto | Par esquema–placa coherente, política de exclusiones, configuración y versión objetivo. El barrido de 0,199–0,201 mm caracteriza únicamente dos segmentos rectos en 10.0.8. |
| Baja tensión | Dispersión del RC y comportamiento real de diodo/MOSFET | Distribuciones, correlaciones, condiciones térmicas e instrumentos de la aplicación. La simulación RC cuenta una sola vez con sus siete comparaciones. |
| SI / PI / EMC | Retorno, canal y acoplamiento en una PCB real; inmunidad, emisiones y seguridad del producto | Stackup, impedancias, tiempos de transición, espectro de carga, puertos, montaje, entorno, producto y mercado para fijar criterios aplicables. |
| Interfaces rápidas | Bloques extraídos, apilado del fabricante, reglas de DRC probadas en KiCad 10, verificadores propios y pruebas en hardware para USB, HDMI, Ethernet, PCIe y MIPI | Archivos de la CM4 IO en el PC de ejecución (IFZ-LINEA), tabla de impedancias del fabricante, especificación USB Type-C para las resistencias de CC y placa fabricada (IFZ-BANCO). [interfaces/](interfaces/README.md) |
| Mecánica | Respuesta forzada, tensiones locales y vida a fatiga | Apoyo real, masas, amortiguamiento, historial de carga, geometría de entallas y curvas del material con condiciones comparables. |
| Metrología | Aceptación de piezas fabricadas | Observaciones trazables, calibración, temperatura, correlación y regla acordada con quien recibe las piezas. |
| Materiales | Temperatura de unión, alabeo y confiabilidad de vías | Apilado construido, propiedades por eje y lote, pérdidas, condiciones térmicas de frontera y cupones representativos. |
| Proveedores | Precio final, impuestos, tránsito y aceptación de un diseño específico | Cantidad, destino, revisión de archivos y oferta vigente. Las consultas de esta tanda usan exclusivamente publicaciones del proveedor. |
| Digital | Resultados de síntesis, STA, CDC a nivel de sistema e implementación física | Parte FPGA, relojes, restricciones, interfaces y reporte de herramientas. |
