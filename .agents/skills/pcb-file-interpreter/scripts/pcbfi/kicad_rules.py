"""Reglas de diseño: proyecto (.kicad_pro, JSON) y reglas personalizadas (.kicad_dru).

Orden de evaluación de reglas personalizadas, según el manual local del PCB Editor de
KiCad 10.0.7 (SharedSupport/help/en/pcbnew.html, «Custom design rules»): «Rules are
evaluated in reverse order, meaning the last rule in the file is checked first. Once a
matching rule is found for a given set objects being tested, no further rules will be
checked.» La prueba A/B `rules/same-name` lo verifica con kicad-cli 10.0.8.
"""
from __future__ import annotations

import json
import re
import unicodedata
from typing import Any, Dict, List, Optional, Tuple

from .common import Missing, sha256_bytes
from .sexpr import Node, SExprError, parse

PRO_MAX_BYTES = 8 * 1024 * 1024
DRU_MAX_BYTES = 4 * 1024 * 1024


# ---------------------------------------------------------------- .kicad_pro
def interpret_pro(text: str, missing: Missing) -> Dict[str, Any]:
    if len(text) > PRO_MAX_BYTES:
        raise ValueError("kicad_pro demasiado grande")
    try:
        doc = json.loads(text)
    except json.JSONDecodeError as e:
        raise ValueError(f"kicad_pro no es JSON válido: {e.msg} (línea {e.lineno})") from None
    if not isinstance(doc, dict):
        raise ValueError("kicad_pro no es un objeto JSON")
    board = doc.get("board") if isinstance(doc.get("board"), dict) else {}
    ds = board.get("design_settings") if isinstance(board.get("design_settings"), dict) else None
    ns = doc.get("net_settings") if isinstance(doc.get("net_settings"), dict) else None
    erc = doc.get("erc") if isinstance(doc.get("erc"), dict) else None
    meta = doc.get("meta") if isinstance(doc.get("meta"), dict) else {}
    data: Dict[str, Any] = {
        "version": {"meta": meta.get("version"), "filename": meta.get("filename")},
        "designRules": (ds or {}).get("rules"),
        "ruleSeverities": (ds or {}).get("rule_severities"),
        "drcExclusions": (ds or {}).get("drc_exclusions"),
        "netClasses": (ns or {}).get("classes"),
        "netClassPatterns": (ns or {}).get("netclass_patterns"),
        "netClassAssignments": (ns or {}).get("netclass_assignments"),
        "ercRuleSeverities": (erc or {}).get("rule_severities"),
        "ercExclusions": (erc or {}).get("erc_exclusions"),
        "sheets": doc.get("sheets"),
        "textVariables": doc.get("text_variables"),
    }
    if ds is None:
        missing.add("designRules", "sin board.design_settings: el motor usará sus valores por defecto, que dependen de la versión")
    elif data["designRules"] is None:
        missing.add("designRules", "board.design_settings.rules ausente")
    if ns is None:
        missing.add("netClasses", "sin net_settings")
    if data["drcExclusions"] is None:
        missing.add("drcExclusions", "sin board.design_settings.drc_exclusions (no equivale a cero exclusiones declaradas)")
    data["drcExclusionCount"] = len(data["drcExclusions"]) if isinstance(data["drcExclusions"], list) else None
    data["drcExclusionsParsed"] = [parse_exclusion(e) for e in data["drcExclusions"]] \
        if isinstance(data["drcExclusions"], list) else None
    data["units"] = {"value": "mm", "basis": "format_spec",
                     "reference": "design_settings en mm: con min_track_width 0.2 el motor informa «anchura mínima 0.2000 mm» "
                                  "(evidence/demo-led-A-drc/report.json)"}
    data["_raw"] = doc  # se elimina antes de serializar; lo usa rulesHash
    return data


def parse_exclusion(entry: Any) -> Dict[str, Any]:
    """Marcador excluido: `tipo|x|y|uuid principal|uuid auxiliar` (x, y en nm), solo o como [texto, comentario].

    Formato comprobado con kicad-cli 10.0.8 sobre fixtures/kicad/demo-led-cases/marker-exclusion.
    """
    text, comment = (entry[0], entry[1] if len(entry) > 1 else None) if isinstance(entry, list) and entry else (entry, None)
    out: Dict[str, Any] = {"raw": text, "comment": comment, "ruleCode": None, "positionMm": None, "items": []}
    if isinstance(text, str):
        parts = text.split("|")
        if len(parts) >= 5:
            out["ruleCode"] = parts[0]
            try:
                out["positionMm"] = {"x": int(parts[1]) / 1e6, "y": int(parts[2]) / 1e6}
            except ValueError:
                pass
            out["items"] = [p for p in parts[3:5] if p and set(p) - set("0-")]
    return out


