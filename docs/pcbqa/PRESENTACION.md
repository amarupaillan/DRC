# PCB QA: la situación, paso a paso

Documento para el equipo. Explica qué estamos construyendo, por qué importa y qué mostramos en cada paso. Los demás documentos ([`ROADMAP.md`](ROADMAP.md), [`IA-TESTS.md`](IA-TESTS.md)) dicen cómo se construye; este dice por qué y qué se juzga.

## 1. El problema: la fricción

Iterar un diseño de hardware es caro y lento. Cada vuelta pasa por las mismas esperas:

- Una persona revisa el diseño, encuentra un problema y lo corrige a mano.
- Se vuelve a comprobar con las reglas de diseño, muchas veces en otra herramienta.
- Si algo falla, se espera a un prototipo y a un fabricante antes de saber si la corrección funcionó.

Cada vuelta cuesta días o semanas, y la mayoría de los equipos no pueden darse ese lujo. Una startup sin capital y sin equipo de ingeniería sencillamente no puede iterar lo suficiente.

## 2. La premisa: el conocimiento no tiene que estar en una persona

No tenemos capital para contratar ingenieros especializados en cada disciplina, y no necesitamos uno para empezar. Lo que el ingeniero aporta (reglas de diseño, normas, criterios de fabricación, cálculos) puede estar en un sistema que:

- corre herramientas reales (KiCad, su motor de reglas, y después cálculo y simulación);
- lee la norma o la hoja de datos y cita la fuente;
- propone un cambio, lo prueba en una copia y mide si mejoró.

El valor no está en que el agente sepa más que un ingeniero. Está en que el conocimiento se aplica en cada iteración, sin esperar a que alguien esté disponible, y que cada afirmación queda medida.

## 3. Qué construimos

Una plataforma visual donde Luis (quien diseña la placa) recibe el hardware, y un sandbox de CAD por debajo que ejecuta las pruebas reales. El agente aparece como el que recorre los pasos, no como quien decide.

Hay tres pruebas en orden. Cada una se conecta a la anterior:

| Paso | Prueba | Qué cambia para Luis |
| ---- | ------ | -------------------- |
| 1 | **Revisión de reglas** (DRC real con KiCad) | Sabe qué falla y dónde, con el mensaje del motor |
| 2 | **Corrección en copia** | Ve una propuesta aplicada a una copia, con su resultado medido; el original no cambia |
| 3 | **Iteración** | Si la primera propuesta crea otro problema, el sistema lo ve y corrige en un nuevo intento |

Después de los tres pasos, aparece lo que sí se puede afirmar y lo que no. Lo que no se comprobó se muestra igual de claro.

## 4. Valor agregado: qué se ahorra y qué se gana

| Sin la plataforma | Con la plataforma |
| ----------------- | ----------------- |
| Una persona revisa a mano cada vuelta | El motor revisa en cada vuelta y guarda el resultado |
| La corrección se prueba cuando hay prototipo | La corrección se prueba en una copia antes de fabricar nada |
| No queda claro si la corrección empeoró otra cosa | La comparación muestra cada hallazgo nuevo o no resuelto |
| El conocimiento vive en la cabeza de quien lo aplicó | El conocimiento queda en la fuente citada y en el registro de cada intento |
| «Cumple» se dice a ojo | Cada prueba dice qué comprobó y qué no |

Métricas que vamos a medir en la demo (valores pendientes; no se presentan sin medirlos):

- Tiempo de una vuelta de revisión: **[medir]** antes y **[medir]** con la plataforma.
- Hallazgos resueltos sin introducir nuevos: **[medir]** sobre la fixture.
- Intentos que necesita el agente en el caso con trampa: **[medir]**.

## 5. Lo que no prometemos

Esto va en la presentación porque el jurado lo va a preguntar, y es la forma de que confíen en lo que sí mostramos.

- No certificamos. Las pruebas de EMC, de ambiente, de hipot y de UL 94 requieren laboratorio. La plataforma las lista como pendientes.
- No validamos que la placa funcione. Un DRC aprobado no es un circuito funcional.
- No reemplazamos a un ingeniero para decisiones de seguridad. Un humano aprueba cualquier cambio antes de que se aplique al diseño original.

## 6. Guion por paso (para la demo)

Cada paso tiene una frase que dice el valor, y una que dice el límite. Las dos van juntas.

**Paso 0 · Luis sube la placa.**
- *Valor:* el sistema toma el archivo sin que Luis instale nada ni prepare reglas.
- *Límite:* solo acepta archivos de KiCad 10; lo demás se rechaza con su motivo.

**Paso 1 · Revisión de reglas.**
- *Valor:* el DRC real encuentra la infracción y la explica con el mensaje del motor.
- *Límite:* un DRC aprobado no significa que la placa funcione.

**Paso 2 · Corrección en copia.**
- *Valor:* la corrección se prueba antes de tocar el diseño original, y el resultado es medible.
- *Límite:* la corrección necesita la aprobación de Luis antes de aplicarse.

**Paso 3 · Iteración.**
- *Valor:* si la primera propuesta crea otro problema, el sistema lo detecta y corrige sin que Luis tenga que buscarlo.
- *Límite:* hay un máximo de tres intentos; si no se resuelve, se entrega el estado a Luis.

**Cierre · Qué se comprobó y qué no.**
- *Valor:* un resumen con la evidencia de cada paso.
- *Límite:* lo que no se comprobó aparece en la misma pantalla.

## 7. Entrega por persona para la demo

- **Caldera:** el recorrido completo y el texto del cierre. Responde por el guion y la coherencia de los pasos.
- **Hitschfeld:** que el paso 1 y el paso 2 corran sobre la fixture real, sin datos de ejemplo.
- **Fiora:** la fixture con trampa para el paso 3 y las cifras medidas. Ninguna cifra entra al guion sin su evidencia.
- **Guayllán:** que cada paso se vea en la plataforma con su límite visible. Mockup de referencia: [`mockup/index.html`](mockup/index.html).

## 8. Antes de presentar

- Cada cifra del guion tiene una medición y su evidencia en `pcbqa/evidence/`.
- El guion no menciona certificación, validación funcional ni ahorro sin medir.
- Se ensaya la demo desde un clon limpio.
