# DRC: prototipos industriales personalizados

Guion propuesto para tres minutos entre pitch y demo. El caso usa el constructor `temperatura-usb`; las prestaciones del dispositivo físico siguen pendientes. La [arquitectura](BASE-ARQUITECTURA-INDUSTRIAL.md) describe la base ejecutable y su alcance.

## Mensaje que debe quedar

DRC conecta una necesidad de prototipado industrial con un proyecto electrónico editable y comprobaciones trazables. El usuario define la necesidad; el sistema propone dentro de su catálogo, construye copias CAD y muestra evidencia.

El cliente inicial propuesto es un equipo de desarrollo o integrador que adapta electrónica para un piloto industrial. Es una hipótesis comercial, no evidencia de clientes, ventas o demanda medida.

## Recorrido cronometrado

| Tiempo | Pantalla | Voz |
| --- | --- | --- |
| 0:00–0:20 | Necesidad: monitorear temperatura en un equipo | «Cada instalación tiene restricciones distintas. Para probar una idea de instrumentación hay que traducir esa necesidad a componentes, conexiones y una placa que encaje.» |
| 0:20–0:40 | Pedido y medidas | «DRC busca hacer más accesible ese primer prototipo industrial. Pedimos una placa de monitoreo térmico de 80 por 55 milímetros, alimentada por USB y sin accionar cargas.» |
| 0:40–1:05 | Construcción con fases reales | «El sistema organiza los requisitos, compone la electrónica disponible y ejecuta herramientas CAD. Las decisiones abiertas quedan como hipótesis.» |
| 1:05–1:35 | PCB generada, componentes y contorno | «Aquí está el proyecto generado para el pedido. La geometría proviene de su archivo KiCad. Podemos inspeccionar sus componentes y sus dimensiones.» |
| 1:35–2:05 | Reportes de la revisión vigente | «Las comprobaciones las hacen los motores. Mostramos su resultado y lo que no se comprobó: esta revisión CAD todavía necesita firmware, diseño mecánico y pruebas físicas.» |
| 2:05–2:30 | Descargar y abrir proyecto | «Entregamos archivos editables y evidencia para continuar el desarrollo y revisar cada decisión. Una modificación genera otra revisión y vuelve a medirse.» |
| 2:30–3:00 | Resultado y visión | «Nuestra visión es desarrollar prototipos industriales personalizados desde sus requisitos. Hoy demostramos la electrónica de un caso concreto. La base conecta requisitos, CAD y verificación, y permite incorporar nuevas familias mediante constructores y pruebas propios.» |

## Qué debe demostrar cada criterio

- **Impacto (35%):** necesidad reconocible de un equipo industrial y entrega útil para continuar ingeniería. No atribuir ahorro de tiempo/dinero sin medir un proceso comparable.
- **Creatividad (25%):** transformación visible de una necesidad en un artefacto personalizado, con restricciones y evidencia en el mismo recorrido.
- **Funciona (25%):** ejecutar el software, recuperar la revisión, consultar resultados y descargar un proyecto íntegro. Separar funcionamiento del software de validación funcional del hardware.
- **Complejidad técnica (15%):** hacer visible la conexión entre contexto del agente, generador CAD, autorruteo, motores y trazabilidad; evitar explicar toda la arquitectura durante la demo.

## Preparación y respaldo

1. Ensayar el prompt exacto y el proveedor elegido. Un ejecutable detectado no prueba que responda el agente.
2. Comprobar los archivos descargados y abrir el proyecto antes de presentar.
3. Dejar una corrida previa del mismo caso como respaldo, identificada como registrada. Nunca presentar una reproducción como ejecución en vivo.
4. Si se muestra una carcasa o un equipo conceptual, rotular su carácter conceptual. La vista de una PCB no demuestra encaje, protección ambiental ni certificación industrial.
5. Congelar el código y ensayar con cronómetro. Una sola generación en vivo; la personalización aparece en el pedido inicial.

El pitch dice «prototipo industrial» como propósito del desarrollo. No afirma que el constructor actual entregue un equipo industrial instalado, certificado o listo para fabricar.
