"""Comparación A → B de reportes DRC/ERC según docs/pcbqa/CONTRACT.md.

Estados: still_present, moved, excluded, resolved, new. Solo `resolved` cuenta como
corregido y siempre se muestra junto a los `new`. Si las corridas no son comparables
(reglas distintas, reglas desconocidas con otra versión del motor, otro tipo de
comprobación, o alguna sin completar), todo queda `not_comparable`.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Any, Dict, List, Optional


def _pos_key(f: Dict[str, Any]):
    return tuple(sorted((round(i["pos"]["x"], 4), round(i["pos"]["y"], 4))
                        for i in f["items"] if isinstance(i.get("pos"), dict) and "x" in i["pos"]))


def _refs(f: Dict[str, Any]):
    return frozenset(i.get("uuid") or "" for i in f["items"])


def comparability(a: Dict[str, Any], b: Dict[str, Any]) -> Optional[str]:
    if a.get("kind") != b.get("kind"):
        return "check_type_differs"
    for r in (a, b):
        if r.get("result") in ("tool_error", "not_executed"):
            return "run_not_completed"
    ra, rb = a.get("rulesHash"), b.get("rulesHash")
    if (ra is None) != (rb is None) or (ra is not None and ra != rb):
        return "rules_changed"
    va = (a.get("engine") or {}).get("kicad_version")
    vb = (b.get("engine") or {}).get("kicad_version")
    if ra is None and va != vb:
        return "rules_unknown"
    if a.get("parity", {}).get("status") != b.get("parity", {}).get("status"):
        return "parity_scope_differs"
    return None


def compare(a: Dict[str, Any], b: Dict[str, Any]) -> Dict[str, Any]:
    """a y b: salida de reports.interpret_drc/erc, más opcional `rulesHash` y `result`."""
    reason = comparability(a, b)
    fa, fb = a.get("findings", []), b.get("findings", [])
    if reason:
        return {"comparable": False, "reason": reason,
                "items": [{"fingerprint": f["fingerprint"], "ruleCode": f["ruleCode"], "status": "not_comparable"} for f in fa],
                "counts": {"not_comparable": len(fa)},
                "note": "Cambiar, relajar o excluir una regla nunca cuenta como mejora (RU-17)."}
    by_fp_b: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for f in fb:
        by_fp_b[f["fingerprint"]].append(f)
    used_b = set()
    items = []
    for f in fa:
        cands = [x for x in by_fp_b.get(f["fingerprint"], []) if id(x) not in used_b]
        status = None
        match = None
        if cands:
            same_pos = [x for x in cands if _pos_key(x) == _pos_key(f)]
            match = (same_pos or cands)[0]
            used_b.add(id(match))
            if match["excluded"] and not f["excluded"]:
                status = "excluded"
            else:
                status = "still_present" if same_pos else "moved"
        else:
            alt = [x for x in fb if id(x) not in used_b and x["ruleCode"] == f["ruleCode"] and _refs(x) & _refs(f) - {""}]
            if alt:
                match = alt[0]
                used_b.add(id(match))
                status = "moved"
            elif f["ruleCode"] in set(b.get("coverage", {}).get("ignoredChecks") or []):
                status = "excluded"
            else:
                coverage = b.get("coverage", {})
                levels = coverage.get("includedSeverities") or []
                truncation = b.get("truncation", {}).get("suspected", [])
                limited = any(t["section"] == f["section"] and t["ruleCode"] in (None, f["ruleCode"])
                              for t in truncation)
                section = b.get("sections", {}).get(f["section"], {})
                parity_unknown = (f["section"] == "schematic_parity"
                                  and b.get("parity", {}).get("status") != "checked")
                if (section.get("present") is False or limited or parity_unknown
                        or "exclusion" not in levels or f["severity"] not in levels):
                    status = "not_comparable"
                else:
                    status = "resolved"
        items.append({"fingerprint": f["fingerprint"], "ruleCode": f["ruleCode"], "severity": f["severity"],
                      "section": f["section"], "pointerA": f["pointer"], "pointerB": match["pointer"] if match else None,
                      "status": status})
    for f in fb:
        if id(f) not in used_b:
            items.append({"fingerprint": f["fingerprint"], "ruleCode": f["ruleCode"], "severity": f["severity"],
                          "section": f["section"], "pointerA": None, "pointerB": f["pointer"], "status": "new"})
    counts: Dict[str, int] = defaultdict(int)
    for it in items:
        counts[it["status"]] += 1
    ev = (a.get("engine") or {}).get("kicad_version") != (b.get("engine") or {}).get("kicad_version")
    return {"comparable": True, "reason": None, "engineVersionChanged": ev, "items": items,
            "counts": dict(sorted(counts.items())),
            "note": "Solo `resolved` cuenta como corregido y se lee junto a `new`. `moved` y `excluded` no son corrección."}
