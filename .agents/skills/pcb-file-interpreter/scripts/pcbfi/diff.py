"""Diff semántico y geométrico entre dos interpretaciones de .kicad_pcb (detalle `full`)."""
from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

TOL = 1e-6


def _key(fp: Dict[str, Any]) -> str:
    return fp.get("uuid") or f"ref:{fp.get('reference')}"


def _pt_delta(a: Optional[Dict[str, float]], b: Optional[Dict[str, float]]):
    if not a or not b:
        return None
    dx, dy = b["x"] - a["x"], b["y"] - a["y"]
    dr = (b.get("rot") or 0.0) - (a.get("rot") or 0.0)
    if abs(dx) < TOL and abs(dy) < TOL and abs(dr) < TOL:
        return None
    return {"dx": round(dx, 6), "dy": round(dy, 6), "dRot": round(dr, 6), "distance": round(math.hypot(dx, dy), 6)}


def board_diff(a: Dict[str, Any], b: Dict[str, Any]) -> Dict[str, Any]:
    sem: Dict[str, Any] = {}
    geo: Dict[str, Any] = {}
    fa = {_key(f): f for f in a.get("footprints", [])}
    fb = {_key(f): f for f in b.get("footprints", [])}
    sem["footprintsAdded"] = sorted(fb[k].get("reference") or k for k in fb.keys() - fa.keys())
    sem["footprintsRemoved"] = sorted(fa[k].get("reference") or k for k in fa.keys() - fb.keys())
    changed, moved = [], []
    for k in sorted(fa.keys() & fb.keys()):
        x, y = fa[k], fb[k]
        fields = {f: {"from": x.get(f), "to": y.get(f)} for f in ("reference", "value", "libId", "layer", "attributes", "properties")
                  if x.get(f) != y.get(f)}
        if fields:
            changed.append({"footprint": x.get("reference") or k, "fields": fields})
        d = _pt_delta(x.get("at"), y.get("at"))
        if d:
            moved.append({"footprint": x.get("reference") or k, **d})
        pa = {(p.get("number"), p.get("uuid")): p for p in x.get("pads", [])}
        pb = {(p.get("number"), p.get("uuid")): p for p in y.get("pads", [])}
        for pk in sorted(pa.keys() & pb.keys(), key=str):
            if pa[pk].get("net") != pb[pk].get("net"):
                changed.append({"footprint": x.get("reference") or k, "pad": pk[0],
                                "fields": {"net": {"from": pa[pk].get("net"), "to": pb[pk].get("net")}}})
    sem["footprintsChanged"] = changed
    geo["footprintsMoved"] = moved
    na = {n["name"] for n in a.get("nets", [])}
    nb = {n["name"] for n in b.get("nets", [])}
    sem["netsAdded"], sem["netsRemoved"] = sorted(nb - na), sorted(na - nb)
    sem["layersChanged"] = a.get("layers") != b.get("layers")
    sem["stackupChanged"] = a.get("stackup") != b.get("stackup")
    sem["boardSetupChanged"] = {k: {"from": a.get("boardSetup", {}).get(k), "to": b.get("boardSetup", {}).get(k)}
                                for k in sorted(set(a.get("boardSetup", {})) | set(b.get("boardSetup", {})))
                                if a.get("boardSetup", {}).get(k) != b.get("boardSetup", {}).get(k)}
    ta = {t["uuid"]: t for t in a.get("tracks", []) if t.get("uuid")}
    tb = {t["uuid"]: t for t in b.get("tracks", []) if t.get("uuid")}
    tchanges = []
    for k in sorted(ta.keys() & tb.keys()):
        x, y = ta[k], tb[k]
        ch: Dict[str, Any] = {}
        for f in ("width", "layer", "net"):
            if x.get(f) != y.get(f):
                ch[f] = {"from": x.get(f), "to": y.get(f)}
        for f in ("start", "end", "mid"):
            d = _pt_delta(x.get(f), y.get(f))
            if d:
                ch[f] = d
        if ch:
            tchanges.append({"uuid": k, "net": x.get("net"), **ch})
    geo["tracksChanged"] = tchanges
    geo["tracksAdded"] = sorted(tb.keys() - ta.keys())
    geo["tracksRemoved"] = sorted(ta.keys() - tb.keys())
    va = {v["uuid"]: v for v in a.get("vias", []) if v.get("uuid")}
    vb = {v["uuid"]: v for v in b.get("vias", []) if v.get("uuid")}
    geo["viasChanged"] = [{"uuid": k, **({"at": _pt_delta(va[k]["at"], vb[k]["at"])} if _pt_delta(va[k]["at"], vb[k]["at"]) else {}),
                           **({"size": {"from": va[k]["size"], "to": vb[k]["size"]}} if va[k]["size"] != vb[k]["size"] else {}),
                           **({"drill": {"from": va[k]["drill"], "to": vb[k]["drill"]}} if va[k]["drill"] != vb[k]["drill"] else {})}
                          for k in sorted(va.keys() & vb.keys()) if va[k] != vb[k]]
    geo["viasAdded"], geo["viasRemoved"] = sorted(vb.keys() - va.keys()), sorted(va.keys() - vb.keys())
    geo["outlineChanged"] = a.get("outline") != b.get("outline")
    la, lb = a.get("straightSegmentLengthByNet", {}), b.get("straightSegmentLengthByNet", {})
    geo["trackLengthDeltaByNet"] = {k: round(lb.get(k, 0) - la.get(k, 0), 6) for k in sorted(set(la) | set(lb))
                                    if abs(lb.get(k, 0) - la.get(k, 0)) > TOL}
    sem["drillsChanged"] = a.get("drills") != b.get("drills")
    sem["countsDelta"] = {k: b.get("counts", {}).get(k, 0) - a.get("counts", {}).get(k, 0)
                          for k in sorted(set(a.get("counts", {})) | set(b.get("counts", {})))
                          if b.get("counts", {}).get(k, 0) != a.get("counts", {}).get(k, 0)}
    empty = not any(v for v in list(sem.values()) + list(geo.values()))
    return {"semantic": sem, "geometric": geo, "identical": empty}
