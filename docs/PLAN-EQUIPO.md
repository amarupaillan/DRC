# Plan del equipo: enchufes para los huecos

Escrito el 2026-12-05. Lo mantiene la sesión Base. Si este plan y `AGENTS.md` o el contrato no coinciden, mandan `AGENTS.md` y `src/contracts/`.

## 1. Objetivo

Un programa completo, corriendo en una máquina con KiCad instalado, al que se le entrega el diseño de una placa y hace esto:

1. La mide con el motor real de KiCad.
2. Propone una versión **más chica**.
3. Construye esa versión en una copia, usando KiCad.
4. La vuelve a medir.
5. Entrega un **informe de factibilidad**: qué cambió, cuánto se achicó, qué reglas cumple, qué falló y qué no se comprobó.

Una persona decide si la versión nueva se acepta.

### La demo que cuenta como éxito

Se sube una placa. El sistema devuelve una revisión B con **menor área de contorno**, el **mismo `rulesHash`**, **ningún hallazgo nuevo** y **ningún elemento desconectado nuevo**, más el informe. Todo queda registrado y se puede repetir desde cero.

### Qué significa cada palabra

| Palabra | Significa | No significa |
|---|---|---|
| Achicar | Menor área del contorno de la placa, en mm², medida con KiCad | Menos componentes o menos funciones |
| Factible | El DRC no trae hallazgos con las reglas del fabricante elegido, y el informe lista lo no comprobado | Que la placa funcione |
| Seguro | Las distancias de aislamiento calculadas cumplen la tabla citada | Certificación. Eso es de laboratorio (RU-26 a RU-28) |

### Orden de las placas

1. **Placa chica propia** (pocas piezas, dos capas). Aquí se prueba el flujo entero.
2. **Placa mediana** con ruteo real.
3. **Raspberry Pi.** Lo que Raspberry Pi publica en KiCad son las placas IO de los Compute Module 4 y 5, no la Pi 4 o 5. Es el objetivo final, no el primero: achicarla exige volver a rutear, y eso es el punto 6.4 de este plan.

## 2. El flujo, de punta a punta

| Paso | Qué pasa | Hueco | Quién lo construye |
|---|---|---|---|
| 1. Subir | Entra `.kicad_pcb` (y `.kicad_pro`, `.kicad_dru`) | 1 Placa | Nosotros (Motores) |
| 2. Congelar reglas | Reglas de KiCad + reglas del fabricante elegido → `rulesHash` | 2 Reglas | Nosotros + Conocimiento |
| 3. Medir | DRC real → `PcbQaRun` | 3 Motores | Nosotros (Motores) |
| 4. Medir tamaño | Área, capas, pistas, vías | 11 Métricas | Manos |
| 5. Armar contexto | Hallazgos + métricas + fichas que aplican + datos del usuario | 5 Contexto | Nosotros (Panel) |
| 6. Proponer | El agente propone cambios concretos, citando evidencia y fichas | 6 Agente | Nosotros (Panel) |
| 7. Aprobar | La persona acepta o rechaza la propuesta | 9 Panel | Nosotros (Panel) |
| 8. Construir | Los cambios se aplican a una **copia** con KiCad | 4 Manos | Manos |
| 9. Volver a medir | Pasos 3 y 4 sobre la copia | 3 y 11 | — |
| 10. Comparar | A contra B: hallazgos y métricas | 3 Motores | Nosotros (Motores) |
| 11. Informe | Factibilidad, con lo no comprobado | 9 Panel | Nosotros (Panel) |
| 12. Aprender | La decisión y el resultado se guardan | 7 Aprendizaje | Nosotros (Panel) |
| 13. Repetir | Si falló, el error vuelve al paso 5. Máximo 3 intentos | Orquestador | Nosotros (Base) |

## 3. Quién hace qué

| Enchufe | Hueco | Responsable | Entrega |
|---|---|---|---|
| **Conocimiento** | 10 (y alimenta el 2) | Eduardo y Benjamín Figueroa | La base técnica que el agente necesita para proponer bien |
| **Manos** | 4 y 11 | Benjamín Calderón | Las herramientas con las que el sistema usa KiCad: inspeccionar, medir, mover, modificar |
| **Base y sistema de pruebas** | 1, 2, 3, 5, 6, 7, 8, 9 y el orquestador | Nosotros (sesión Base + ayudantes Motores y Panel) | El marco, las corridas, el panel, el bucle y las pruebas |

Los nombres vienen del coordinador. Si alguien quiere cambiar de enchufe, se avisa en el issue antes de empezar.

## 4. Enchufe Conocimiento — Eduardo y Benjamín Figueroa

