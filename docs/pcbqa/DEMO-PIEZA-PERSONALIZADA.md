# Demo: una PCB personalizada desde un solo prompt

Guion para presentar en vivo cómo el software pasa de una frase a un proyecto KiCad ruteado y medido. Cada paso dice qué se muestra, qué valor tiene y qué límite tiene. El valor y el límite se dicen juntos ([`PRESENTACION.md`](PRESENTACION.md) §6).

## Antes de presentar (5 minutos)

```sh
npm ci
npm run demo -- --verificar      # KiCad 10, pcbnew, Java 25, Freerouting 2.6.0 (hash), Claude Code
npm run demo                     # panel en http://127.0.0.1:3000/pcbqa/crear
```

- Si falta Java 25 o Freerouting: `npm run demo -- --instalar`. Descarga Freerouting 2.6.0 y comprueba su SHA256, y descarga un JRE Temurin 25 en `~/.cache/drc-java25`. KiCad 10 y Claude Code se instalan aparte.
- El planificador usa Claude Code local (`PCBQA_DISENO_PROVEEDOR=claude`). La interfaz muestra la etiqueta real («Claude Code local · sonnet · low») y cada mensaje del agente registra el modelo que lo produjo. Si se prefiere VibeProxy, arranca con `PCBQA_DISENO_PROVEEDOR=vibeproxy`. El sistema no cambia de proveedor por su cuenta.
- Haz un ensayo completo con el prompt 1. La primera compilación de Next tarda unos segundos; después cada prompt tarda lo indicado abajo.
- Deja abierta una pestaña con una corrida ya terminada como respaldo (selector «Tus ideas»).

## Prompts probados

Medidos el 2026-12-06 en una Mac con KiCad 10.0.8, sobre `origin/main` efbf65e5 más esta rama. Los tiempos son de esa corrida y de esa máquina.

| # | Prompt | Resultado medido | Tiempo |
|---|---|---|---|
| 1 | «Quiero un termómetro USB en una placa de 100 x 60 mm para el invernadero de mi casa, que muestre la temperatura en el computador.» | Receta `temperatura-usb`, 100 × 60 mm, 4 componentes, 11 segmentos, 0 conexiones pendientes. DRC y ERC sin entradas, sin diferencias de paridad | ~20 s |
| 2 | «Necesito un termómetro USB en una placa de 80 x 55 mm para medir la temperatura de mi bodega y verla en el computador. Se alimenta por el USB del computador.» | `temperatura-usb`, contorno medido en el archivo KiCad de 80,05 × 55,05 mm (incluye el ancho de línea del borde), 12 pistas. DRC y ERC sin entradas | 20 s |
| 3 | «Quiero un GPS USB para registrar recorridos de mi bicicleta y descargarlos después al computador, en una placa de 90 x 60 mm.» | `gps-usb` (SAM-M8Q + XIAO ESP32C3), 90 × 60 mm. DRC y ERC sin entradas, sin diferencias de paridad | 18 s |
| 4 (límite) | «Quiero una lámpara LED USB-C para leer de noche, con un interruptor.» | **No se crea la PCB.** Plan bloqueado: «No hay una familia ni bloques ejecutables para este pedido». El agente explica qué faltaría | 10 s |

Tanda de fiabilidad (misma fecha y máquina, servidor levantado con `npm run demo`): cinco prompts seguidos (los dos ejemplos de la pantalla, dos veces cada uno, más «Quiero un termómetro USB de 12 x 7 cm para la sala de servidores»). Las cinco crearon la PCB en 14 a 20 s. Los contornos medidos en KiCad fueron 90,05 × 60,05, 80,05 × 55,05 y 120,05 × 70,05 mm. Las cinco dieron DRC y ERC `no_findings` y el ciclo terminó en `cerrado_cad`.

Las medidas del prompt definen el contorno. En modo de un solo prompt el servidor las lee del texto como cita literal, así que no dependen de que el modelo las extraiga. Los mínimos de cada receta son 70 × 50 mm para temperatura y 85 × 50 mm para GPS, con un máximo de 200 × 150 mm. Fuera de ese rango, el plan se bloquea y explica por qué.

## Guion en vivo

