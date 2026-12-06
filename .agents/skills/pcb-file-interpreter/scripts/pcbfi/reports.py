"""Reportes JSON de KiCad: DRC (drc.v1) y ERC (erc.v1).

Separa secciones (violations, unconnected_items, schematic_parity; hojas en ERC),
severidad, código (`type`), exclusiones y campos ausentes. Calcula la huella de cada
hallazgo con la receta de docs/pcbqa/CONTRACT.md. No interpreta el texto localizado.
"""
from __future__ import annotations

import re
from collections import Counter
from typing import Any, Dict, List, Optional

from .common import Missing, sha256_bytes

DRC_SECTIONS = ("violations", "unconnected_items", "schematic_parity")

# Topes de reporte medidos con kicad-cli 10.0.8 sobre placas sintéticas (ver references/REPRODUCIBILITY.md):
# el motor deja de listar hallazgos al llegar a estos valores y no lo declara en el reporte ni en stderr.
OBSERVED_CAPS = {"violations_per_rule_code": 199, "unconnected_items": 499}
CAPS_BASIS = ("topes observados con kicad-cli 10.0.8: 199 por código en `violations` y 499 en `unconnected_items`; "
              "no medido para `schematic_parity`, para ERC ni para otras versiones")


def truncation_warnings(findings: List[Dict[str, Any]]) -> Dict[str, Any]:
    suspected = []
    per_code = Counter(f["ruleCode"] for f in findings if f["section"] == "violations")
    for code, n in sorted(per_code.items(), key=lambda t: str(t[0])):
        if n >= OBSERVED_CAPS["violations_per_rule_code"]:
            suspected.append({"section": "violations", "ruleCode": code, "count": n,
                              "observedCap": OBSERVED_CAPS["violations_per_rule_code"]})
    n_unc = sum(1 for f in findings if f["section"] == "unconnected_items")
    if n_unc >= OBSERVED_CAPS["unconnected_items"]:
        suspected.append({"section": "unconnected_items", "ruleCode": None, "count": n_unc,
                          "observedCap": OBSERVED_CAPS["unconnected_items"]})
    return {"suspected": suspected, "basis": CAPS_BASIS,
            "note": ("Un conteo que alcanza el tope es una cota inferior: puede haber más hallazgos que el motor no listó."
                     if suspected else "Ningún conteo alcanza un tope observado.")}
_NUM = re.compile(r"-?\d+(?:[.,]\d+)?")


def item_identity(item: Dict[str, Any]) -> str:
    u = item.get("uuid")
    if u:
        return str(u)
    return _NUM.sub("#", str(item.get("description", ""))).strip()


def fingerprint(rule_code: str, items: List[Dict[str, Any]]) -> str:
    ids = sorted(item_identity(i) for i in items or [])
    return sha256_bytes((str(rule_code) + "\n" + "\n".join(ids)).encode("utf-8"))


def _finding(section: str, idx: int, v: Dict[str, Any], pointer: str, sheet: Optional[str]) -> Dict[str, Any]:
    items = v.get("items") if isinstance(v.get("items"), list) else []
    return {
        "section": section,
        "sheet": sheet,
        "pointer": pointer,
        "ruleCode": v.get("type"),
        "severity": v.get("severity"),
        "excluded": bool(v.get("excluded", False)),
        "excludedFieldPresent": "excluded" in v,
        "exclusionComment": v.get("comment") if v.get("excluded") else None,
        "message": v.get("description"),
        "items": [{"uuid": i.get("uuid"), "pos": i.get("pos"), "description": i.get("description")} for i in items],
        "fingerprint": fingerprint(v.get("type", ""), items),
    }


def _summary(findings: List[Dict[str, Any]]) -> Dict[str, Any]:
    by_sev, by_code, by_section = Counter(), Counter(), Counter()
    active = Counter()
    for f in findings:
        by_sev[f["severity"]] += 1
        by_code[f["ruleCode"]] += 1
        by_section[f["section"]] += 1
        if not f["excluded"]:
            active[f["severity"]] += 1
    return {
        "total": len(findings),
        "excluded": sum(1 for f in findings if f["excluded"]),
        "bySeverity": dict(sorted(by_sev.items(), key=lambda t: str(t[0]))),
        "activeBySeverity": dict(sorted(active.items(), key=lambda t: str(t[0]))),
        "byRuleCode": dict(sorted(by_code.items(), key=lambda t: str(t[0]))),
        "bySection": dict(sorted(by_section.items())),
    }


