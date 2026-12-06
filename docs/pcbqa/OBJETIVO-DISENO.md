# Objetivo: diseño autónomo de placas

Decidido el 2026-12-06. Este documento reemplaza el objetivo de [`ROADMAP.md`](ROADMAP.md). El bucle de QA que ya construimos no se descarta: pasa a ser la etapa de verificación de este flujo.

## 1. Qué cambia

| Antes | Ahora |
| ----- | ----- |
| El usuario trae una placa y el sistema la revisa | El usuario describe lo que necesita y el sistema diseña la placa |
| El agente propone correcciones a un diseño ajeno | El agente diseña, verifica, corrige y propone mejoras de eficiencia |
| Panel de hallazgos | Vista 2D y 3D de la placa que se arma y se prueba frente al usuario |

**Objetivo en una frase:** una persona sin equipo de ingeniería describe su producto, y el sistema entrega una placa diseñada (componentes, conectores, esquema y layout), verificada con motores reales y con sus posibles mejoras medidas. Después la persona ajusta dimensiones u otros detalles y el sistema vuelve a verificar.

## 2. Alcance honesto: qué placa diseñamos primero

La investigación que ya tenemos marca un límite claro ([`CONOCIMIENTO-PRACTICO.md` A8](CONOCIMIENTO-PRACTICO.md#a8-lo-que-enseña-la-investigación-con-agentes)):

- **Lo que se puede automatizar hoy:** placas de 2 a 4 capas con microcontrolador o módulo (ESP32, RP2040, STM32), USB-C, batería, reguladores, sensores, actuadores y conectores comunes. Señales lentas o de velocidad media.
- **Interfaces rápidas solo con bloques probados:** una placa base de Compute Module (HDMI, Ethernet, USB, PCIe, MIPI) se compone copiando bloques ruteados de la CM4 IO y la CM5 IO; el sistema no diseña esos pares, solo los une (§5).
- **Lo que no:** una placa madre de servidor (DDR5, PCIe Gen5, VRM de CPU). Requiere guías de plataforma bajo NDA, simulación de integridad de señal y laboratorio. Queda como meta de largo plazo, fuera del camino crítico.

«Placa madre» en este documento significa **la placa principal del producto del usuario**, no una placa de servidor. Si el equipo quiere apuntar a servidores desde el inicio, hay que decidirlo explícitamente (ver §9).

## 3. El flujo de punta a punta

| # | Etapa | Qué hace | Quién decide | Salida |
| - | ----- | -------- | ------------ | ------ |
| 1 | **Entender** | Entrevista al usuario y llena la [ficha de producto](CONOCIMIENTO-PRACTICO.md#a9-plantilla-ficha-de-producto). Lo que falta se pregunta | Usuario | Ficha con cada valor y su origen |
| 2 | **Traducir** | Convierte la ficha en requisitos técnicos: bloques, rieles de potencia, interfaces, conectores, envolvente, número de capas. Cada requisito cita la regla de la base de conocimiento que lo justifica | Skill, con la base | Lista de requisitos medibles |
| 3 | **Viabilidad** | Cierra presupuestos de potencia, área y costo. Si no cierran, propone concesiones | Usuario aprueba concesiones | Requisitos viables |
| 4 | **Elegir componentes** | Busca cada componente con disponibilidad y hoja de datos (LCSC, DigiKey, Mouser o Nexar, con fecha). Nunca de memoria | Skill | BOM con fuente por línea |
| 5 | **Esquema como código** | Ensambla bloques del catálogo (SKiDL o atopile) y genera la netlist de KiCad | Skill | Esquema y netlist |
| 6 | **Placa** | Contorno desde la envolvente, ubicación de conectores fijos, ubicación del resto y ruteo con autorruteador | Motor + skill | `.kicad_pcb` |
| 7 | **Verificar** | ERC, DRC, perfil del fabricante y cálculos (ancho de pista, térmico). Es el bucle de QA actual | Motor | Reporte con evidencia |
| 8 | **Iterar** | Corrige lo que falló en una nueva revisión y vuelve a 7, con límite de intentos | Skill, motor decide | Revisión sin hallazgos o estado entregado al usuario |
| 9 | **Mejorar** | Propone variantes más eficientes (área, capas, vías, costo) y las mide contra la base | Usuario elige | Variantes comparadas |
| 10 | **Ajustar** | El usuario cambia dimensiones o requisitos; se repite desde la etapa afectada (ver [C3](CONOCIMIENTO-PRACTICO.md#c3-qué-repetir-después-de-cada-cambio)) | Usuario | Nueva revisión verificada |

Las etapas 7 a 9 ya existen en el roadmap (H0 a H5). Lo nuevo son la 1 a la 6 y la 10.

## 4. La skill que diseña

Una sola skill orquesta el flujo. No contiene conocimiento eléctrico: lo consulta. Así la base de conocimiento crece sin reescribir la skill.

```
skill disenar-placa
├── entender      → ficha de producto (pregunta, no inventa)
├── traducir      → requisitos, citando CONOCIMIENTO-PRACTICO.md
├── componentes   → herramienta de búsqueda de distribuidor (MCP o API)
├── esquema       → catálogo de bloques como código → netlist
├── placa         → kicad-cli + autorruteador, cada uno como proceso aparte
├── verificar     → adaptadores actuales (DRC, ERC, cálculos)
└── comparar      → compare.ts actual (hallazgos y métricas entre revisiones)
```

Reglas de la skill:

1. **Cada decisión técnica cita su origen:** requisito del usuario, regla de la base (con su marca de confianza) o hoja de datos. Sin origen, la decisión no se toma; se pregunta.
2. **Un dato `Supuesta` puede orientar el diseño, pero no lo aprueba.** El reporte final lista qué decisiones se apoyan en datos no verificados.
3. **El motor decide si pasa.** La skill nunca declara que una placa funciona.
4. **Ubicación y ruteo no los hace el modelo a mano.** Los modelos fallan en razonamiento espacial (PCB-Bench); el modelo fija restricciones (zonas, conectores en el borde, separaciones) y el autorruteador traza.
5. **Nada se fabrica ni se compra sin aprobación humana.**
6. **Cada capacidad es un servicio del servidor**, no lógica dentro de la skill, para que la misma acción esté disponible desde la interfaz, MCP y tareas programadas.

## 5. Piezas y su estado

### Placa por bloques probados

Un motor compone placas del nivel de la CM4 IO con bloques sacados de la CM4 IO y la CM5 IO de Raspberry Pi (`pcb extraer-referencia`, `pcb disenar`, `pcb verificar-diseno`, `pcb evaluar-diseno`). Detalle en [`knowledge/diseno/`](../../knowledge/diseno/README.md); números en sus [casos](../../knowledge/diseno/casos.md).

| # | Pieza | Estado |
| - | ----- | ------ |
| 1 | Esqueleto mecánico | Hecho: contorno rectangular con radio y agujeros, desde la ficha o la referencia. Datos de la HAT y la HAT+ en [`plantillas/hat.json`](../../knowledge/diseno/plantillas/hat.json). Falta dibujar sus ranuras de cámara y pantalla |
| 2 | Biblioteca de piezas verificadas | Extraída: 60 líneas de piezas de la CM4 IO y 37 de la CM5 IO, con MPN y fabricante. Falta cruzar los pines con las hojas de datos |
| 3 | Bloques de la CM4 IO y la CM5 IO | Hecho: 25 y 23 bloques, con piezas y puertos ([bloques.md](../../knowledge/interfaces/bloques.md)) |
| 4 | Esquema por composición | Caso acotado de cámaras CM4/CM5: subconjunto de instancias y bibliotecas nativas, con ERC/paridad reales. CM5 sin diferencias de paridad; CM4 y ERC conservan hallazgos. Otras composiciones siguen sin esquema |
| 5 | Ubicación | Hecho: bloques con conector a su borde, interiores cerca de su lugar en la referencia |
| 6 | Ruteo | Se copia el ruteo de bloques. El adaptador de producto ensaya Freerouting en hijas y protege las seis señales CSI del caso cámara. Importación SES y reglas comprobadas; quedan desconexiones y otras interfaces sin verificar. No es un autorruteador de pares rápidos |
| 7 | Apilado, reglas y verificadores | Valores de referencia y fabricante en [apilado.md](../../knowledge/interfaces/apilado.md). Carga de 14 reglas comprobada con canario en KiCad 10.0.8; DRC/ERC reales de las portadoras compuestas conservan hallazgos. Verificadores propios y DRC tienen alcances distintos |
| 8 | Evaluación | Hecho: la ida y vuelta de la CM4 IO conserva 247 de 247 redes y 151 de 151 posiciones |

**Avance y pendientes:** el [caso de cámaras y encaje](CAMARAS-ENCAJE-APRENDIZAJE.md) ya genera un subconjunto de esquema nativo, ensaya Freerouting y ejecuta DRC/ERC/paridad con KiCad 10.0.8. El cierre eléctrico sigue abierto: la hija CM5 conserva seis desconexiones de +5 V y hallazgos de otras interfaces; el esquema mantiene cables y etiquetas por limpiar. Se conserva una fuente por placa. Mezclar CM4/CM5, generalizar el esquema a otros bloques, completar los mapas de pines restantes y dibujar las ranuras HAT siguen pendientes. El [prompt previo](prompts/PC-EJECUCION-DISENO.md) requiere contrastarse con este estado.

### Otras piezas

| Pieza | Para qué | Estado |
| ----- | -------- | ------ |
| Catálogo de bloques como código | USB-C, batería y carga, reguladores, MCU con Wi-Fi, sensores comunes. Cada bloque con hoja de datos, diseño de referencia y prueba de primer encendido | Elegido en la investigación; nada escrito |
| Búsqueda de componentes | Disponibilidad, precio y hoja de datos con fecha | No existe |
| Perfil de fabricante | Reglas del fabricante como `.kicad_dru` | Capacidades de JLCPCB en [notas-fabricacion.md](../../knowledge/diseno/notas-fabricacion.md); falta aprobar el perfil (A7) como reglas |
| Exportador visual | 2D por capa y modelo 3D por revisión | 3D de nivel 1 para cualquier `.kicad_pcb`, con cajas en vez de modelos (`pcb escena3d`, [BIBLIOTECA-3D §4](BIBLIOTECA-3D.md#4-estado)) |
| Evaluaciones de la skill | Casos de ficha → placa, con HWE-Bench y nuestras fichas (termostato, sensor con batería) | No existe |

## 6. Frontend: la placa en 2D y 3D

Detalle de la biblioteca de modelos, el método de capas como texturas y los tres niveles de vista (inmediata, horneada con Blender en el servidor y render fotográfico): [`BIBLIOTECA-3D.md`](BIBLIOTECA-3D.md).

La vista principal muestra la placa mientras se diseña y se prueba. Mismo archivo, dos vistas.

**De dónde salen los datos.** La escena 3D se arma directo del `.kicad_pcb` con el conversor propio, sin KiCad instalado. Los modelos de componentes salen de la biblioteca ([BIBLIOTECA-3D §3](BIBLIOTECA-3D.md#3-biblioteca-de-modelos)); el GLB que exporta `kicad-cli pcb export glb` queda como comparación y como fuente de modelos. El cliente nunca corre KiCad.

**Cómo se ve.**

- Sustrato con máscara de soldadura verde, cobre expuesto dorado (acabado ENIG) y pistas de cobre visibles bajo la máscara.
- Chips y conectores con su modelo 3D; serigrafía blanca.
- Cambio entre 2D (capas, como plano) y 3D (perspectiva, orbitable).
- Los hallazgos del DRC se marcan sobre la placa en su coordenada; al elegir uno, la cámara va hacia él.

**Animaciones, con una regla del proyecto encima.** La aplicación base (T3 Code) prohíbe animaciones que repinten continuamente porque saturan la GPU en pantallas de alta frecuencia. Por eso todas las animaciones son **transiciones con principio y fin**, disparadas por un evento:

| Evento | Animación |
| ------ | --------- |
| Nueva revisión generada | La placa se arma por capas: sustrato, cobre, máscara, componentes que bajan a su lugar |
| Verificación en curso | Se resalta el bloque o la red que se está comprobando |
| Hallazgo | La cámara se acerca y la zona se marca en rojo |
| Variante comparada | Transición entre revisión A y B con las diferencias marcadas |

Fuera de esas transiciones la escena no se vuelve a dibujar (render bajo demanda). Nada de rotación automática infinita ni brillos en bucle.

**Tecnología:** three.js directo, sin `@react-three/fiber`, en `src/components/pcbqa/placa3d/`, con render bajo demanda. three.js y el conversor se descargan solo al abrir una vista 3D.

**Superficies:** web y escritorio muestran 2D y 3D. En móvil, la primera versión muestra el 2D (SVG) y el estado de cada etapa; el 3D en móvil se decide después de medir rendimiento.

## 7. Qué se mantiene del roadmap

- Las seis reglas de [`ROADMAP.md`](ROADMAP.md#reglas-que-nadie-rompe) siguen vigentes. La regla 2 («la revisión original no cambia») ahora protege cada revisión generada: un ajuste crea una revisión nueva.
- El contrato `pcbqa.v1`, el DRC y la comparación A → B son la etapa 7 y 8 sin cambios.
- H2 (métricas de eficiencia) y H5 (optimización multi-objetivo) son la etapa 9.
- Los niveles de autonomía de [C2](CONOCIMIENTO-PRACTICO.md#c2-autonomía-del-agente-por-tipo-de-cambio) se aplican a lo que el sistema diseña: lo que C2 deja como «solo asiste» (radio y antena, memoria DDR, pares diferenciales rápidos, regulador principal, red eléctrica) no se diseña solo.

## 8. Hitos nuevos

Se suman antes de los hitos existentes; H0 (sprint) no cambia. Las pruebas concretas para llegar a cada hito y el aprendizaje a partir de sus resultados están en [`PLAN-PRUEBAS-AGENTE.md`](PLAN-PRUEBAS-AGENTE.md), y el orden completo de trabajo en [`ROADMAP-DISENO.md`](ROADMAP-DISENO.md).

**D1 · De ficha a requisitos.** La skill entrevista, llena la ficha y produce requisitos con su origen. Sin placa todavía. *Aceptación:* con tres fichas de ejemplo, cada requisito cita su fuente y nada se inventa (lo desconocido queda como pregunta).

**D2 · De requisitos a esquema.** Cinco bloques del catálogo como código y un esquema generado que pasa ERC. *Aceptación:* el esquema de una ficha simple (sensor con batería y Wi-Fi) pasa ERC sin intervención.

**D3 · De esquema a placa verificada.** Contorno, ubicación, ruteo y DRC limpio con el perfil del fabricante. *Aceptación:* la placa de D2 sale sin hallazgos o con su estado entregado tras el límite de intentos.

**D4 · Vista 2D y 3D.** La revisión de D3 se ve en la web con las transiciones de §6. *Aceptación:* sin repintado fuera de las transiciones (medido con el perfilador del navegador).

**D5 · Ajuste y mejora.** El usuario cambia una dimensión, el sistema rediseña desde la etapa afectada y compara con la revisión anterior. Une con H2 y H5.

## 9. Qué hace cada persona con el nuevo foco

Reparto propuesto según los carriles de [`OWNERSHIP.md`](OWNERSHIP.md). Lo que esté en curso del sprint (H0) se termina primero: el DRC real y la comparación A → B son la base de la etapa 7.

| Persona | Carril | Pasos en orden | Hito |
| ------- | ------ | -------------- | ---- |
| **Benjamín Caldera** | Arquitectura e integración | 1. Cerrar C2 del sprint. 2. Escribir la skill `disenar-placa` (§4) con sus reglas y etapas. 3. Extender el contrato con ficha, requisito (con origen) y revisión generada (con revisión de origen). 4. Decidir SKiDL o atopile con Hitschfeld. 5. Integrar D1 → D3 de punta a punta | D1, D2 |
| **Eduardo Hitschfeld** | Servidor, KiCad y API | 1. Cerrar E1 y E2 del sprint. 2. Servicio de búsqueda de componentes (distribuidor con fecha de consulta). 3. Correr en el PC de ejecución las placas que compone `pcb disenar`: Freerouting con `rutear_freerouting.py` y DRC de KiCad 10 ([prompt](prompts/PC-EJECUCION-DISENO.md)). 4. Medir el autorruteador (licencia, calidad en 2 y 4 capas). 5. Exportar SVG por capa y GLB por revisión | D3 |
| **Amaro Guayllán** | UX/UI | 1. Cerrar A1 y A2 del sprint. 2. Diseñar el flujo de entrevista (ficha) y el avance por etapas en la interfaz. 3. Actualizar el [mockup](mockup/index.html) con la vista 2D/3D. 4. Construir la vista 3D con render bajo demanda y las transiciones de §6. 5. Medir que no haya repintado fuera de las transiciones | D4 |
| **Benjamín Fiora** | Requisitos, evaluación y evidencia | 1. Cerrar F1 y F2 del sprint. 2. Escribir tres fichas de ejemplo (sensor con batería y Wi-Fi, termostato, una más). 3. Especificar los cinco primeros bloques del catálogo: hoja de datos, diseño de referencia y prueba de primer encendido. 4. Aprobar el perfil de fabricante (A7) como reglas. 5. Escribir las evaluaciones de la skill: ficha → requisitos con fuente, y que diga «no sé» cuando falte un dato | D1, D2 |

Cada persona confirma o corrige su fila en el issue del equipo antes de empezar. Qué persona corresponde a qué carril sigue sin verificar (ver [handoff/07](handoff/07-decisiones-abiertas-y-discrepancias.md)).

## 10. Decisiones abiertas

1. **Tipo de placa del primer caso.** Propuesta: sensor con batería y Wi-Fi (ficha ya escrita en la investigación). Alternativa: apuntar a servidores, lo que requiere NDA y queda fuera del alcance automatizable.
2. **Lenguaje de circuito como código:** SKiDL (Python, genera netlist KiCad) o atopile (lenguaje propio, más estructurado). El esquema de la placa por bloques se hará con SKiDL; falta elegir para el catálogo.
3. **Autorruteador:** Freerouting 2.6.0 con intercambio Specctra DSN/SES, ya integrado en `rutear_freerouting.py`. Falta confirmar su licencia, correrlo y medir su calidad en 2 y 4 capas.
4. **API de componentes:** cuál distribuidor y con qué cuenta.
5. **Rutas nuevas en `OWNERSHIP.md`:** la skill, el catálogo de bloques y la vista 3D necesitan ruta y dueño cuando se cree el código.