### Para qué

Un modelo sin base técnica propone de memoria. La regla del proyecto es que una sugerencia sin fuente no se presenta como mejora. Este enchufe le da al agente hechos con fuente, para que cada propuesta pueda citar de dónde sale.

### Qué se construye

**a) Fichas.** Un archivo por ficha en `conocimiento/fichas/<tema>/<id>.json`:

```json
{
  "id": "fab-jlcpcb-pista-minima-2capas",
  "tema": "fabricacion",
  "titulo": "Ancho mínimo de pista en 2 capas",
  "afirmacion": "El fabricante acepta pistas desde 0,127 mm en placas de 2 capas de 1 oz.",
  "valor": { "magnitud": 0.127, "unidad": "mm" },
  "condicion": "2 capas, cobre de 1 oz",
  "confianza": "dato_fabricante",
  "fuente": {
    "documento": "Capacidades de fabricación",
    "seccion": "Trace width",
    "url": "https://…",
    "consultado": "2026-12-05",
    "licencia": "página pública del fabricante"
  },
  "aplica_a": { "ruleCodes": ["track_width"], "componentes": [] },
  "permite_achicar": "Usar el mínimo solo en señales; no en alimentación."
}
```

Niveles de `confianza`, los mismos de `docs/pcbqa/handoff/08-reglas-de-construccion.md` §2.2: `normativo`, `dato_fabricante`, `heuristica`, `medido`.

**b) Reglas ejecutables.** Por cada fabricante cubierto, un `conocimiento/reglas/<fabricante>.kicad_dru` que KiCad pueda ejecutar, con un comentario por regla que apunte al `id` de su ficha. Estas reglas entran al hueco 2 y cuentan en el `rulesHash`.

**c) Buscador.** `conocimiento/index.json` generado, y una función `buscarFichas({ ruleCode?, tema?, componente? })` en `src/huecos/conocimiento/`. El hueco 5 la llama para elegir qué fichas van en el paquete del agente.

### Temas, por prioridad

Primero lo que hace falta para **achicar**:

1. **Fabricación** (Eduardo): mínimos de pista, separación, vía, taladro, anillo, distancia al borde, por fabricante y por número de capas.
2. **Colocación** (Eduardo): distancia mínima entre componentes para montaje, zonas libres de conectores y antenas, acceso para soldar.
3. **Componentes** (Benjamín Figueroa): el «diplomado». Por familia (reguladores, condensadores de desacoplo, cristales, conectores, memorias, USB): qué necesitan cerca, qué no se puede alejar ni acercar, qué encapsulado más chico existe.
4. **Corriente y temperatura** (Benjamín Figueroa): qué ancho de pista pide cada corriente, con fórmula y fuente.
5. **Seguridad** (Benjamín Figueroa): distancias de aislamiento según tensión. Y la lista de lo que **solo** un laboratorio puede comprobar.

### Límites

- **No se copia texto ni tablas de normas de pago** (IPC, IEC, UL). Se cita la norma y la sección, y la ficha queda con `"valor": null` y una nota «requiere la norma». El repo es público.
- Cada valor numérico lleva fuente y fecha de consulta. Sin fuente, no entra.
- Una heurística se etiqueta `heuristica`. Nunca se sube de nivel sin fuente.

### Cuándo está hecho

- [ ] 40 fichas o más, todas pasan la validación de formato (`npm test`).
- [ ] Ninguna ficha con valor y sin fuente.
- [ ] Un `.kicad_dru` de un fabricante, que `kicad-cli` ejecuta sin error sobre `pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb`.
- [ ] `buscarFichas({ ruleCode: 'clearance' })` devuelve fichas.
- [ ] El marco muestra el hueco 10 como conectado, con el número de fichas.

## 5. Enchufe Manos — Benjamín Calderón

### Para qué

Hoy el sistema puede leer el resultado de KiCad, pero no puede tocar una placa. Este enchufe son las manos: herramientas chicas que inspeccionan, miden y modifican una placa usando el propio KiCad.

### Con qué

KiCad trae su Python con el módulo `pcbnew`. Comprobado en la máquina del proyecto: KiCad 10.0.8 en Windows, `python.exe` de KiCad carga una placa sin abrir la ventana. Las herramientas son scripts de Python que se ejecutan con **ese** intérprete.

### Qué se construye

Una herramienta por archivo en `manos/<nombre>.py`. Todas siguen el mismo trato:

- Reciben un archivo JSON de entrada y escriben un JSON de salida.
- **Nunca modifican la placa que reciben.** Leen `entrada` y escriben `salida`, que es otro archivo.
- Código de salida 0 si funcionó; distinto de 0 con `{ "error": { "tipo", "mensaje" } }` si no.
- Sin red, sin rutas fijas de una máquina, sin pedir nada por teclado.