def _common(doc: Dict[str, Any], missing: Missing) -> Dict[str, Any]:
    eng = {k: doc.get(k) for k in ("kicad_version", "source", "date", "coordinate_units", "$schema")}
    for k in ("kicad_version", "coordinate_units", "included_severities", "ignored_checks"):
        if k not in doc:
            missing.add(k, "el reporte no trae este campo")
    if doc.get("date") and not re.search(r"(Z|[+-]\d\d:?\d\d)$", str(doc["date"])):
        eng["dateNote"] = "la fecha del reporte no trae zona horaria; no se asume una"
    cov = {
        "ignoredChecks": [c.get("key") for c in doc.get("ignored_checks") or [] if isinstance(c, dict)],
        "includedSeverities": doc.get("included_severities"),
        "statement": "Que un código no aparezca no prueba que se haya comprobado (RU-14).",
    }
    if doc.get("included_severities") is not None and "exclusion" not in (doc.get("included_severities") or []):
        cov["exclusionsHidden"] = ("el reporte no incluye la severidad 'exclusion': un hallazgo excluido "
                                   "puede no aparecer y no debe contarse como resuelto")
    cu = doc.get("coordinate_units")
    units = {"value": cu, "basis": "declared_in_file" if cu else None, "reference": "campo coordinate_units del reporte"}
    return {"engine": eng, "coverage": cov, "units": units}


def interpret_drc(doc: Dict[str, Any], missing: Missing, *, parity_requested: Optional[bool] = None) -> Dict[str, Any]:
    out = _common(doc, missing)
    findings: List[Dict[str, Any]] = []
    sections: Dict[str, Any] = {}
    for sec in DRC_SECTIONS:
        if sec not in doc:
            sections[sec] = {"present": False, "count": None}
            missing.add(sec, "la sección no está en el reporte")
            continue
        lst = doc.get(sec) or []
        sections[sec] = {"present": True, "count": len(lst)}
        for i, v in enumerate(lst):
            if isinstance(v, dict):
                findings.append(_finding(sec, i, v, f"/{sec}/{i}", None))
    out["sections"] = sections
    out["findings"] = findings
    out["summary"] = _summary(findings)
    out["truncation"] = truncation_warnings(findings)
    par = sections.get("schematic_parity", {})
    if parity_requested is None:
        status = "unknown_if_requested"
        note = ("El reporte no indica si se pidió --schematic-parity: una lista vacía no prueba la paridad "
                "esquema–PCB. Ejecutar con `pcbfi.py engine drc --parity` para establecerla.")
    elif parity_requested:
        status = "checked" if par.get("present") else "requested_but_section_missing"
        note = "Paridad pedida al motor en esta corrida."
    else:
        status = "not_requested"
        note = "La corrida no pidió paridad; la sección vacía no dice nada sobre el esquema."
    out["parity"] = {"status": status, "entries": par.get("count"), "note": note}
    out["unconnected"] = {"entries": sections.get("unconnected_items", {}).get("count"),
                          "note": "Conexiones pendientes calculadas por el motor; no son reglas de separación."}
    out["kind"] = "drc"
    return out


def interpret_erc(doc: Dict[str, Any], missing: Missing) -> Dict[str, Any]:
    out = _common(doc, missing)
    findings: List[Dict[str, Any]] = []
    sheets = []
    if "sheets" not in doc:
        missing.add("sheets", "el reporte ERC no trae hojas")
    for si, sh in enumerate(doc.get("sheets") or []):
        vs = sh.get("violations") or []
        sheets.append({"path": sh.get("path"), "uuidPath": sh.get("uuid_path"), "count": len(vs)})
        for i, v in enumerate(vs):
            if isinstance(v, dict):
                findings.append(_finding("violations", i, v, f"/sheets/{si}/violations/{i}", sh.get("path")))
    out["sheets"] = sheets
    out["findings"] = findings
    out["summary"] = _summary(findings)
    out["truncation"] = {"suspected": [], "basis": CAPS_BASIS,
                         "note": "Topes de reporte del ERC no medidos: un conteo alto puede estar truncado."}
    out["kind"] = "erc"
    return out


def is_drc(doc: Any) -> bool:
    return isinstance(doc, dict) and ("drc.v1" in str(doc.get("$schema", "")) or
                                      ("violations" in doc and "unconnected_items" in doc))


def is_erc(doc: Any) -> bool:
    return isinstance(doc, dict) and ("erc.v1" in str(doc.get("$schema", "")) or
                                      ("sheets" in doc and "kicad_version" in doc and "violations" not in doc))
