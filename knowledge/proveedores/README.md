# Proveedores de PCB y piezas mecánicas

Consulta de páginas públicas el **5 de diciembre de 2026**, hora de Santiago de Chile. Dos servicios de fabricación en Estados Unidos. El [registro de evidencia](evidencia/servicios.md) vincula cada precio, capacidad y plazo con su fuente. Ninguno de los fabricantes ha revisado el diseño sintético ni emitido una oferta para él.

| Servicio | Referencia pública de precio | Desde el pedido o archivo listo hasta el despacho | Después del despacho |
| --- | --- | --- | --- |
| OSH Park · PCB estándar de dos capas | 5 dólares por pulgada cuadrada del rectángulo envolvente, por tres copias idénticas. | 9–12 días calendario. El fabricante envía pedidos a producción a diario. | USPS First Class en EE. UU., típicamente 1–5 días hábiles. Para International First Class, la tabla publica 2–4 semanas y fecha ese dato en 2021. |
| SendCutSend · corte láser de chapa 5052-H32 | Ejemplo de su catálogo, con desbarbado, $11,21 por unidad al pedir una. Precio de la pieza propia pendiente. | Generalmente 2–4 días hábiles desde archivos aptos para corte, en servicio estándar. | Depende del paquete y destino. Solo entrega directa en EE. UU. y Canadá. |

## Caso DFx · panel frontal y placa indicadora

El conjunto de ejemplo lleva una PCB desnuda de 50,8 × 25,4 mm detrás de un panel plano de aluminio de 90 × 60 mm. Las dos piezas tienen dos orificios de montaje de diámetro nominal 4,0 mm, con centros separados 36 mm. La referencia común para comparar sus vistas frontales es el punto medio entre los dos centros. El catálogo describe las comprobaciones que se harían sobre archivos CAD. Los valores siguientes son entradas de diseño y resultados esperados.

| Revisión propuesta | Dato de entrada | Decisión esperada y motivo |
| --- | --- | --- |
| A · placa | Pista de 0,14 mm. Separación mínima entre pistas de 0,20 mm. | Devolver a diseño. La pista está por debajo del mínimo publicado de 0,1524 mm aunque la separación lo respeta. |
| A · panel | El contorno exterior del DXF queda abierto en una esquina por 0,20 mm. | Devolver a diseño. El proveedor exige trayectorias cerradas. La tolerancia del corte físico no autoriza una abertura en el archivo. |
| B · cambios propuestos | Llevar la pista a 0,20 mm y conservar la separación de 0,20 mm. Cerrar el contorno del panel uniendo sus extremos en CAD. | Las dos causas de devolución deberían desaparecer. Antes de liberar, revisar los archivos exportados, el resto de las reglas de cada servicio y la coincidencia del patrón de montaje. |

Para evaluar el montaje faltan el diámetro efectivo de los elementos de fijación, las tolerancias de posición y diámetro de ambas piezas y la holgura funcional requerida. La coincidencia nominal de centros solo permite superponer los dibujos. Para la ficha se eligió un panel de 1,60 mm en aluminio 5052-H32, sin pliegues ni roscas. Su geometría, espesor y cantidad difieren del ejemplo de precio del fabricante.

El [catálogo de comprobaciones](catalog.json) contiene un protocolo por servicio. Ambos tienen estado **documentado** y nivel **comprobación CAD**. La lectura de fuentes y la validación del JSON respaldan la documentación. Faltan los archivos CAD, sus resultados y la confirmación del proveedor.

## Preparación para cotizar

La [ficha de preparación](ficha-cotizacion.md) identifica las revisiones, cantidades, archivos y condiciones pendientes. La oferta firme requeriría una propuesta identificada y fechada del proveedor que cubra la revisión exacta, la cantidad, los plazos, los conceptos incluidos y su vigencia.