# ---------------------------------------------------------------- .kicad_dru
_UNIT_RE = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*(mm|mil|mils|in|um|nm|deg)?\s*$", re.I)
_TO_MM = {"mm": 1.0, "mil": 0.0254, "mils": 0.0254, "in": 25.4, "um": 0.001, "nm": 1e-6}


def parse_value(raw: str) -> Dict[str, Any]:
    m = _UNIT_RE.match(raw or "")
    if not m:
        return {"raw": raw, "value": None, "unit": None, "mm": None}
    val, unit = float(m.group(1)), (m.group(2) or None)
    unit_l = unit.lower() if unit else None
    return {"raw": raw, "value": val, "unit": unit_l,
            "mm": round(val * _TO_MM[unit_l], 9) if unit_l in _TO_MM else None}


def parse_many(text: str) -> List[Node]:
    """Un .kicad_dru tiene varias listas de nivel superior; se parsean de a una con límites."""
    nodes: List[Node] = []
    i, n = 0, len(text)
    while i < n:
        while i < n and text[i] in " \t\r\n":
            i += 1
        if i >= n:
            break
        if text[i] == "#":  # comentario de línea
            while i < n and text[i] != "\n":
                i += 1
            continue
        if text[i] != "(":
            raise SExprError("not_a_list", "contenido fuera de una lista", i)
        depth, j, in_str = 0, i, False
        while j < n:
            c = text[j]
            if in_str:
                if c == "\\":
                    j += 2
                    continue
                if c == '"':
                    in_str = False
            elif c == '"':
                in_str = True
            elif c == "(":
                depth += 1
            elif c == ")":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        if depth != 0:
            raise SExprError("unbalanced", "lista sin cerrar", i)
        node = parse(text[i:j + 1])
        node.start += i
        node.end += i
        nodes.append(node)
        i = j + 1
        if len(nodes) > 100000:
            raise SExprError("too_many_nodes", "demasiadas reglas")
    return nodes


def base_name(name: str) -> str:
    """Nombre base para agrupar reglas: sin mayúsculas, tildes, espacios repetidos ni sufijos de copia."""
    s = unicodedata.normalize("NFKD", name or "")
    s = "".join(ch for ch in s if not unicodedata.combining(ch)).casefold().strip()
    s = re.sub(r"\s+", " ", s)
    for _ in range(3):
        s = re.sub(r"(\s*[\(\[]\s*(copy|copia|\d+)\s*[\)\]]|[\s_-]+(copy|copia|v?\d+))$", "", s).strip()
    return s


def _norm_cond(c: Optional[str]) -> Optional[str]:
    return re.sub(r"\s+", " ", c).strip() if c is not None else None


