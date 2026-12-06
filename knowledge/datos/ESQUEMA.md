# Datos estructurados de la base de conocimiento

Esta carpeta guarda los datos que la plataforma (`plataforma/`) carga para que el agente y las pruebas trabajen con valores citados. Cada valor numérico lleva su fuente. Un valor sin fuente no se usa como dato: sale como «no medido» o deja la prueba en `not_executed` (RU-24, RU-25).

`python3 -B knowledge/datos/validar_datos.py` comprueba la forma de los tres archivos.

## Niveles de confianza

Son los de `docs/pcbqa/handoff/08-reglas-de-construccion.md` §2.2.

| `nivel` | Origen | Regla |
| --- | --- | --- |
| `normativo` | Norma IPC, IEC, JEDEC, UL | Fórmula o tabla leída del documento citado, nunca de memoria |
| `fabricante` | Hoja de datos o página oficial del fabricante | Valor con página, tabla o sección |
| `referencia` | Organismo técnico o texto de referencia público (NIST, NASA, manual universitario) | Valor con página o sección |
| `heuristica` | Regla práctica, artículo técnico, enciclopedia, calculadora | Se muestra etiquetada como heurística |

`medido` no aparece aquí: lo produce la plataforma al medir una revisión.

## Valor citado

Todo dato numérico usa este objeto:

```json
{
  "valor": 398,
  "condicion": "20 °C, recocido",
  "nivel": "referencia",
  "fuente": {
    "titulo": "NIST Monograph 177, Properties of Copper",
    "url": "https://…",
    "ubicacion": "Tabla 7.1, p. 112",
    "consultado": "2026-12-06"
  }
}
```

- `valor`: número. Un intervalo publicado se guarda como `"valor_min"` y `"valor_max"` además de `valor` (valor típico o punto medio, y se dice cuál en `condicion`).
- `condicion`: temperatura, dirección, método de ensayo o configuración de la medición. Texto corto. Obligatorio, `""` si la fuente no la da.
- `fuente.url`: enlace directo al documento leído. `fuente.ubicacion`: página, tabla, figura o sección donde está el valor.
- La unidad va en el nombre de la clave (`_W_mK`, `_ppm_K`, `_mm`, `_C`, `_V`).

## `materiales.json`

```json
{
  "version": 1,
  "actualizado": "2026-12-06",
  "materiales": [
    {
      "id": "cobre",
      "nombre": "Cobre electrolítico (C11000)",
      "categoria": "conductor",
      "usos": ["pistas", "planos", "disipación"],
      "propiedades": {
        "conductividad_termica_W_mK": { "valor": 0, "condicion": "", "nivel": "", "fuente": {} }
      },
      "notas": "Texto corto con límites del dato."
    }
  ]
}
```

- `id`: minúsculas, dígitos y guiones.
- `categoria`: `conductor`, `laminado`, `sustrato`, `semiconductor`, `polimero`, `metal`, `ceramica`, `interfaz_termica`, `difusor_termico`, `soldadura`, `encapsulante`, `gas`, `vidrio`.
- Claves de `propiedades` admitidas (todas opcionales; solo las que la fuente publica):

| Clave | Significado |
| --- | --- |
| `conductividad_termica_W_mK` | Conductividad térmica, material isótropo |
| `conductividad_termica_plano_W_mK` | Conductividad en el plano (X-Y), material anisótropo |
| `conductividad_termica_espesor_W_mK` | Conductividad a través del espesor (Z) |
| `cte_ppm_K` | Coeficiente de expansión lineal, isótropo |
| `cte_xy_ppm_K`, `cte_z_ppm_K` | Coeficiente por eje |
| `densidad_kg_m3` | Densidad |
| `calor_especifico_J_kgK` | Calor específico |
| `resistividad_ohm_m` | Resistividad eléctrica |
| `coef_temp_resistividad_1_K` | Coeficiente térmico de la resistividad |
| `permitividad_relativa` | Constante dieléctrica (indicar frecuencia en `condicion`) |
| `tangente_perdidas` | Factor de disipación (indicar frecuencia) |
| `rigidez_dielectrica_kV_mm` | Rigidez dieléctrica |
| `tg_C` | Transición vítrea |
| `temperatura_max_servicio_C` | Temperatura máxima de uso continuo que declara la fuente |
| `temperatura_fusion_C` | Fusión, o liquidus en una aleación |
| `temperatura_deflexion_C` | Deflexión bajo carga (HDT; indicar la carga) |
| `modulo_elastico_GPa` | Módulo de Young |
| `emisividad` | Emisividad total hemisférica o normal (indicar cuál y el acabado) |
| `absorcion_humedad_pct` | Absorción de humedad |

