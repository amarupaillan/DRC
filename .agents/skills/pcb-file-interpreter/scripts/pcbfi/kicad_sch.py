"""Interpretación de esquemáticos KiCad (.kicad_sch) y de su jerarquía de hojas."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from .common import Missing, xy
from .sexpr import parse

FORMAT_DOC = "https://dev-docs.kicad.org/en/file-formats/sexpr-schematic/"


def _props(node) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for p in node.find_all("property"):
        a = p.atoms()
        if len(a) >= 2:
            out[a[0]] = a[1]
    return out


def _yesno(node, tag: str) -> Optional[bool]:
    n = node.find(tag)
    if n is None:
        return None
    return n.atom() == "yes"


def interpret(text: str, missing: Missing) -> Dict[str, Any]:
    root = parse(text)
    if root.tag != "kicad_sch":
        raise ValueError(f"la raíz es '{root.tag}', no 'kicad_sch'")
    data: Dict[str, Any] = {}
    v, g, gv = root.find("version"), root.find("generator"), root.find("generator_version")
    data["version"] = {"fileFormat": v.atom() if v else None, "generator": g.atom() if g else None,
                       "generatorVersion": gv.atom() if gv else None}
    if gv is None:
        missing.add("version.generatorVersion", "el archivo no declara (generator_version …)")
    u = root.find("uuid")
    data["uuid"] = u.atom() if u else None
    data["paper"] = root.find("paper").atom() if root.find("paper") else None

    lib = []
    ls = root.find("lib_symbols")
    if ls is not None:
        for s in ls.find_all("symbol"):
            pins = []
            for sub in s.find_all("symbol"):
                for p in sub.find_all("pin"):
                    a = p.atoms()
                    nm = p.find("name")
                    nb = p.find("number")
                    pins.append({"type": a[0] if a else None, "style": a[1] if len(a) > 1 else None,
                                 "name": nm.atom() if nm else None, "number": nb.atom() if nb else None})
            lib.append({"id": s.atom(), "isPower": s.find("power") is not None, "pins": pins})
    data["libSymbols"] = lib
    lib_power = {l["id"] for l in lib if l["isPower"]}

    syms = []
    for s in root.find_all("symbol"):
        props = _props(s)
        lib_id = s.find("lib_id").atom() if s.find("lib_id") else None
        inst = []
        ins = s.find("instances")
        if ins is not None:
            for proj in ins.find_all("project"):
                for path in proj.find_all("path"):
                    r = path.find("reference")
                    inst.append({"project": proj.atom(), "path": path.atom(), "reference": r.atom() if r else None})
        unit = s.find("unit")
        entry = {
            "libId": lib_id,
            "uuid": s.find("uuid").atom() if s.find("uuid") else None,
            "reference": props.get("Reference"),
            "instanceReferences": inst,
            "value": props.get("Value"),
            "footprint": props.get("Footprint") or None,
            "datasheet": props.get("Datasheet") or None,
            "at": xy(s),
            "unit": unit.atom() if unit else None,
            "inBom": _yesno(s, "in_bom"),
            "onBoard": _yesno(s, "on_board"),
            "dnp": _yesno(s, "dnp"),
            "excludeFromSim": _yesno(s, "exclude_from_sim"),
            "isPower": lib_id in lib_power,
            "otherFields": {k: v for k, v in props.items() if k not in ("Reference", "Value", "Footprint", "Datasheet")},
        }
        if not entry["isPower"] and entry["footprint"] is None:
            missing.add(f"symbols[{len(syms)}].footprint", f"símbolo {entry['reference']} sin campo Footprint")
        syms.append(entry)
    data["symbols"] = syms

    sheets = []
    for sh in root.find_all("sheet"):
        props = _props(sh)
        pins = [{"name": p.atom(0), "type": p.atom(1)} for p in sh.find_all("pin")]
        sheets.append({
            "uuid": sh.find("uuid").atom() if sh.find("uuid") else None,
            "name": props.get("Sheetname") or props.get("Sheet name"),
            "file": props.get("Sheetfile") or props.get("Sheet file"),
            "pins": pins,
        })
    data["childSheets"] = sheets

    def labels(tag):
        out = []
        for l in root.find_all(tag):
            shape = l.find("shape")
            out.append({"text": l.atom(), "shape": shape.atom() if shape else None, "at": xy(l)})
        return out

    data["labels"] = {"local": labels("label"), "global": labels("global_label"),
                      "hierarchical": labels("hierarchical_label")}
    data["powerSymbols"] = sorted({s["value"] for s in syms if s["isPower"] and s["value"]})
    data["counts"] = {
        "symbols": len([s for s in syms if not s["isPower"]]), "powerSymbols": len([s for s in syms if s["isPower"]]),
        "wires": len(root.find_all("wire")), "buses": len(root.find_all("bus")),
        "junctions": len(root.find_all("junction")), "noConnects": len(root.find_all("no_connect")),
        "childSheets": len(sheets),
    }
    si = root.find("sheet_instances")
    data["sheetInstances"] = [{"path": p.atom(), "page": p.find("page").atom() if p.find("page") else None}
                              for p in (si.find_all("path") if si else [])]
    data["nets"] = None
    missing.add("nets", "la conectividad del esquema la calcula el motor; usar la netlist exportada por kicad-cli "
                        "(`pcbfi.py engine netlist`). El parser estático no la deduce de la geometría de cables")
    data["units"] = {"value": "mm", "basis": "format_spec", "reference": FORMAT_DOC}
    return data
