---
name: knowledge-drc
description: Interpreta objetivos de hardware con el Knowledge y el software local de DRC. Coordina sus skills para entender, crear, reconstruir o validar placas, incluida Raspberry Pi, y optimizar variantes por generaciones con Monte Carlo, evidencia de banco y subagentes.
---

# Del objetivo a la prueba en DRC

Si te piden el catálogo, presenta las capacidades de la tabla. Si te dan un objetivo, tradúcelo a una decisión técnica, abre por tu cuenta las skills pertinentes y ejecuta el trabajo que permitan las entradas. Resuelve una consulta sencilla directamente. Activa el ciclo experimental cuando el usuario pida buscar una configuración mejor.

## Interpretar el encargo con el proyecto actual

1. Sitúate en la raíz de DRC. Consulta [Knowledge](../../../knowledge/README.md), [cobertura](../../../knowledge/COVERAGE.md), [vacíos](../../../knowledge/GAPS.md) y los IDs relevantes del [catálogo](../../../knowledge/tests/catalog.json). Para conocer el software disponible ejecuta `./pcbqa/pcb --help` y `./pcbqa/pcb catalogo DISCIPLINA`. Cuando importe cómo implementa una operación, sigue [el lanzador](../../../pcbqa/pcb) hasta el manejador en [el código de la plataforma](../../../plataforma/src/) y su [prueba](../../../plataforma/test/). Localiza allí las entradas, salidas, persistencia y condiciones de error. Verifica la versión instalada si cambia el resultado.
2. Recupera el último encargo, revisión, informes, decisiones y tareas pertinentes que estén accesibles. La capacidad descrita en una ficha puede exceder lo que se ejecutó sobre esta placa. Identifica la revisión por hash y distingue antecedentes de mediciones nuevas.
3. Expresa brevemente qué debe mejorar, con qué unidad, qué debe seguir funcionando, en qué condiciones y qué observación haría rechazar la variante. Anota el origen de cada requisito y distingue una preferencia de una restricción. Ante «más pequeña» intenta localizar primero la envolvente y los puertos comprometidos. Si elegir entre altura y área cambia el diseño y falta esa decisión, mide ambas en la base y pregunta solo por la prioridad. Para cada hipótesis importante identifica una explicación alternativa y la prueba que las distingue.
4. Selecciona la ruta de la tabla según el entregable. Comprueba también las skills accesibles en la sesión y las carpetas del proyecto para incorporar capacidades nuevas. Resuelve enlaces a su ubicación canónica y lleva un registro de las skills ya abiertas por etapa para evitar llamadas circulares. Comparte revisión, contrato funcional, condiciones y evidencia entre etapas.

| Qué necesita el usuario | Skill que debes abrir |
| --- | --- |
| Entender cómo funciona un circuito, seguir una señal o explicar una discrepancia con una medición | [ingenieria-electrica](../../../.agents/skills/ingenieria-electrica/SKILL.md) |
| Convertir una idea o unos requisitos en un esquema y una PCB de baja tensión en KiCad | [disenar-placa](../../../.agents/skills/disenar-placa/SKILL.md) |
| Comprobar una revisión con ERC, DRC, paridad entre esquema y placa, o netlist | [verificar-placa](../../../.agents/skills/verificar-placa/SKILL.md) |
| Estimar márgenes bajo tolerancias o estrés y usar datos de banco para predecir el resultado de un ensayo | [simular-pcb](../../../.agents/skills/simular-pcb/SKILL.md) |
| Ensayar una reducción concreta de componentes o segmentos de pista conservando la función | [simplificar-placa](../../../.agents/skills/simplificar-placa/SKILL.md) |
| Partir de una placa que funciona, cuestionar requisitos y repetir simplificaciones hasta elegir una variante | [aplicar-algoritmo-drc](../../../.agents/skills/aplicar-algoritmo-drc/SKILL.md) |
| Reconstruir redes a partir de archivos o cruzar resultados de varias estaciones y simuladores | [multiestacion-drc](../../../.agents/skills/multiestacion-drc/SKILL.md) |
| Recuperar ensayos comparables, registrar por qué falló una variante o usar preferencias para ordenar intentos | [automejora-drc](../../../.agents/skills/automejora-drc/SKILL.md) |

## Ejecutar según la pregunta

- **Reconstruir una placa o una Raspberry Pi.** Sigue la [guía de reconstrucción](references/raspberry-pi.md). Entrega un mapa que relacione software, periféricos, conexiones y funciones con su evidencia. Usa las incógnitas para elegir la siguiente medición.
- **Crear o simplificar.** Aplica en orden los cinco pasos de `aplicar-algoritmo-drc`: cuestionar requisitos, eliminar, simplificar, acortar los ensayos y automatizar la secuencia demostrada. Ejecuta cambios de clase A en copias. Para los de clase B prepara la propuesta y la revisión humana. Para clase C prepara análisis y pruebas. Usa la [clasificación C2 y los ensayos C3](../../../docs/pcbqa/CONOCIMIENTO-PRACTICO.md).
- **Buscar la mejor variante.** Sigue el [protocolo de generaciones](references/generaciones.md). Propón diez hijas diferentes del mismo padre, compara con Monte Carlo y confirma la ganadora antes de generar sus diez hijas. El protocolo incluye un motor local ejecutable, el uso de las transiciones de Markov y la actualización bayesiana con banco. Si el encargo solo pide verificar una placa, ejecuta sus pruebas.
- **Distribuir trabajo.** Cuando existan entregables independientes, aplica [la coordinación entre agentes](references/agentes.md). Elige skills, comandos y roles según las capacidades presentes y el entorno de ejecución. Un especialista puede refutar una propuesta del diseñador con un contraejemplo reproducible.

Cierra con la respuesta al objetivo en su unidad, el alcance verificado, la mejor revisión admisible o la base conservada, la causa de parada y el enlace a la evidencia. Indica qué dato o prueba cambiaría la decisión. Registra en `automejora-drc` los hallazgos reutilizables dentro del alcance del encargo.
