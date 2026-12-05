# PLAN — de prototipo a base con huecos

> **Desalineado desde el 2026-12-05.** Este plan se escribió sin leer el repo del equipo (rama remota origin/main: docs/pcbqa/handoff/). Allí ya hay contrato pcbqa.v1, reglas universales y carriles por persona. Choques conocidos: la sesión 1 (marco visual) pisa el carril de UX/UI, la sesión 3 (puente con KiCad) es el ticket E1/E2 de Full stack, y el motor propio del navegador no puede decidir resultados (RU-1). Reescribir contra el issue https://github.com/amarupaillan/DRC/issues/3 antes de ejecutar cualquier sesión.

Escrito el 2026-12-05. Nada de esto está ejecutado. Cada sesión cierra con algo que se puede abrir y probar.

## La idea

Primero el **marco**: una pantalla donde cada pieza tiene su hueco, aunque esté vacío. Después se enchufa cada pieza de a una. Un hueco vacío dice "sin conectar"; nunca finge que funciona.

## Los 8 huecos

| # | Hueco | Qué entra | Qué sale | Hoy |
|---|---|---|---|---|
| 1 | Placa | archivo `.kicad_pcb` | placa dibujada y editable | lee solo la placa de ejemplo |
| 2 | Reglas | `.json`, `.kicad_dru`, `.md`, `.txt` | lista de chequeos | funciona |
| 3 | Prueba | placa + reglas | hallazgos con medida y lugar | funciona |
| 4 | Contexto | tipo de placa, fábrica, notas, hallazgos | un paquete armado | a medias (formulario + exportar) |
| 5 | LLM | el paquete del hueco 4 | reglas traducidas, soluciones | cliente escrito, nunca probado |
| 6 | Entrenamiento | veredictos del usuario | ejemplos guardados | solo exporta un JSON |
| 7 | Datos de test | placas con errores conocidos | "el motor acierta X de Y" | no existe |
| 8 | Seguridad | archivos hostiles, textos maliciosos | qué se bloqueó y por qué | no existe |

Regla del cable: **el LLM solo recibe lo que arma el hueco 4.** No lee la placa por su cuenta. Así siempre se puede ver qué se le mandó.

## Decisiones que hay que tomar antes (sesión 0)

