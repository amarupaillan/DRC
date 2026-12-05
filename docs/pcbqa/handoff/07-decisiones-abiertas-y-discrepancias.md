# 07 · Decisiones abiertas y discrepancias

Esta lista existe para que nadie asuma algo que no está decidido o verificado.

## 7.1 Discrepancias entre documentos y código

| # | Qué contradice a qué | Qué manda | Acción |
|---|---|---|---|
| D1 | `linear-plan.md` dice el repo es `github.com/itsbenjax/hardby`. El `origin` local de `hardby` es `github.com/amarupaillan/DRC.git`. | Confirmar con el equipo | Verificar la URL real antes de dar acceso o hacer push |
| D2 | `linear-plan.md` (E2) escribe el DRC como `--exit-code-violations -o drc.json`. `CONTRACT.md` fija un vector más completo con `--format json --units mm --severity-error --severity-warning --severity-exclusions`. | **`CONTRACT.md`** (corregido en `cd3dfc6`) | Usar el vector del contrato en E2 |
| D3 | La sonda (`kicad-10.0.8-sonda/README.md`) muestra el comando sin los flags de severidad. | Es un registro histórico de la sonda | No copiar ese comando |
| D4 | `backlog.md` dice «la sesión coordinadora no tiene el conector de Linear autorizado». En la sesión del 2026-12-05 el conector **sí** respondió. | Dato actualizado | Corregir el texto cuando se confirme el workspace |
| D5 | `IA-TESTS.md` nombra `pcbqa_run_drc_on_copy`, `pcbqa_compare_runs`. `backlog.md` (C4) nombra `pcbqa_list_runs`, `pcbqa_get_run`, `pcbqa_compare_runs`. | Ambos son planes | Unificar nombres antes de implementar |
| D6 | `ARQUITECTURA-TESTS.md` dice que los `.kicad_pro`/`.kicad_dru` quedan «junto a la placa». `CONTRACT.md` dice que el servidor los copia a nombres fijos. | **`CONTRACT.md`** | Usar nombres fijos (`board.kicad_*`) |
| D7 | La sonda se obtuvo en **macOS arm64**. El equipo desarrolla en **Windows** (`ARQUITECTURA-TESTS.md`). | Pendiente de verificar | Probar `kicad-cli --version` en Windows antes de E1 |
| D8 | `OWNERSHIP.md` y `IA-TESTS.md` referencian archivos que **no existen**: `docs/pcbqa/RUBRIC.md`, `EVALUATION.md`, `CLAIMS.md`, `design/`, `demo/`, `evals/pcbqa-iteracion/`. | Pendientes de F1, F3, A1 | Crearlos con su ticket, no antes |
| D9 | `linear-plan.md` y `backlog.md` dicen que el workspace es Corruptpedia y que el proyecto no lo usa. Hoy el único workspace conectado es **corruptpedia**, con un solo equipo: **COR** (Corruptpedia). | Instrucción del proyecto | Ver 7.2 |
| D10 | Los comandos de prueba (instalar, probar un archivo, tipos, antes de push) no están definidos en los docs de PCB QA. Solo consta `pnpm dev`. | Sin fuente | Definirlos en el repo nuevo y registrarlos en 04 §4.6 |

## 7.2 Linear: el issue no se creó

El 2026-12-05 se intentó dejar el sprint en Linear. Estado:

- El conector de Linear **sí está autorizado**. Usuario: `bfigueroag@fen.uchile.cl`. Admin.
- El único workspace al que tiene acceso es **corruptpedia** (`https://linear.app/corruptpedia`).
- El único equipo es **Corruptpedia (COR)**.
- Los docs del proyecto dicen **explícitamente no usar Corruptpedia ni Praxon**.
- Una sesión anterior ya creó allí el proyecto «PCB QA hackatón», COR-9 y 12 subtareas. Esos issues deben archivarse o moverse. No se tocan sin decisión.

**Por eso no se creó ningún issue en Linear.** Falta decidir:

1. ¿Qué workspace y equipo usar para PCB QA? (Ninguno de los conectados cumple la instrucción del proyecto.)
2. ¿Qué pasa con COR-9 y sus subtareas? (Archivar o mover.)

## 7.3 Personas y accesos

| Punto | Estado |
|---|---|
| Carriles asignados a «Benjamín Caldera», «Eduardo Hitschfeld», «Amaro Guayllán», «Benjamín Fiora» | Nombres según docs. **No verificado** quién es quién en el repo nuevo. |
| Usuario de git local | `Benjamin Figueroa`. El coordinador en los docs es «Benjamín Caldera». **No está confirmado que sean la misma persona.** |
| Invitaciones de GitHub | Enviadas el 2026-12-05 a `eduardoh89`, `amarupaillan` y `benjvfigueroa-bit`. Pendientes de aceptar. Que `benjvfigueroa-bit` sea Benjamín Fiora **no está verificado**. |
| Usuarios de Linear | No verificados para asignar. |

## 7.4 Decisiones de producto y técnica pendientes

| Decisión | Opciones | Quién (según docs) |
|---|---|---|
| Comprar normas IPC-2152 e IEC 62368-1 | Comprar / fuente abierta citable / cálculos como estimación etiquetada | Caldera y Fiora |
| Motor o reglas de DFM | Por definir | Hitschfeld |
| Dónde viven las instrucciones del agente | Archivo en el repo, importado por las evals | Caldera |
| Registro único o uno por familia de prueba | Hoy un solo `checkType` con dos valores | Caldera (antes de E3 o motores nuevos) |
| Herramienta de copia: servicio o inline | Servicio del servidor (recomendado en `IA-TESTS.md`) | Caldera |
| Aislamiento de red en fase 2 | `sandbox-exec` en macOS, espacio de red en Linux. **Windows no tiene plan.** | Hitschfeld (P2-8) |
| ERC con hojas jerárquicas | Probar antes de prometer | Hitschfeld |
| Qué muestra la vista de placa | SVG de `kicad-cli` (P2-2) | Guayllán |
| Estado real del sprint | Las horas de `linear-plan.md` son de T0 = sáb 2026-12-05 20:40 (Santiago), límite dom 2026-12-06 10:40. No hay confirmación de cuánto se ejecutó. | Caldera |

## 7.5 Riesgos abiertos

- **Licencias.** Verificar cada una antes de distribuir binarios o imágenes de contenedor. Muchas herramientas son GPL.
- **Precisión.** Un motor abierto puede dar resultados distintos a uno comercial. El sistema informa versión y alcance; no promete equivalencia.
- **Costo de mantener motores.** Cada motor agrega una versión que fijar, un formato que vigilar y un adaptador que mantener. Por eso entran en orden.
- **Fórmula de IPC-2152.** Hay una advertencia externa de sobreestimación. Validar contra casos conocidos.
- **Sin aislamiento de red** hasta P2-8.
- **Costos de evals.** Cada corrida de la IA cuesta. No corre en CI.

## 7.6 Lo que NO está verificado en este paquete

- Que `kicad-cli` funcione en Windows.
- Que el ejecutor (E1) y las rutas `health`, `runs`, `run`, `report` existan. Al corte, solo existe `GET /examples`.
- Que `POST /comparisons` exista. Espera al almacén de E2.
- Que haya una fixture A/B. Solo existe su README.
- Que la IA pase ninguna eval. No hay evals todavía.
- Que la fórmula de IPC-2152 sea correcta. Pendiente de verificar contra el texto de la norma.
- Que el estado de cada ticket siga siendo el de `backlog.md` (el archivo tiene fecha de 21:41 aproximadamente).