**Paso 0 · El problema (30 s).** Diseñar una placa exige un ingeniero, horas de CAD y varias vueltas de revisión. *Valor:* hoy una frase basta para tener un primer proyecto KiCad medido. *Límite:* es un prototipo de ingeniería, no un producto fabricable.

**Paso 1 · El prompt (30 s).** Abre `/pcbqa/crear`. Escribe el prompt 1 (o pulsa un ejemplo y cambia las medidas para mostrar que es personalizado). Lee en voz alta el texto bajo el campo: pulsar «Crear la PCB» cuenta como aprobación del plan. *Valor:* una sola acción humana. *Límite:* la persona aprueba; la IA no decide sola.

**Paso 2 · Crear la PCB (~20 s).** Pulsa «Crear la PCB». Mientras corre, explica lo que pasa por dentro:

1. El agente (Claude) recibe solo el paquete del hueco 5: el prompt, el catálogo de componentes con sus fuentes y las recetas disponibles. No abre archivos.
2. Extrae los requisitos citando texto literal del prompt (medidas, función, energía). Si cita algo que no está en el prompt, el servidor rechaza la respuesta.
3. El planificador local arma el plan con componentes reales (XIAO ESP32C3, TMP36GT9Z o SAM-M8Q) y deja como hipótesis visibles las decisiones que el prompt no define.
4. KiCad genera esquema y PCB. Freerouting rutea una copia hija; el original queda intacto con su hash.
5. DRC, ERC, paridad esquema–PCB y una comprobación estática miden el resultado. El ciclo automático solo repara si hay hallazgos con un operador conocido.

*Valor:* lo que normalmente toma horas queda en segundos, con evidencia. *Límite:* el resultado lo deciden los motores, no la IA.

**Paso 3 · El resultado (1 min).** Muestra:

- La franja «Resultado» y las fases CAD → Ruteo → DRC → ERC → Paridad → Eléctrica, todas «Completada». «Esfuerzo» dice «No ejecutada», y eso también se muestra.
- La vista 2D: la geometría sale del archivo KiCad generado, no es una imagen de ejemplo. Pasa el cursor por U1 (XIAO) y U2 (TMP36).
- «Proyecto KiCad completo», «PCB» y «Esquema»: se descargan y abren en KiCad.
- La conversación: cada mensaje dice quién lo produjo (Claude, el constructor local, KiCad).

*Valor:* el proyecto es real y descargable. *Límite:* «Qué no se comprobó» está en la misma pantalla: funcionamiento, carcasa, firmware y fabricación siguen pendientes.

**Paso 4 · El límite honesto (40 s).** Pulsa «Nueva idea» y escribe el prompt 4 (lámpara). El sistema no inventa una placa: responde que no hay un constructor para ese producto y explica qué faltaría. *Valor:* el sistema no promete lo que no sabe hacer. *Límite:* hoy hay dos recetas de producto (temperatura y GPS), además de las portadoras Raspberry Pi y el divisor de laboratorio.

**Cierre (30 s).** El proceso completo es prompt → requisitos citados → plan con hipótesis → aprobación humana → KiCad → ruteo → DRC/ERC/paridad → evidencia. Cada paso queda registrado en la sesión (`.pcbqa-state/disenos/<id>/`) y cada revisión tiene su hash.

## Si algo falla en vivo

| Síntoma | Qué hacer |
|---|---|
| «Agente sin conectar» o «Claude Code no respondió a tiempo» | El plan se prepara igual con el catálogo y el texto del prompt (lo dice un mensaje de sistema). Si no se crea la PCB, muestra la corrida de respaldo desde «Tus ideas» |
| «El ruteo requiere Java 25» | El panel se levantó sin `npm run demo`. Reinícialo con `npm run demo` |
| El plan queda bloqueado | Lee el motivo en voz alta: es parte de la demo. Ajusta el prompt (medidas dentro del rango, alimentación USB) |
| La página no carga | `npm run demo -- --verificar` y revisa el puerto |

## Qué no se dice en la demo

- Que la placa funciona, está aprobada o lista para fabricar.
- Cifras de ahorro de tiempo frente a un ingeniero: no se midieron.
- Que crea cualquier PCB: crea las familias que tienen un constructor verificado.
