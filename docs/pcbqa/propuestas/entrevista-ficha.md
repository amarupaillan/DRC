# Propuesta · Entrevista para llenar la ficha de producto

Escrito el 2026-12-06 sobre `main` 253ecfd. **Estado: implementado** como vista «01 · Contexto» del panel `/pcbqa#contexto`, con el diseño Estudio (ver «Implementación» al final). Es una propuesta para el carril UX/UI (paso 9 de [`ROADMAP-DISENO.md`](../ROADMAP-DISENO.md): «Entrevista y ficha en la interfaz»). No reemplaza el diseño de quien tiene ese carril. Maqueta interactiva: [`entrevista-mockup.html`](entrevista-mockup.html).

## Qué resuelve

La etapa 1 de [`OBJETIVO-DISENO.md`](../OBJETIVO-DISENO.md) (§3, «Entender») pide entrevistar al usuario y llenar la [ficha A9](../CONOCIMIENTO-PRACTICO.md#a9-plantilla-ficha-de-producto). Hoy no hay interfaz para eso. La propuesta es un hilo de preguntas cortas, cada una con 2 a 4 opciones. Al lado se va armando la ficha en YAML: lo respondido lleva `#usuario` y lo que falta queda en `null`.

## Decisiones

1. **Preguntas fijas, no un chat con modelo.** Parece un chat, pero es un árbol de preguntas fijas. Cada respuesta escribe un campo de A9. Así se cumple la regla de la skill [`disenar-placa`](../../../.agents/skills/disenar-placa/SKILL.md): «mantén un dato desconocido como tal, pregunta solo por el supuesto que cambie la arquitectura». Un chat libre deja entrar valores inventados. El modelo entra después, en la etapa 2, con la ficha ya validada.
2. **«No sé» siempre es una opción válida.** Escribe `null` y queda como pregunta abierta para la etapa 2. Nunca pone un valor por defecto.
3. **Dos entradas.** «Tengo una idea» lleva a las etapas 1 a 6 (diseñar desde cero). «Tengo una placa» lleva a las etapas 9 y 10 (mejorar una existente). Esta segunda rama cubre achicar, cambiar la forma o hacer más eficiente una placa que ya existe.
4. **Lo que no se puede, se ve.** Cada opción lleva una marca **hoy / parcial / aún no**. Lo imposible queda deshabilitado y dice por qué (C2 nivel C, paso 8 sin construir, sin autorruteador). No se esconde.
5. **La envolvente primero.** Es el orden de A9. La forma y las medidas se dibujan al instante como contorno objetivo.
6. **Postura visual: la del panel.** Se diseñó en «denso de datos» y el 2026-12-06 se rehízo en «Estudio» (issue 14, `BRIEF.md`): el sistema pregunta como en el chat del dock y la persona responde en burbuja. Se maneja con teclado: `1–4` elige y `⌫` vuelve.

## Preguntas

**Rama «idea» (etapa 1):**

| # | Pregunta | Opciones | Campo A9 |
|---|---|---|---|
| 02 | Cuéntalo en una frase | texto (máx. 280) | `producto.descripcion_del_usuario` |
| 03 | ¿Dónde va a vivir? | caja · en el cuerpo · pared/panel · da igual | `envolvente.forma` |
| 04 | ¿Qué tamaño máximo? | mm · tarjeta · caja de fósforos · no sé | `envolvente.largo_max_mm`, `ancho_max_mm` u `objeto_de_referencia` |
| 05 | ¿Con qué se alimenta? | USB-C · batería · 12–24 V · 220 V (solo asiste) | `energia.fuente` |
| 06 | ¿Cómo se comunica? | Wi-Fi · Bluetooth · cable · no se comunica | `conectividad` |
| 07 | ¿Cuántas vas a hacer? | prototipo · serie chica · producción · no sé | `negocio.unidades` |

`funciones`, `uso` y `procesamiento` no se preguntan aquí. Dependen de la frase, y la etapa 2 las propone con su motivo o las pregunta si cambian la arquitectura.

**Rama «placa» (etapas 9 y 10):**

| # | Pregunta | Opciones |
|---|---|---|
| 02 | ¿Qué placa? | subo mi proyecto · módulo STM32 de ejemplo · Raspberry Pi CM4 IO (aún no) |
| 03 | ¿Qué quieres cambiar? | achicarla · cambiar su forma · hacerla más eficiente |
| 04 | Según 03 | cuánto más chica / qué forma / eficiente en qué (piezas, ruteo, capas, temperatura) |
| 05 | ¿Qué no se puede mover? | nada · conectores del borde · elijo piezas |

## Las marcas hoy / parcial / aún no

Salen de los documentos, **no de una corrida**. Hay que confirmarlas con el código antes de construir:

| Opción | Marca | Por qué |
|---|---|---|
| Hacerla más eficiente → menos piezas o ruteo más simple | hoy | `pcb optimizar` y `pcb optimizar-pistas` ([`simplificar-placa`](../../../.agents/skills/simplificar-placa/SKILL.md)) |
| Achicarla | parcial | Sin autorruteador integrado, mover piezas deja pistas sueltas |
| Cambiar su forma | aún no | Paso 8 del roadmap |
| Menos capas, 220 V, antena | aún no / solo asiste | C2 nivel C |
| Raspberry Pi CM4 IO | aún no | Falta autorruteo y confirmar la licencia (§10 del plan anterior) |

## Para construirla

1. El contrato gana `Ficha` (A9 en zod), con el origen de cada valor (`usuario | derivado | null`). Esa extensión es del carril de arquitectura (§9, paso 3).
2. El árbol de preguntas se guarda como datos, no como JSX. Cada nodo lleva campo, opciones y `disponible(capacidades)`.
3. Las capacidades salen del servidor (qué comandos de `pcb` existen), no van fijas en la interfaz.
4. Pruebas: cada camino del árbol produce una ficha válida, las opciones «aún no» no se pueden elegir y «no sé» deja `null`.
5. D1 se acepta con las tres fichas de ejemplo de Fiora pasadas por la entrevista.

## Dónde engancha en el frontend actual

Desde ce7f97a el panel vive en `main` (`src/app/pcbqa/`, `src/components/pcbqa/`). Hoy la persona cuenta su placa en `FlujoAgente.tsx`: un `select` de tipo de placa, un campo de fabricante y un `textarea` libre (`DatosPersona` en `src/huecos/contexto/paquete.ts`). Ese formulario va **por hallazgo**, dentro de la propuesta del agente.

La entrevista no lo reemplaza: va **antes**, a nivel de proyecto o de revisión.

- Rama «idea»: es una pantalla nueva, previa a cualquier corrida.
- Rama «placa»: se abre desde «Nueva revisión» en `PanelCorridas.tsx`. La ficha resultante viaja con la revisión, y el paquete por hallazgo la referencia en vez de pedir de nuevo tipo de placa y fabricante.

## Abierto

- **Dos objetivos conviviendo en `main`.** `docs/PLAN-EQUIPO.md` (que vino con el frontend) dice «achicar una placa existente». `docs/pcbqa/OBJETIVO-DISENO.md` dice «diseñar desde la descripción». Esta propuesta cubre los dos con las dos ramas, pero alguien tiene que decir cuál manda.
- Si la frase libre (02) se cuenta como dato del usuario o como pista para la etapa 2. Propongo guardarla textual y no derivar nada sin mostrarlo.

## Implementación (2026-12-06)

| Pieza | Ruta |
|---|---|
| Árbol de preguntas, validación y ficha | `src/huecos/contexto/entrevista.ts` |
| Guardado (`stateDir/pcbqa/fichas/`) | `src/huecos/contexto/almacenFicha.ts` |
| API | `GET/POST /api/contexto/ficha` |
| Pantalla | vista «01 · Contexto» de `/pcbqa` (`src/components/pcbqa/Entrevista.tsx`, `contexto.css`); `/pcbqa/entrevista` redirige ahí |
| Dock de chat | la ficha aparece como adjunto fijo y como documento en el hilo, con enlace a la vista |
| Paquete del agente | campo opcional `ficha` en `pcbqa.contexto.v1`; `FlujoAgente` la muestra y la adjunta |

Las marcas hoy / parcial / aún no siguen fijas en el árbol, sacadas de los documentos. Que salgan de las capacidades reales del servidor queda pendiente (paso 3 de «Para construirla»).