| Herramienta | Entrada | Salida | Hueco |
|---|---|---|---|
| `inspeccionar` | placa | Piezas (referencia, posición, giro, capa, caja), pistas, vías, redes, contorno | 4 |
| `medir` | placa | Área del contorno en mm², ancho y alto, número de capas de cobre, longitud total de pistas, número de vías. Cada cifra con su fuente | 11 |
| `mover_pieza` | placa, referencia, x, y, giro | Placa nueva + lista de pistas que quedaron sin tocar su pad | 4 |
| `cambiar_pista` | placa, identificador o red, ancho nuevo | Placa nueva | 4 |
| `cambiar_via` | placa, identificador, diámetro y taladro | Placa nueva | 4 |
| `cambiar_contorno` | placa, rectángulo nuevo | Placa nueva + piezas que quedaron fuera | 4 |
| `exportar_svg` | placa, capas | SVG para dibujar la placa en el panel | 9 |

Después, en una segunda etapa: `aplicar_plan` (una lista de cambios en orden, todo o nada) y `rutear` (ver 6.4).

Nosotros escribimos el envoltorio que llama a cada script desde el servidor, sin shell y con límite de tiempo. Calderón entrega los scripts, sus pruebas y `manos/README.md` con el formato exacto de cada entrada y salida.

### Límites

- El archivo original no cambia nunca. Las pruebas comparan su sha256 antes y después.
- Una herramienta no decide si el resultado es bueno. Eso lo dice el DRC que corre después.
- Ninguna herramienta relaja, excluye ni borra reglas de la placa.

### Cuándo está hecho

- [ ] `inspeccionar` y `medir` funcionan sobre la placa de la sonda y sobre una placa con piezas.
- [ ] `mover_pieza` y `cambiar_contorno` producen una placa que KiCad abre y sobre la que `kicad-cli pcb drc` corre.
- [ ] El sha256 del original es idéntico antes y después de cada herramienta.
- [ ] Hay una placa de prueba propia con 5 piezas o más en `pcbqa/fixtures/`.
- [ ] El marco muestra los huecos 4 y 11 como conectados.

## 6. Lo nuestro — Base, Motores, Panel y pruebas

### 6.1 En curso

- **Motores:** ejecutor del DRC, rutas de corridas, comparación A → B.
- **Panel:** panel de corridas, paquete de contexto, enchufe del agente con modelo falso, guardado de decisiones.

### 6.2 Después, cuando lleguen los enchufes

- Envoltorio de Manos en el servidor y ruta para crear una revisión a partir de un plan de cambios.
- Las métricas entran a la comparación A → B.
- El paquete de contexto incluye las fichas que aplican y las métricas.
- El agente propone un **plan de cambios** con el formato que Manos sabe ejecutar.

### 6.3 Orquestador y sistema de pruebas

Cuando el flujo completo funcione una vez de punta a punta:

- **Orquestador:** corre los pasos 3 a 12, hasta 3 intentos.
- **Sistema de pruebas:** placas con problemas conocidos. Se corre el flujo y se anota qué pasó.
- **Los errores vuelven al contexto.** Cada fallo (una propuesta que empeoró algo, una herramienta que falló, una ficha que faltaba) se guarda y entra al paquete del siguiente intento, para que no se repita.

### 6.4 Ruteo: la parte difícil

Mover piezas y achicar el contorno deja pistas sueltas. Volver a conectarlas es rutear, y KiCad no lo hace solo desde la línea de comandos. Es la condición para achicar una Raspberry Pi. Se resuelve en una prueba aparte, después de que el flujo funcione en la placa chica. No se instala nada para esto sin aprobación del coordinador.

## 7. Hitos

| Hito | Qué funciona | Depende de |
|---|---|---|
| H0 | Marco con los huecos, contrato, KiCad detectado | **Hecho** |
| H1 | Subir una placa, DRC real, verla en el panel, comparar A y B | Nosotros |
| H2 | 40 fichas y reglas de un fabricante · `inspeccionar`, `medir`, `exportar_svg` | Conocimiento y Manos, en paralelo con H1 |
| H3 | `mover_pieza`, `cambiar_contorno` · el agente propone un plan con fichas citadas | H1 y H2 |
| H4 | **Flujo completo en la placa chica:** B más chica, sin hallazgos nuevos, con informe | H3 |
| H5 | Orquestador, sistema de pruebas, errores de vuelta al contexto | H4 |
| H6 | Ruteo. Placa mediana y después Raspberry Pi (placa IO del Compute Module) | H5 |

