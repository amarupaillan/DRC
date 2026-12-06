"""Detección de formato por contenido. La extensión se reporta pero nunca decide."""
from __future__ import annotations

import re
from pathlib import PurePosixPath
from typing import Any, Dict, Optional

from .common import decode_text
from .fab import find_bom_header, try_json
from .reports import is_drc, is_erc
from .sexpr import peek_tag

EXPECTED_EXT = {
    "kicad_pcb": {".kicad_pcb"}, "kicad_sch": {".kicad_sch"}, "kicad_pro": {".kicad_pro"},
    "kicad_dru": {".kicad_dru"}, "kicad_prl": {".kicad_prl"}, "kicad_netlist": {".net"},
    "kicad_drc_report": {".json", ".rpt"}, "kicad_erc_report": {".json", ".rpt"},
    "gerber": {".gbr", ".gtl", ".gbl", ".gts", ".gbs", ".gto", ".gbo", ".gtp", ".gbp", ".gm1", ".gko", ".pho", ".art"},
    "gerber_job": {".gbrjob"}, "excellon": {".drl", ".xln", ".exc", ".txt", ".nc"},
    "pos_kicad_ascii": {".pos"}, "pos_csv": {".csv"}, "bom_csv": {".csv", ".tsv", ".txt"},
    "ipc_d_356": {".d356", ".ipc", ".356"}, "zip": {".zip"}, "kicad_footprint": {".kicad_mod"},
    "kicad_symbol_lib": {".kicad_sym"}, "lib_table": set(),
}


def detect(name: str, data: bytes) -> Dict[str, Any]:
    ext = PurePosixPath(name).suffix.lower()
    fmt: Optional[str] = None
    evidence = ""
    if data[:4] == b"PK\x03\x04" or data[:4] == b"PK\x05\x06":
        fmt, evidence = "zip", "firma PK"
    elif not data.strip():
        fmt, evidence = "empty", "archivo vacío o solo espacios"
    else:
        text = decode_text(data)
        if text is None:
            fmt, evidence = "binary_unknown", "contiene bytes NUL; no es texto"
        else:
            fmt, evidence = _detect_text(text)
    exp = EXPECTED_EXT.get(fmt or "", set())
    return {"format": fmt or "unknown", "evidence": evidence, "extension": ext or None,
            "extensionMatches": (ext in exp) if exp else None}


def _detect_text(text: str):
    head = text.lstrip("﻿ \t\r\n")
    tag = peek_tag(head)
    if tag:
        mapping = {"kicad_pcb": "kicad_pcb", "kicad_sch": "kicad_sch", "export": "kicad_netlist",
                   "footprint": "kicad_footprint", "module": "kicad_footprint", "kicad_symbol_lib": "kicad_symbol_lib",
                   "fp_lib_table": "lib_table", "sym_lib_table": "lib_table"}
        if tag in mapping:
            return mapping[tag], f"primera lista '({tag}'"
        if tag in ("version", "rule") and re.search(r"\(\s*rule\b", head[:200000]):
            return "kicad_dru", "lista '(version' seguida de '(rule'"
        if tag == "version":
            return "kicad_dru", "solo '(version …)'; archivo de reglas sin reglas"
        return "sexpr_unknown", f"S-expression con raíz '({tag}' no soportada"
    if head.startswith(("{", "[")):
        doc = try_json(head)
        if doc is None:
            return "json_invalid", "empieza como JSON pero no se puede leer"
        if is_drc(doc):
            return "kicad_drc_report", "JSON con $schema drc.v1 o secciones de DRC"
        if is_erc(doc):
            return "kicad_erc_report", "JSON con $schema erc.v1 o 'sheets'"
        if isinstance(doc, dict):
            meta = doc.get("meta")
            fname = str(meta.get("filename", "")) if isinstance(meta, dict) else ""
            if fname.endswith(".kicad_prl") or ("board" in doc and "visible_layers" in str(doc.get("board"))[:2000]
                                                 and "design_settings" not in str(doc.get("board"))[:20000]):
                return "kicad_prl", "JSON de preferencias locales del proyecto (.kicad_prl)"
            if fname.endswith(".kicad_pro") or "net_settings" in doc or "design_settings" in str(doc.get("board", ""))[:200000]:
                return "kicad_pro", "JSON con net_settings o board.design_settings"
            if "Header" in doc and "FilesAttributes" in doc:
                return "gerber_job", "JSON con Header y FilesAttributes (Gerber job)"
        return "json_unknown", "JSON sin estructura reconocida"
    sample = text[:200000]
    if re.search(r"%FS[LT][AI]X\d\dY\d\d\*%", sample) and "*" in sample:
        return "gerber", "comando %FS de RS-274X"
    if re.search(r"^\s*M48\s*$", sample, re.M) and (re.search(r"^(METRIC|INCH)", sample, re.M) or
                                                    re.search(r"^T\d+C[\d.]+", sample, re.M)):
        return "excellon", "cabecera M48 con unidades o herramientas"
    if re.search(r"^P  (JOB|UNITS|CODE)", sample, re.M) and re.search(r"^(317|327|367|999)", sample, re.M):
        return "ipc_d_356", "registros 'P  ' y 317/327/999"
    if re.search(r"^## Unit = ", sample, re.M) and re.search(r"^# Ref\s", sample, re.M):
        return "pos_kicad_ascii", "cabecera '## Unit =' y '# Ref'"
    first = sample.splitlines()[0] if sample.splitlines() else ""
    if [c.strip().strip('"') for c in first.split(",")][:7] == ["Ref", "Val", "Package", "PosX", "PosY", "Rot", "Side"]:
        return "pos_csv", "cabecera CSV Ref,Val,Package,PosX,PosY,Rot,Side"
    if find_bom_header(sample) is not None:
        return "bom_csv", "tabla delimitada con columna de referencias"
    if re.search(r"^(G04|%|D\d+\*|X-?\d+Y-?\d+D0[123]\*)", sample, re.M) and "%FS" not in sample:
        return "gerber_incomplete", "parece Gerber pero no trae %FS"
    return None, "contenido no reconocido"
