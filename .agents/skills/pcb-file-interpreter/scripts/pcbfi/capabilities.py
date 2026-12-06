"""Tabla única de capacidades por formato: qué se interpreta, qué se puede editar y qué
no se puede recuperar. `references/SUPPORT-MATRIX.md` se genera desde aquí
(`pcbfi.py matrix --markdown`) y una prueba comprueba que estén sincronizados.

Estados de soporte:
- supported:          parser + fixture real del motor + pruebas.
- supported_partial:  parser + fixture + pruebas, con límites declarados en `limits`.
- detect_only:        se reconoce por contenido; no se interpreta.
- pending:            no hay parser ni fixture; no se afirma nada del archivo.
"""
from __future__ import annotations

from typing import Any, Dict, List

EDITABLE = "editable_design"
FAB = "fabrication_output"
ASSEMBLY = "assembly_data"
REPORT = "check_report"
ARCHIVE = "archive"
OTHER = "other"

FORMATS: Dict[str, Dict[str, Any]] = {
    "kicad_pcb": {
        "class": EDITABLE, "status": "supported",
        "fixture": "fixtures/kicad/demo-led (KiCad 8), demo-led-v10 (formato KiCad 10), legacy-v5 (KiCad 5), "
                   "demo-led-cases, knowledge-copy, pcbqa/examples/kicad-10.0.8-sonda",
        "interpret": ["versión de formato y generador", "unidades (mm por especificación)", "capas", "stackup declarado",
                      "huellas, pads y taladros (metalizados y no metalizados)", "redes (con o sin códigos)",
                      "pistas, vías, zonas", "ajustes de placa (setup)", "contorno Edge.Cuts",
                      "sintaxis KiCad 5 `module`"],
        "edit": ["mover huella (at)", "mover pista", "cambiar ancho de pista", "cambiar valor de huella",
                 "siempre sobre una copia, con plan aprobado, diff y DRC posterior"],
        "notRecoverable": ["intención de diseño", "corriente o tensión de cada red", "tolerancias de fabricación no declaradas",
                           "stackup cuando la placa no lo declara"],
        "limits": ["arcos de pista sin longitud calculada", "zonas: no se rellenan ni se verifica su relleno",
                   "posición de pads relativa a la huella (no se calcula la absoluta)",
                   "textos, cotas, grupos e imágenes no se interpretan",
                   "más de 5 M de nodos se rechaza salvo --max-nodes"],
    },
    "kicad_sch": {
        "class": EDITABLE, "status": "supported",
        "fixture": "fixtures/kicad/demo-led (jerárquico), fixtures/kicad/knowledge-copy/erc",
        "interpret": ["versión", "símbolos y campos", "hojas hijas y sus pines", "etiquetas", "símbolos de alimentación",
                      "instancias (referencias por proyecto)"],
        "edit": [],
        "notRecoverable": ["conectividad sin el motor (se obtiene con `engine netlist`)", "comportamiento eléctrico"],
        "limits": ["edición de esquemáticos pendiente: solo lectura", "buses y símbolos de varias unidades solo se cuentan", "jerarquía resuelta para hojas en una misma carpeta; rutas a subcarpetas pendientes"],
    },
    "kicad_pro": {
        "class": EDITABLE, "status": "supported", "fixture": "fixtures/kicad/demo-led",
        "interpret": ["reglas de diseño", "severidades DRC/ERC", "exclusiones por marcador con posición y comentario",
                      "clases de red y patrones", "hojas"],
        "edit": [], "notRecoverable": ["reglas del fabricante que no se copiaron al proyecto"],
        "limits": ["editar reglas está prohibido para el agente (RU-23): cambia rulesHash"],
    },
    "kicad_dru": {
        "class": EDITABLE, "status": "supported", "fixture": "fixtures/rules/same-name, knowledge-copy/pcb/regla y exclusion",
        "interpret": ["reglas, condiciones, capas, severidad y restricciones con unidad",
                      "grupos de reglas con el mismo nombre base y sombra estática cuando la condición es idéntica"],
        "edit": [], "notRecoverable": ["si dos condiciones distintas se solapan (lo decide el motor)"],
        "limits": ["editar reglas está prohibido para el agente (RU-23)"],
    },
    "kicad_prl": {"class": OTHER, "status": "detect_only", "fixture": "generado por kicad-cli en cada corrida",
                  "interpret": ["se reconoce como preferencias locales; no es diseño ni regla"], "edit": [],
                  "notRecoverable": ["no aporta datos de diseño"], "limits": []},
    "kicad_drc_report": {
        "class": REPORT, "status": "supported", "fixture": "evidence/*, pcbqa/examples/kicad-10.0.8-sonda",
        "interpret": ["secciones violations / unconnected_items / schematic_parity por separado", "severidad", "código",
                      "exclusiones y su comentario", "controles ignorados", "huella por hallazgo",
                      "paridad: si fue pedida o no", "sospecha de truncado"],
        "edit": [], "notRecoverable": ["si se pidió paridad, salvo que la corrida la registre"],
        "limits": ["el texto de los mensajes está localizado; no se interpreta"],
    },
    "kicad_erc_report": {
        "class": REPORT, "status": "supported", "fixture": "evidence/*",
        "interpret": ["hojas", "severidad", "código", "exclusiones", "huella"], "edit": [], "notRecoverable": [],
        "limits": [],
    },
    "kicad_netlist": {
        "class": ASSEMBLY, "status": "supported", "fixture": "fixtures/fab/demo-led-A/netlist.net",
        "interpret": ["componentes", "redes y nodos con tipo de pin"], "edit": [],
        "notRecoverable": ["geometría"], "limits": ["solo formato kicadsexpr"],
    },
    "gerber": {
        "class": FAB, "status": "supported_partial", "fixture": "fixtures/fab/demo-led-A/*.g*",
        "interpret": ["formato de coordenadas", "unidades declaradas", "atributos X2 de archivo (función de capa)",
                      "aperturas y su función", "operaciones", "regiones", "redes/componentes si hay %TO"],
        "edit": [],
        "notRecoverable": ["reglas de diseño", "intención de pistas (son trazos)", "redes sin %TO.N",
                           "componentes sin %TO.C", "stackup", "valores de componentes"],
        "limits": ["no se renderiza ni se reconstruye geometría de cobre", "macros de apertura solo se cuentan",
                   "modo incremental no se convierte"],
    },
    "gerber_job": {
        "class": FAB, "status": "supported", "fixture": "fixtures/fab/demo-led-A/board-job.gbrjob",
        "interpret": ["tamaño", "capas", "espesor", "acabado", "reglas declaradas", "lista de archivos", "stackup si viene"],
        "edit": [], "notRecoverable": ["lo que el job no declara"], "limits": [],
    },
    "excellon": {
        "class": FAB, "status": "supported_partial", "fixture": "fixtures/fab/demo-led-A/*.drl",
        "interpret": ["unidades declaradas", "herramientas y diámetros", "golpes por herramienta", "metalizado si se declara"],
        "edit": [], "notRecoverable": ["redes", "pads de origen", "metalizado si no se declara"],
        "limits": ["las coordenadas no se interpretan: solo se cuentan golpes por herramienta",
                   "ranuras se cuentan, no se miden"],
    },
    "pos_kicad_ascii": {
        "class": ASSEMBLY, "status": "supported", "fixture": "fixtures/fab/demo-led-A/board.pos",
        "interpret": ["unidades y ángulo declarados", "referencia, valor, encapsulado, posición, rotación, cara"],
        "edit": [], "notRecoverable": ["pads y huella completa"], "limits": [],
    },
    "pos_csv": {
        "class": ASSEMBLY, "status": "supported_partial", "fixture": "fixtures/fab/demo-led-A/board-pos.csv",
        "interpret": ["mismas columnas que el ASCII"], "edit": [],
        "notRecoverable": ["unidades: el CSV de KiCad no las declara"], "limits": [],
    },
    "bom_csv": {
        "class": ASSEMBLY, "status": "supported_partial", "fixture": "fixtures/fab/demo-led-A/bom.csv",
        "interpret": ["cabecera por contenido", "referencias con rangos", "valor, huella, cantidad, DNP, MPN si hay columna",
                      "duplicados y Qty incoherente"],
        "edit": [], "notRecoverable": ["MPN o fabricante si no hay columna", "conectividad"],
        "limits": ["XLSX/ODS pendientes"],
    },
    "ipc_d_356": {
        "class": FAB, "status": "supported_partial", "fixture": "fixtures/fab/demo-led-A/board.d356",
        "interpret": ["unidades declaradas", "redes con referencia, pin y acceso"], "edit": [],
        "notRecoverable": ["geometría completa"], "limits": ["solo registros 317/327/367"],
    },
    "zip": {"class": ARCHIVE, "status": "supported", "fixture": "se generan en las pruebas",
            "interpret": ["miembros leídos en memoria con límites"], "edit": [], "notRecoverable": [],
            "limits": ["ZIP anidados no se abren", "sin cifrado"]},
    "kicad_footprint": {"class": EDITABLE, "status": "detect_only", "fixture": "-", "interpret": [], "edit": [],
                        "notRecoverable": [], "limits": ["biblioteca de huellas: pendiente"]},
    "kicad_symbol_lib": {"class": EDITABLE, "status": "detect_only", "fixture": "fixtures/kicad/knowledge-copy/erc/comun",
                         "interpret": [], "edit": [], "notRecoverable": [], "limits": ["biblioteca de símbolos: pendiente"]},
}