## 8. Cómo trabaja cada colega

El mismo método que usamos nosotros:

1. **Un modelo planificador** (el más capaz que tengan) recibe el objetivo de su enchufe y escribe un plan: pasos en orden, archivos, pruebas y qué cuenta como hecho.
2. **Uno o más modelos ejecutores** construyen ese plan. Si son varios, cada uno con sus rutas propias y un tablero donde anotan qué hacen, qué terminaron, qué ofrecen y qué piden.
3. **Evidencia.** Nada se da por hecho sin el comando y su salida.

### Prompt para el planificador de Conocimiento

```
Vas a planificar, no a ejecutar. Lee AGENTS.md, docs/PLAN-EQUIPO.md (sección 4) y
docs/pcbqa/handoff/01-reglas-universales.md y 08-reglas-de-construccion.md.

Objetivo: construir el enchufe Conocimiento del proyecto PCB QA: la base técnica con
fuente que un agente necesita para proponer cómo achicar una placa sin romper reglas.

Entrega un plan en docs/planes/conocimiento.md con:
1. La lista de fichas a escribir, agrupadas por tema y ordenadas por cuánto ayudan a
   achicar una placa. Para cada una: id, qué afirma y de qué fuente pública saldrá.
2. Qué fabricante se cubre primero y por qué.
3. El reparto entre ejecutores, con rutas propias para que no se pisen.
4. El esquema de validación de una ficha y las pruebas.
5. Qué queda fuera por ser norma de pago, y cómo se marca.
6. El orden de entrega, de modo que las primeras 10 fichas ya sirvan.

Reglas: ningún valor sin fuente y fecha. No copies texto ni tablas de normas de pago.
No inventes cifras: si no encuentras la fuente, la ficha queda pendiente.
```

### Prompt para el planificador de Manos

```
Vas a planificar, no a ejecutar. Lee AGENTS.md, docs/PLAN-EQUIPO.md (sección 5),
docs/pcbqa/CONTRACT.md y docs/pcbqa/handoff/01-reglas-universales.md.

Objetivo: construir el enchufe Manos del proyecto PCB QA: herramientas en Python que
usan el módulo pcbnew de KiCad 10.0.8 para inspeccionar, medir y modificar una placa,
siempre sobre una copia.

Entrega un plan en docs/planes/manos.md con:
1. El formato exacto de entrada y salida de cada herramienta de la tabla de la sección 5.
2. Qué funciones de pcbnew usa cada una. Compruébalo contra la documentación de KiCad 10
   y con una prueba real; no lo des por sabido.
3. La placa de prueba propia que hace falta (5 piezas o más) y cómo se crea.
4. Las pruebas: cada herramienta, el sha256 del original intacto, y que kicad-cli corre
   sobre la salida.
5. El reparto entre ejecutores y el orden: inspeccionar y medir primero.
6. Los riesgos: qué deja pistas sueltas, qué no se puede hacer sin abrir la ventana de KiCad.

Reglas: una herramienta nunca escribe sobre su entrada. Ninguna relaja ni borra reglas.
Sin red y sin rutas fijas de una máquina.
```

## 9. Cómo se entrega

- El código de la app vive en la rama **`app`** de este repo.
- Cada enchufe trabaja en su rama, salida de `app`: `enchufe/conocimiento`, `enchufe/manos`.
- Se entrega por **pull request hacia `app`**. El coordinador lo prueba en la máquina con KiCad y lo integra.
- Cada colega escribe solo en sus carpetas: `conocimiento/` y `src/huecos/conocimiento/`, o `manos/` y `src/huecos/{edicion,metricas}/`. Para tocar otra cosa, se pide en el issue.
- Al cerrar cada paso, un comentario en el issue del plan: **hecho / evidencia / bloqueo / siguiente**.
- Para probar Manos hace falta KiCad 10.0.8. Para Conocimiento, solo Node.

## 10. Lo que no está resuelto

- **Ruteo automático** (6.4). Sin eso, achicar se limita a lo que se pueda sin mover pistas largas.
- **Licencia de los diseños de Raspberry Pi.** La nota de aplicación del CM4IO-USB3 es CC BY-ND (sin obras derivadas). Hay que confirmar la licencia de los archivos de diseño antes de publicar una versión modificada.
- **Normas de pago.** Sin comprarlas, las fichas normativas quedan como referencia sin valor.
- **Acceso.** La app corre en una sola máquina y no tiene inicio de sesión. No se abre a internet así.
- **El contrato tiene campos supuestos**, marcados `SUPUESTO` en `src/contracts/pcbqa.ts`.