## `componentes.json`

```json
{
  "version": 1,
  "actualizado": "2026-12-06",
  "componentes": [
    {
      "id": "stm32h747xi",
      "nombre": "STM32H747XI",
      "fabricante": "STMicroelectronics",
      "tipo": "procesador",
      "descripcion": "Qué es y para qué se usa, en una o dos frases.",
      "hoja_datos": { "titulo": "DS12930", "revision": "Rev 4", "url": "https://…", "consultado": "2026-12-06" },
      "encapsulados": [
        {
          "id": "wlcsp156",
          "tipo": "WLCSP",
          "pines": 156,
          "largo_mm": {}, "ancho_mm": {}, "alto_mm": {}, "paso_mm": {},
          "theta_ja_C_W": {}, "theta_jb_C_W": {}, "theta_jc_C_W": {}
        }
      ],
      "termico": { "tj_max_C": {}, "ta_min_C": {}, "ta_max_C": {} },
      "electrico": {
        "vdd_min_V": {}, "vdd_max_V": {},
        "puntos_operacion": [
          { "nombre": "VOS1", "vcore_V": {}, "f_max_MHz": {} }
        ],
        "consumo": [
          { "nombre": "run-vos1-400mhz", "descripcion": "Modo Run, 400 MHz, periféricos apagados", "corriente_mA": {}, "tension_V": {}, "potencia_mW": {} }
        ]
      },
      "notas": ""
    }
  ]
}
```

- `tipo`: `procesador`, `pmic`, `regulador`, `memoria`, `radio`, `sensor`, `bateria`, `pasivo`, `camara`, `audio`.
- Cada `{}` es un **valor citado**. Se omite la clave si la hoja de datos no publica el dato. No se rellena con estimaciones.
- `alto_mm` es la altura máxima del encapsulado montado (dimensión A del dibujo).
- En `consumo`, `potencia_mW` solo se incluye si la fuente la publica. Si publica corriente y tensión, la plataforma multiplica y cita ambas.
- Una batería usa `tipo: "bateria"` y, dentro de `electrico`, las claves `capacidad_mAh`, `tension_nominal_V`, `energia_Wh`; sus dimensiones van en un único elemento de `encapsulados` con `tipo: "celda"`.

## `fabricacion.json`

```json
{
  "version": 1,
  "actualizado": "2026-12-06",
  "servicios": [
    {
      "id": "oshpark-2-capas",
      "proveedor": "OSH Park",
      "servicio": "PCB estándar de dos capas",
      "tecnologia": "rigida",
      "url": "https://docs.oshpark.com/services/two-layer/",
      "consultado": "2026-12-06",
      "capacidades": {
        "capas": {},
        "espesor_placa_mm": {},
        "ancho_pista_min_mm": {},
        "separacion_min_mm": {},
        "taladro_min_mm": {},
        "anillo_anular_min_mm": {},
        "diametro_via_min_mm": {},
        "relacion_aspecto_max": {},
        "cobre_externo_oz": {},
        "distancia_cobre_borde_min_mm": {}
      },
      "notas": ""
    }
  ]
}
```

- `tecnologia`: `rigida`, `flexible`, `rigido-flexible`, `hdi`, `sustrato`.
- Cada capacidad es un **valor citado** con `nivel: "fabricante"`.

## Artículos (`knowledge/<tema>/*.md`)

Los artículos para el agente viven en carpetas por tema (`procesadores/`, `encapsulado/`, `termica/`, `gafas/`). Cada archivo empieza con un bloque de metadatos:

```markdown
---
id: procesadores-potencia-dinamica
titulo: Potencia dinámica y escalado de tensión
resumen: Una o dos frases que digan qué responde el artículo.
temas: [potencia, tension, frecuencia]
actualizado: 2026-12-06
---
```

- Secciones con `##`. Cada sección cabe en una pantalla: el buscador devuelve secciones, no archivos enteros.
- Cada afirmación verificable lleva un enlace a su fuente en la misma frase o al final del párrafo.
- Una regla práctica sin fuente primaria se escribe con el prefijo **Heurística:** y dice qué medición la confirmaría.
- Las fórmulas definen cada símbolo con su unidad.
- Al final, una sección `## Fuentes` con tabla: emisor y documento, revisión o fecha, ubicación usada, enlace.
- No se afirma cumplimiento de normas ni certificación. Las normas de pago se citan por su resumen público y se dice que el texto no fue consultado.