PENDING: List[Dict[str, str]] = [
    {"format": "ODB++", "why": "kicad-cli 10 lo exporta; falta parser y fixture"},
    {"format": "IPC-2581", "why": "kicad-cli 10 lo exporta; falta parser y fixture"},
    {"format": "Altium (.PcbDoc/.SchDoc)", "why": "binario propietario; sin fixture propia. `kicad-cli pcb import` existe pero no se probó"},
    {"format": "Eagle (.brd/.sch XML)", "why": "sin parser ni fixture"},
    {"format": "EasyEDA / OrCAD / PADS / CADSTAR", "why": "sin parser ni fixture"},
    {"format": "Gerber X3 (componentes)", "why": "sin fixture"},
    {"format": "BOM XLSX/ODS", "why": "sin parser (solo CSV/TSV)"},
    {"format": "STEP / VRML", "why": "mecánica: fuera del alcance PCB de este skillset"},
    {"format": "KiCad 4 y anteriores (.brd legado)", "why": "sin fixture"},
]


def capability(fmt: str) -> Dict[str, Any]:
    c = FORMATS.get(fmt)
    if c is None:
        return {"class": OTHER, "status": "unsupported", "interpret": [], "edit": [], "notRecoverable": [],
                "limits": ["formato no soportado: no se afirma nada de su contenido"]}
    return {k: c[k] for k in ("class", "status", "interpret", "edit", "notRecoverable", "limits")}


def matrix_markdown() -> str:
    rows = ["| Formato | Clase | Estado | Fixture | Se interpreta | Se edita | No se recupera | Límites |",
            "|---|---|---|---|---|---|---|---|"]
    for k, c in FORMATS.items():
        rows.append("| `{}` | {} | **{}** | {} | {} | {} | {} | {} |".format(
            k, c["class"], c["status"], c["fixture"], "; ".join(c["interpret"]) or "—", "; ".join(c["edit"]) or "—",
            "; ".join(c["notRecoverable"]) or "—", "; ".join(c["limits"]) or "—"))
    rows.append("")
    rows.append("### Pendiente (sin parser ni fixture: no se interpreta)")
    rows.append("")
    rows.append("| Formato | Motivo |")
    rows.append("|---|---|")
    for p in PENDING:
        rows.append(f"| {p['format']} | {p['why']} |")
    return "\n".join(rows) + "\n"
