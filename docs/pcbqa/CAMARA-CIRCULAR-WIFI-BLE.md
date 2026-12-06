# Modelo circular de cámara con Wi-Fi y sensores BLE

Fecha: 6 de diciembre de 2026. Base remota de código: `origin/main efbf65e`. Modelo candidato creado por encargo del usuario; la fabricación y el funcionamiento todavía requieren comprobaciones.

## Decisiones del modelo

El usuario pidió una cámara con Wi-Fi, conexión a sensores Bluetooth y PCB circular, y delegó alimentación y dimensiones al diseñador. Se elige una primera revisión de **60 mm de diámetro**, alimentación **USB-C de 5 V** y el circuito publicado **Seeed XIAO ESP32-S3 Sense v1.51** como referencia. Es una derivación circular de un diseño existente, con su atribución CC BY-SA 4.0 y sus hallazgos conservados.

El diámetro es una decisión del diseñador para esta candidata. Se obtiene de una comprobación geométrica del circuito conservado, con el USB en el borde; no se atribuye al usuario ni demuestra el encaje en una carcasa. Las cotas de fabricación, los agujeros y la envolvente del conjunto montado siguen pendientes.

Esta primera distribución conserva el núcleo de la referencia junto al USB y deja área disponible en el resto del círculo. La optimización radial y el montaje de la cámara requieren una revisión posterior del layout y de la envolvente. El render y el CAD permiten revisar esa distribución directamente.

```mermaid
flowchart LR
  USB[USB-C · 5 V] --> P[Alimentación conservada de la referencia]
  P --> MCU[ESP32-S3R8 · flash y PSRAM de la referencia]
  CAM[Expansión Sense y cámara externa] <-->|J3 · DVP y SCCB| MCU
  S[Sensores BLE externos] <-->|Central BLE · cliente GATT| MCU
  MCU <-->|Wi-Fi 2,4 GHz| APP[Receptor de vídeo y datos]
  ANT[Antena externa U.FL] --- MCU
```

La placa principal contiene el procesador, memorias, alimentación, radio y conector J3. La expansión de cámara es una pieza externa del conjunto: no se declara que su sensor esté recreado dentro de la PCB circular. Se propone el conjunto Sense con cámara OV5640 de foco fijo, sujeto a identificación del lote y compatibilidad de su expansión y flexible. [Arquitectura, partes y fuentes primarias](CAMARA-WIFI-BLE-ARQUITECTURA.md).

## Comportamiento objetivo

- Capturar JPEG y transmitir imágenes por Wi-Fi como estación.
- Conectarse como central BLE/cliente GATT a sensores conocidos, leer o recibir notificaciones y asociar cada dato con su origen y tiempo.
- Evaluar inicialmente **640 × 480, 10 imágenes/s y dos sensores a una lectura/s**. Son objetivos propuestos para el ensayo; no son prestaciones medidas ni garantizadas.
- Registrar errores de captura, pérdidas, desconexiones, latencia, memoria libre, alimentación y temperatura durante el uso simultáneo.

Los sensores concretos y sus UUID, unidades, formato, seguridad y requisitos temporales están pendientes. El modelo requiere sensores BLE compatibles; ESP32-S3 no implementa Bluetooth Classic. Cámara y radios comparten recursos: la coexistencia debe ensayarse con el firmware y los dispositivos finales.

## Entregables y comprobación

La candidata conserva PCB, proyecto y esquema jerárquico de la referencia en una copia independiente. Su contorno se sustituye por un círculo nativo `Edge.Cuts`; se comparan pads, pistas, vías, huellas y zonas para detectar cambios no deseados. La referencia descargada permanece intacta.

La integración registra corridas DRC/paridad y ERC con manifiestos y hashes, y permite abrir la revisión exacta en el visor y en Chat y agentes. El nombre canónico `board` usado por el motor se aplica sólo a copias y conserva una traza de las instancias del esquema. [Transporte e integración](CAMARA-WIFI-BLE-INTEGRACION.md).

DRC/ERC/paridad/netlist miden los archivos. El diámetro nativo y la cobertura de los ensayos se entregan por separado. Quedan abiertos la cámara física, el firmware, los perfiles de sensores, la alimentación bajo carga, la térmica, la antena, la coexistencia y el montaje. Los hallazgos de la fuente no desaparecen al cambiar el contorno.

## Modelo entregado y resultados

- Proyecto real en la biblioteca: `14d1f938-c36f-4259-938b-026dd144a995`.
- Revisión final: `60dc45c1-a43a-43bc-8461-f5007cd6599a`; corrida `run-20261206133727-4bcc9f`.
- PCB SHA-256: `d63d9319261eadd1eebc725a0404499494975e8aaf71cc225356e091dadd401c`.
- [Abrir Chat y agentes](http://127.0.0.1:3002/pcbqa/agentes?runId=run-20261206133727-4bcc9f&modo=testear).
- ZIP local: `.pcbqa-state/proyectos-importados/60dc45c1-a43a-43bc-8461-f5007cd6599a/proyecto-completo.zip`. Incluye proyecto, PCB, cuatro esquemas, atribución, manifiestos y evidencia del recorte de zonas. CRC y SHA-256 comprobados.

La revisión conserva semánticamente 71 huellas, 313 pads, 1398 pistas/vías y las propiedades de las 16 zonas. Se adaptan los contornos de cuatro planos GND al nuevo círculo y se recalculan sus rellenos. Una revisión independiente cargó una copia completa con KiCad 10.0.8 y verificó 22 566 vértices de relleno: margen mínimo al borde **0,5000215268 mm**, sin vértices por debajo del objetivo geométrico de 0,5 mm. La PCB y la documentación de la fuente permanecen intactas. Las reglas de la app mantienen el mismo hash que el padre, `5cf2a8e1…`; el digest `b88d1c92…` de la plataforma utiliza otro cálculo y también permanece igual dentro de su propio comparador.

| Comprobación ejecutada | Resultado de la revisión final |
| --- | --- |
| Contorno nativo | Círculo de 60 mm; medida analítica con cota superior en la grilla CAD de 1 nm |
| DRC | 200 entradas; entre ellas 3 `shorting_items` y 5 `clearance` heredadas alrededor de polígonos del USB que requieren revisión |
| Conexiones pendientes | 0 entradas `unconnected_items`; no demuestra funcionamiento |
| Paridad esquema–PCB | 74 entradas pendientes |
| ERC | 589 entradas pendientes |
| Netlist | Exportación real de KiCad; normalizar el nombre del proyecto conserva componentes y conexiones declaradas |
| Comparación frente al primer círculo | Comparable; 268 hallazgos permanecen y 6 cambian de posición; ninguno se declara resuelto ni nuevo |

El relleno simple dejó un margen insuficiente y se conservó como intento. También se rechazaron representaciones que cambiaban la serialización de reglas o mezclaban zonas nuevas con un encabezado antiguo: no se incorporaron como revisión final. [Revisión independiente y contraejemplos](CAMARA-WIFI-BLE-REVISION.md), [factibilidad y evidencia de motores](CAMARA-WIFI-BLE-FACTIBILIDAD.md).

La suite final se ejercitó por HTTP en el build local: DRC, ERC, paridad, netlist y geometría ejecutados, originales intactos. La inspección estática específica, encaje sin ficha, SPICE, Monte Carlo y banco permanecen sin ejecutar con motivos. Los cuatro controles de software terminaron con código 0: **311 pruebas pasaron**, una integración optativa omitida, typecheck, lint y build correctos. Lint conserva dos avisos anteriores en scripts de evidencia local.
