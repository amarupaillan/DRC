# Evidencia pública por servicio

Lectura de páginas primarias el **2026-12-05** (America/Santiago). Se registran las condiciones publicadas en esa consulta. Las fechas propias de los datos históricos se indican aparte.

## OSH Park · 2 Layer Prototype Service

| Campo | Dato publicado y alcance | Fuente |
| --- | --- | --- |
| Fabricación | Estados Unidos. PCB desnuda, dos capas de cobre de 1 oz, FR-4 de 1,6 mm nominales y acabado ENIG. | [Especificación del servicio](https://docs.oshpark.com/services/two-layer/) · [Placas desnudas](https://oshpark.com/) |
| Reglas seleccionadas | Ancho de pista y separación mínima de 0,1524 mm. Anillo anular mínimo de 0,127 mm. Taladro mínimo de 0,254 mm. Distancia mínima del cobre al borde nominal de 0,381 mm. | [Copper Specifications y Drill Specifications](https://docs.oshpark.com/services/two-layer/) |
| Precio, moneda y cantidad | Tarifa publicada de $5 por in² por tres copias del mismo diseño. Admite múltiplos de tres. Se factura el rectángulo envolvente. La tarifa muestra el signo $; el blog del fabricante identifica USD en un ejemplo histórico de tres PCB desnudas de dos capas. Moneda final y cargos del pedido pendientes de oferta. | [Precio y cantidad](https://docs.oshpark.com/services/two-layer/) · [Área facturable](https://docs.oshpark.com/submitting-orders/board-outline/) · [Ejemplo en USD, 2018](https://blog.oshpark.com/2018/11/28/digital-video-for-fgpas-over-pm/) |
| Fabricación y despacho | Envío diario de órdenes a producción. Duración aislada de fabricación pendiente. El proveedor publica 9–12 días calendario desde el pedido hasta el despacho. | [Turn Times](https://docs.oshpark.com/services/two-layer/) |
| Tránsito y condiciones | Tras el despacho, USPS First Class nacional suele tardar 1–5 días hábiles. La estimación internacional First Class de 2–4 semanas está fechada el 18 de junio de 2021. La modalidad disponible para un destino concreto, el tránsito actual y cualquier cargo de importación quedan pendientes. | [Tabla de transporte](https://docs.oshpark.com/submitting-orders/shipping-information/) |
| Archivos | La portada admite diseños KiCad o un ZIP de Gerber, entre otros. El fabricante usa la capa de contorno para determinar las dimensiones facturables. | [Formatos admitidos](https://oshpark.com/) · [Contorno](https://docs.oshpark.com/submitting-orders/board-outline/) |

### Ejemplo aritmético de la tarifa · únicamente para tres copias

**P = r × L × W / u²**. P es el importe ilustrativo del lote en dólares. L y W son los lados del rectángulo envolvente en metros. u es la longitud en metros de una pulgada (0,0254 m exactamente). El cociente de áreas cuenta cuadrados de una pulgada y r es el importe por uno de esos cuadrados para tres copias (5 dólares). La moneda es una unidad comercial ajena al SI. [Área del contorno](https://docs.oshpark.com/submitting-orders/board-outline/) · [Tarifa](https://docs.oshpark.com/services/two-layer/) · [Definición de la pulgada, NIST](https://www.nist.gov/pml/owm/si-units-length)

**Dominio.** Un diseño, un lote de tres y el servicio estándar descrito. L y W positivos, dentro del tamaño admitido. La cuenta solo ilustra la base de fabricación, antes de impuestos, transporte u otros cargos. **Ejemplo.** Con L de 0,0508 m y W de 0,0254 m, el rectángulo ocupa dos pulgadas cuadradas y P es 10 dólares por las tres placas. **Contraejemplo.** En una placa en L con la misma envolvente, descontar el recorte subestimaría el área facturable. Una PCB de cuatro capas requiere su propia tarifa.

## SendCutSend · corte láser de aluminio 5052-H32

| Campo | Dato publicado y alcance | Fuente |
| --- | --- | --- |
| País y capacidad | Fabricación en Estados Unidos. Entre los espesores de 5052-H32 aptos para corte láser están 1,60 y 4,75 mm. La ficha anuncia tolerancia de corte de ±0,005 in (±0,127 mm). | [Fabricante](https://sendcutsend.com/about-us/) · [Material y tolerancia](https://sendcutsend.com/materials/5052-aluminum/) |
| Geometría y archivo | DXF admitido. Preparar a escala real y con trayectorias de corte cerradas. Unir extremos abiertos y eliminar segmentos duplicados antes de exportar. | [Guía de preparación para corte](https://sendcutsend.com/guidelines/sheet-cutting/) |
| Precio de referencia | Ejemplo publicado de una pieza de 3,6 × 2,5 in, aluminio 5052 de 0,187 in, cortada y desbarbada. El fabricante muestra $11,21 por unidad para una pieza y $5,58 por unidad para diez. El importe depende de geometría, material, cantidad y operaciones. | [Ejemplo de precio por cantidad](https://sendcutsend.com/) · [Política de precios](https://sendcutsend.com/pricing/) |
| Moneda | El ejemplo de piezas imprime «$». El proveedor sí especifica USD en el flete a Canadá. Queda pendiente la confirmación explícita del código de moneda para la pieza cotizada. | [Ejemplo de piezas](https://sendcutsend.com/) · [Flete en USD](https://sendcutsend.com/shipping/) |
| Fabricación y despacho | La página de material indica 2–4 días de producción sin calificar el tipo de día. La política estándar indica despacho generalmente en 2–4 días hábiles desde la recepción de archivos aptos para corte. Ambas ventanas se solapan. Acabados, volumen o correcciones del archivo pueden ampliar el plazo. | [Production Time](https://sendcutsend.com/materials/5052-aluminum/) · [When will my order ship?](https://sendcutsend.com/shipping/) |
| Tránsito y destino | Solo EE. UU. y Canadá. Para Canadá publica tránsito de 2–4 días y flete desde USD 19 en pedidos desde $39. Para EE. UU. publica envío gratuito desde $39 sujeto a condiciones de bulto y modalidad. Precio y fecha de entrega del caso pendientes. Un destino directo en Chile queda fuera de cobertura. | [Shipping y Additional FAQs](https://sendcutsend.com/shipping/) |

La tolerancia publicada corresponde al proceso de corte. El espesor de chapa, la posición relativa de los taladros y el ajuste del conjunto requieren criterios propios. No se calculó un presupuesto mecánico a partir del ejemplo de catálogo.