def interpret_dru(text: str, missing: Missing) -> Dict[str, Any]:
    if len(text) > DRU_MAX_BYTES:
        raise ValueError("kicad_dru demasiado grande")
    nodes = parse_many(text)
    version = None
    rules: List[Dict[str, Any]] = []
    unknown = []
    for nd in nodes:
        if nd.tag == "version":
            version = nd.atom()
        elif nd.tag == "rule":
            cons = []
            for c in nd.find_all("constraint"):
                entry: Dict[str, Any] = {"type": c.atom()}
                for lim in ("min", "opt", "max"):
                    ln = c.find(lim)
                    if ln is not None:
                        entry[lim] = parse_value(ln.atom() or "")
                extra = [a for a in c.atoms()[1:]]
                if extra:
                    entry["args"] = extra
                cons.append(entry)
            cond = nd.find("condition")
            sev = nd.find("severity")
            layer = nd.find("layer")
            rules.append({
                "index": len(rules), "name": nd.atom(), "baseName": base_name(nd.atom() or ""),
                "condition": cond.atom() if cond else None, "layer": layer.atom() if layer else None,
                "severity": sev.atom() if sev else None, "constraints": cons,
                "span": [nd.start, nd.end],
            })
        else:
            unknown.append(nd.tag)
    if version is None:
        missing.add("version", "el archivo de reglas no declara (version …)")
    for r in rules:
        for c in r["constraints"]:
            for lim in ("min", "opt", "max"):
                if lim in c and c[lim]["unit"] is None and c[lim]["value"] is not None:
                    missing.add(f"rules[{r['index']}].{c['type']}.{lim}.unit",
                                f"valor «{c[lim]['raw']}» sin unidad declarada; no se asume una unidad")

    groups: Dict[str, List[int]] = {}
    for r in rules:
        groups.setdefault(r["baseName"], []).append(r["index"])
    collisions = []
    for bn, idxs in groups.items():
        if len(idxs) < 2:
            continue
        names = [rules[i]["name"] for i in idxs]
        exact = len(set(names)) < len(names)
        entry = {"baseName": bn, "ruleIndexes": idxs, "names": names, "exactDuplicateName": exact, "shadowing": []}
        # Sombra estática solo cuando la condición y la capa son textualmente idénticas.
        for a_pos, ia in enumerate(idxs):
            for ib in idxs[a_pos + 1:]:
                ra, rb = rules[ia], rules[ib]
                if _norm_cond(ra["condition"]) == _norm_cond(rb["condition"]) and ra["layer"] == rb["layer"]:
                    shared = sorted({c["type"] for c in ra["constraints"]} & {c["type"] for c in rb["constraints"]})
                    if shared:
                        entry["shadowing"].append({
                            "governing": ib, "shadowed": ia, "constraintTypes": shared,
                            "basis": "condición y capa idénticas; el manual de KiCad 10 evalúa primero la última regla del archivo",
                        })
        if not entry["shadowing"]:
            entry["note"] = ("condiciones distintas: si se solapan, gobierna la regla posterior en el archivo; "
                             "el solapamiento no se decide estáticamente")
        collisions.append(entry)
    return {
        "version": {"fileFormat": version},
        "rules": rules,
        "ruleCount": len(rules),
        "sameBaseNameGroups": collisions,
        "unknownTopLevel": unknown,
        "evaluationOrder": "la última regla del archivo se evalúa primero; la primera que coincide gobierna (manual KiCad 10.0.7)",
        "units": {"value": None, "basis": "per_value",
                  "reference": "cada valor declara su unidad; los valores sin unidad se reportan como ausentes"},
    }


# ---------------------------------------------------------------- rulesHash (contrato pcbqa.v1)
def board_setup_text(pcb_text: str) -> Optional[str]:
    """Texto literal del bloque (setup …) sin su hijo (pcbplotparams …)."""
    root = parse(pcb_text)
    setup = root.find("setup")
    if setup is None:
        return None
    s = pcb_text[setup.start:setup.end]
    pp = setup.find("pcbplotparams")
    if pp is not None:
        a, b = pp.start - setup.start, pp.end - setup.start
        s = s[:a] + s[b:]
    return s


def rules_hash(pro_text: Optional[str], dru_bytes: Optional[bytes], pcb_text: Optional[str]) -> Tuple[Optional[str], Dict[str, Any]]:
    """Receta `pcbqa.rules.v1` de docs/pcbqa/CONTRACT.md. Devuelve (hash|None, detalle)."""
    from .common import sha256_canonical
    if pro_text is None and dru_bytes is None:
        return None, {"reason": "no se adjuntó .kicad_pro ni .kicad_dru (rulesHash = null por contrato)"}
    design = net = None
    if pro_text is not None:
        doc = json.loads(pro_text)
        ds = ((doc.get("board") or {}).get("design_settings"))
        if isinstance(ds, dict):
            design = {k: v for k, v in ds.items() if k != "drc_exclusions"}
        net = doc.get("net_settings")
    payload = {
        "recipe": "pcbqa.rules.v1",
        "designSettings": design,
        "netSettings": net,
        "customRules": sha256_bytes(dru_bytes) if dru_bytes is not None else None,
        "boardSetup": board_setup_text(pcb_text) if pcb_text is not None else None,
    }
    return sha256_canonical(payload), {
        "recipe": "pcbqa.rules.v1",
        "components": {k: (v if k in ("recipe", "customRules") else (None if v is None else "present"))
                       for k, v in payload.items()},
        "note": "La implementación TypeScript de referencia no está en este repo; la igualdad entre implementaciones no está verificada.",
    }