1. **"Cambiar cosas" — DECIDIDO (2026-12-05): las dos cosas.** Cambiar valores (ancho de pista, tamaño de vía, separación) **y** mover piezas dentro de la app. Rutear pistas nuevas sigue afuera: al mover una pieza, las pistas que quedan sueltas se marcan como desconectadas y se arreglan en KiCad.
2. **KiCad instalado — APROBADO, pendiente de ejecutar.** KiCad 10.0.8 por winget (`KiCad.KiCad`). El guardia de gastos pide autorización manual antes de instalar. Los archivos oficiales de Raspberry Pi piden KiCad 8 o más nuevo.
3. **Qué placa Raspberry Pi.** Lo publicado en KiCad son las placas IO del Compute Module 4 y 5, no la Pi 4/5 común. Bajar de https://pip.raspberrypi.com/categories/1098-design-files
4. **Licencia.** La nota de aplicación del CM4IO-USB3 es CC BY-ND (sin obras derivadas). Confirmar qué licencia tienen los archivos de diseño antes de guardar versiones modificadas como datos de entrenamiento.
5. **"Seguridad" = ¿qué?** Entendido acá como: probar que la app aguanta archivos rotos o maliciosos y que un texto dentro de la placa no manipula al LLM. Si era otra cosa, corregir este punto.
6. **Mover el repo — HECHO (2026-12-05).** Vive en `X:\agentic\drc\`, con primer commit. El remoto `origin` apunta a `github.com/amarupaillan/DRC`; no se subió nada.

## Sesiones

### Sesión 0 — La prueba que decide todo (corta)
- Tomar las 6 decisiones de arriba.
- Instalar KiCad (con tu sí) y bajar la placa CM4 IO.
- Cargarla en la app tal como está hoy y anotar qué pasa: ¿carga?, ¿se dibuja?, ¿cuánto tarda?, ¿qué piezas no entiende?
- **Listo cuando:** hay una lista escrita de lo que falla con una placa real. Esa lista ordena el resto.

### Sesión 1 — El marco visual con los 8 huecos
- Postura heredada de `BRIEF.md`: denso de datos. Cargar la doctrina de diseño antes de escribir.
- Pantalla nueva: los 8 huecos visibles, cada uno con su estado (vacío / cargado / error / sin conectar).
- Un "contrato" por hueco: qué forma tienen los datos que entran y salen. Es lo que permite enchufar después sin romper.
- Partir `src/App.tsx` (343 líneas, todo el estado junto) en un estado por hueco.
- Lo que ya funciona (2 y 3) se muda al marco sin cambiar su lógica.
- **Listo cuando:** la demo actual corre igual dentro del marco nuevo, los tests pasan, y los huecos 5 a 8 se ven vacíos y lo dicen.

### Sesión 2 — Leer placas reales
- Arreglar el lector (`src/lib/kicad.ts`) contra la lista de la sesión 0.
- Dibujo fluido con placas grandes (la de ejemplo pesa 13 KB; la CM4 IO viene en un zip de 6,5 MB).
- Tests con la placa real como caso fijo.
- **Listo cuando:** subís la CM4 IO, se dibuja completa y la prueba corre sin colgarse.

### Sesión 3 — Puente con KiCad
- Una página web no puede usar un programa instalado. Hace falta un servicio chico corriendo en la máquina que llame a `kicad-cli`.
- Uso: correr el DRC oficial de KiCad y compararlo con el nuestro; validar que un archivo modificado abre bien.
- **Listo cuando:** el hueco 1 muestra "KiCad conectado, versión X" y al lado de nuestros hallazgos aparecen los de KiCad.

### Sesión 4 — Cambiar valores y mover piezas (dos partes)
**4a · Valores.** Elegir una pista o vía, cambiar su ancho o tamaño, volver a probar.
**4b · Mover piezas.** Arrastrar un componente; sus pads viajan con él. Las pistas que quedan sin tocar su pad se marcan "desconectada" y cuentan como hallazgo. La app no rutea.
- Los cambios se escriben sobre el texto original del archivo, tocando solo el dato cambiado, para no perder nada que el lector no entienda.
- Deshacer. El archivo original nunca se pisa.
- **Listo cuando:** movés una pieza y cambiás un ancho, la prueba se actualiza, y el archivo bajado abre en KiCad con esos cambios y nada más (se verifica con el puente de la sesión 3).

### Sesión 5 — Contexto → LLM
- Hueco 4: armar el paquete y mostrarlo entero antes de mandarlo.
- Hueco 5: enchufe para el modelo (URL, estado, último pedido y última respuesta a la vista).
- Un modelo falso local para probar el cable sin gastar.
- **Listo cuando:** con el modelo falso, una regla de texto se traduce y una solución vuelve. Con uno real, cuando lo conectes.

### Sesión 6 — Entrenamiento y datos de test
- Hueco 6: guardar cada veredicto (confirmado / falso positivo) como ejemplo, no solo exportarlo.
- Hueco 7: placas con errores puestos a propósito. El motor tiene que encontrarlos todos. Los resultados de KiCad (sesión 3) sirven de segunda opinión.
- **Listo cuando:** un botón corre el banco de test y dice cuántos acertó.

### Sesión 7 — Seguridad
- Archivos gigantes, rotos o con trampas: límite de tamaño y error claro.
- Texto dentro de la placa o de una regla que intenta darle órdenes al LLM: se manda como dato, no como instrucción, y se prueba.
- La llave del modelo nunca queda en el navegador ni en el paquete exportado.
- **Listo cuando:** hay una lista de ataques probados con su resultado.

## Orden y dependencias

`0 → 1 → 2 → 3 → 4`, y `5 → 6` puede arrancar después de la 1 en paralelo con 2-4. La 7 va al final pero el límite de tamaño de archivo entra en la 2.

## Lo que este plan no cubre

Usuarios, cuentas, guardado en la nube, y entrenar un modelo de verdad (acá solo se juntan los datos).
