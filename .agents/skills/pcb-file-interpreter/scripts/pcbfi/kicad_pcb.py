"""Interpretación de placas KiCad (.kicad_pcb, S-expression; KiCad 5 `module` y 6+ `footprint`)."""
from __future__ import annotations

import math
from collections import Counter, defaultdict
from typing import Any, Dict, List, Optional

from .common import Missing, num, xy
from .sexpr import Atom, Node, parse

FORMAT_DOC = "https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/"


def _net_of(node: Node, net_names: Dict[int, str]) -> Optional[str]:
    """(net 3 "X") en KiCad 6–9, (net 3) con tabla en la raíz, o (net "X") en KiCad 10."""
    n = node.find("net")
    if n is None:
        return None
    a = [c for c in n.children[1:] if isinstance(c, Atom)]
    if not a:
        return None
    if len(a) >= 2:
        return a[1].value
    if a[0].quoted:
        return a[0].value
    code = num(a[0].value)
    if code is not None and float(code).is_integer() and int(code) in net_names:
        return net_names[int(code)]
    return a[0].value


def _layers(node: Node) -> List[str]:
    out: List[str] = []
    for tag in ("layer", "layers"):
        n = node.find(tag)
        if n is not None:
            out.extend(n.atoms())
    return out


def _props(fp: Node) -> Dict[str, str]:
    props: Dict[str, str] = {}
    for p in fp.find_all("property"):
        a = p.atoms()
        if len(a) >= 2:
            props[a[0]] = a[1]
    for t in fp.find_all("fp_text"):  # KiCad 5
        a = t.atoms()
        if len(a) >= 2 and a[0] in ("reference", "value"):
            props.setdefault(a[0].capitalize(), a[1])
    return props


def _drill(pad: Node) -> Optional[Dict[str, Any]]:
    d = pad.find("drill")
    if d is None:
        return None
    a = d.atoms()
    if not a:
        return None
    if a[0] == "oval":
        vals = [num(x) for x in a[1:3]]
        return {"shape": "oval", "diameter": vals[0], "width": vals[0], "height": vals[1] if len(vals) > 1 else None}
    return {"shape": "round", "diameter": num(a[0])}


def _seg_len(s: Node) -> Optional[float]:
    a, b = xy(s, "start"), xy(s, "end")
    if a is None or b is None:
        return None
    return math.hypot(b["x"] - a["x"], b["y"] - a["y"])


def interpret(text: str, missing: Missing) -> Dict[str, Any]:
    root = parse(text)
    if root.tag != "kicad_pcb":
        raise ValueError(f"la raíz es '{root.tag}', no 'kicad_pcb'")
    data: Dict[str, Any] = {}

    v = root.find("version")
    gen = root.find("generator")
    genv = root.find("generator_version")
    host = root.find("host")  # KiCad 5: (host pcbnew 5.1.12)
    data["version"] = {
        "fileFormat": v.atom() if v else None,
        "generator": gen.atom() if gen else (host.atom(0) if host else None),
        "generatorVersion": genv.atom() if genv else (host.atom(1) if host else None),
        "declaredBy": "generator" if (gen or genv) else ("host" if host else None),
    }
    if v is None:
        missing.add("version.fileFormat", "el archivo no declara (version …)")
    if genv is None and host is None:
        missing.add("version.generatorVersion", "el archivo no declara (generator_version …) ni (host …); no se deduce de la fecha de formato")

    general = root.find("general")
    thickness = num(general.find("thickness").atom()) if general is not None and general.find("thickness") else None
    data["boardThickness"] = thickness
    if thickness is None:
        missing.add("boardThickness", "(general (thickness …)) ausente")

    # Capas
    layers = []
    ln = root.find("layers")
    if ln is not None:
        for l in ln.subnodes():
            a = [l.tag] + l.atoms()
            layers.append({"id": a[0], "name": a[1] if len(a) > 1 else None, "type": a[2] if len(a) > 2 else None,
                           "userName": a[3] if len(a) > 3 else None})
    data["layers"] = layers
    copper = [l["name"] for l in layers if l["name"] and l["name"].endswith(".Cu")]
    data["copperLayerCount"] = len(copper) if layers else None
    missing.check(layers or None, "layers", "(layers …) ausente")

    # Setup y stackup
    setup = root.find("setup")
    stackup = None
    setup_values: Dict[str, Any] = {}
    if setup is not None:
        st = setup.find("stackup")
        if st is not None:
            sl = []
            for l in st.find_all("layer"):
                entry: Dict[str, Any] = {"name": l.atom()}
                for key in ("type", "thickness", "material", "epsilon_r", "loss_tangent", "color"):
                    n = l.find(key)
                    if n is not None:
                        val = n.atom()
                        entry[key] = num(val) if key in ("thickness", "epsilon_r", "loss_tangent") else val
                sl.append(entry)
            extras = {}
            for key in ("copper_finish", "dielectric_constraints", "edge_connector", "castellated_pads", "edge_plating"):
                n = st.find(key)
                extras[key] = n.atom() if n is not None else None
            declared = [e.get("thickness") for e in sl if e.get("thickness") is not None]
            stackup = {"layers": sl, **extras,
                       "sumOfDeclaredThicknesses": round(sum(declared), 6) if declared else None,
                       "layersWithoutThickness": [e["name"] for e in sl if e.get("thickness") is None]}
            for e in sl:
                if e.get("type") in ("core", "prepreg") and "material" not in e:
                    missing.add(f"stackup.{e['name']}.material", "dieléctrico sin material declarado")
        for c in setup.subnodes():
            if c.tag in ("stackup", "pcbplotparams"):
                continue
            a = c.atoms()
            if c.subnodes():
                continue
            setup_values[c.tag] = (num(a[0]) if len(a) == 1 and num(a[0]) is not None else (a[0] if len(a) == 1 else a))
    data["stackup"] = stackup
    if stackup is None:
        missing.add("stackup", "la placa no declara (setup (stackup …)); espesores, materiales y dieléctricos no se infieren")
    data["boardSetup"] = setup_values
    if setup is None:
        missing.add("boardSetup", "(setup …) ausente")

    # Redes
    net_names: Dict[int, str] = {}
    nets = []
    for n in root.find_all("net"):
        a = n.atoms()
        if len(a) >= 2 and num(a[0]) is not None:
            net_names[int(float(a[0]))] = a[1]
            nets.append({"code": int(float(a[0])), "name": a[1]})
        elif len(a) == 1:
            nets.append({"code": None, "name": a[0]})
    data["nets"] = nets
    data["netsSource"] = "root_declarations" if nets else None

    # Clases de red heredadas (KiCad 5)
    legacy_classes = []
    for nc in root.find_all("net_class"):
        a = nc.atoms()
        entry = {"name": a[0] if a else None, "nets": [x.atom() for x in nc.find_all("add_net")]}
        for key in ("clearance", "trace_width", "via_dia", "via_drill", "uvia_dia", "uvia_drill"):
            k = nc.find(key)
            if k is not None:
                entry[key] = num(k.atom())
        legacy_classes.append(entry)
    data["legacyNetClasses"] = legacy_classes

    # Huellas / componentes
    fps = []
    drills: Counter = Counter()
    pad_count = 0
    for fp in root.find_all("footprint") + root.find_all("module"):
        props = _props(fp)
        at = xy(fp)
        attr = fp.find("attr")
        pads = []
        for p in fp.find_all("pad"):
            pa = p.atoms()
            dr = _drill(p)
            pad = {
                "number": pa[0] if pa else None,
                "type": pa[1] if len(pa) > 1 else None,
                "shape": pa[2] if len(pa) > 2 else None,
                "at": xy(p),
                "size": (lambda s: {"w": num(s.atom(0)), "h": num(s.atom(1))} if s else None)(p.find("size")),
                "drill": dr,
                "layers": _layers(p),
                "net": _net_of(p, net_names),
                "uuid": (p.find("uuid") or p.find("tstamp")).atom() if (p.find("uuid") or p.find("tstamp")) else None,
            }
            pads.append(pad)
            pad_count += 1
            if dr and dr.get("diameter") is not None:
                plated = pad["type"] == "thru_hole"
                key = (round(dr["diameter"], 6), "pad", plated, dr["shape"])
                drills[key] += 1
        uuid_n = fp.find("uuid") or fp.find("tstamp")
        ref = props.get("Reference")
        entry = {
            "uuid": uuid_n.atom() if uuid_n else None,
            "libId": fp.atom(),
            "reference": ref,
            "value": props.get("Value"),
            "layer": (fp.find("layer").atom() if fp.find("layer") else None),
            "at": at,
            "attributes": attr.atoms() if attr is not None else [],
            "path": fp.find("path").atom() if fp.find("path") else None,
            "properties": {k: v for k, v in props.items() if k not in ("Reference", "Value")},
            "pads": pads,
            "legacyModuleSyntax": fp.tag == "module",
        }
        if ref is None:
            missing.add(f"footprints[{len(fps)}].reference", "huella sin referencia")
        fps.append(entry)
    data["footprints"] = fps

    # Pistas, vías, zonas
    segs = root.find_all("segment")
    arcs = root.find_all("arc")
    vias = root.find_all("via")
    zones = root.find_all("zone")
    width_hist: Dict[str, Counter] = defaultdict(Counter)
    length_by_net: Dict[str, float] = defaultdict(float)
    tracks = []
    for s in segs:
        w = num(s.find("width").atom()) if s.find("width") else None
        layer = s.find("layer").atom() if s.find("layer") else None
        net = _net_of(s, net_names)
        L = _seg_len(s)
        width_hist[layer or "?"][w] += 1
        if L is not None and net is not None:
            length_by_net[net] += L
        u = s.find("uuid") or s.find("tstamp")
        tracks.append({"uuid": u.atom() if u else None, "kind": "segment", "start": xy(s, "start"), "end": xy(s, "end"),
                       "width": w, "layer": layer, "net": net, "length": round(L, 6) if L is not None else None})
    for s in arcs:
        u = s.find("uuid") or s.find("tstamp")
        tracks.append({"uuid": u.atom() if u else None, "kind": "arc", "start": xy(s, "start"), "mid": xy(s, "mid"),
                       "end": xy(s, "end"), "width": num(s.find("width").atom()) if s.find("width") else None,
                       "layer": s.find("layer").atom() if s.find("layer") else None, "net": _net_of(s, net_names),
                       "length": None})
    via_list = []
    for vn in vias:
        size = num(vn.find("size").atom()) if vn.find("size") else None
        d = num(vn.find("drill").atom()) if vn.find("drill") else None
        vtype = "micro" if vn.has_flag("micro") else ("blind" if vn.has_flag("blind") else "through")
        u = vn.find("uuid") or vn.find("tstamp")
        via_list.append({"uuid": u.atom() if u else None, "at": xy(vn), "size": size, "drill": d, "type": vtype,
                         "layers": _layers(vn), "net": _net_of(vn, net_names)})
        if d is not None:
            drills[(round(d, 6), "via", True, "round")] += 1
        else:
            missing.add(f"vias[{len(via_list)-1}].drill", "vía sin (drill …) declarado")
    zone_list = []
    for z in zones:
        name = z.find("name")
        zone_list.append({
            "net": (z.find("net_name").atom() if z.find("net_name") else None),
            "layers": _layers(z),
            "name": name.atom() if name else None,
            "priority": num(z.find("priority").atom()) if z.find("priority") else None,
            "hasFilledPolygons": bool(z.find_all("filled_polygon")),
            "isKeepout": z.find("keepout") is not None,
        })
    data["tracks"] = tracks
    data["vias"] = via_list
    data["zones"] = zone_list
    data["trackWidthHistogram"] = {k: {str(w): c for w, c in sorted(v.items(), key=lambda t: (t[0] is None, t[0] or 0))}
                                   for k, v in sorted(width_hist.items())}
    data["straightSegmentLengthByNet"] = {k: round(v, 6) for k, v in sorted(length_by_net.items())}
    data["drills"] = [
        {"diameter": k[0], "source": k[1], "plated": k[2], "shape": k[3], "count": c}
        for k, c in sorted(drills.items(), key=lambda t: (t[0][0], t[0][1], t[0][3]))
    ]

    if not nets:
        names = set()
        for f in fps:
            names.update(p["net"] for p in f["pads"] if p["net"])
        names.update(t["net"] for t in tracks if t["net"])
        names.update(v["net"] for v in via_list if v["net"])
        names.update(z["net"] for z in zone_list if z["net"])
        data["nets"] = [{"code": None, "name": n} for n in sorted(names)]
        data["netsSource"] = "item_references" if names else None
        nets = data["nets"]
        if not names:
            missing.add("nets", "no hay redes declaradas ni referenciadas por pads, pistas, vías o zonas")

    # Contorno (Edge.Cuts) y caja envolvente geométrica (derivada)
    xs: List[float] = []
    ys: List[float] = []
    edge_items = 0
    for g in root.subnodes():
        if not (g.tag or "").startswith("gr_"):
            continue
        if "Edge.Cuts" not in _layers(g):
            continue
        edge_items += 1
        for tag in ("start", "end", "mid", "center"):
            p = xy(g, tag)
            if p:
                xs.append(p["x"])
                ys.append(p["y"])
        if g.tag == "gr_circle":
            c, e = xy(g, "center"), xy(g, "end")
            if c and e:
                r = math.hypot(e["x"] - c["x"], e["y"] - c["y"])
                xs += [c["x"] - r, c["x"] + r]
                ys += [c["y"] - r, c["y"] + r]
        pts = g.find("pts")
        if pts is not None:
            for p in pts.find_all("xy"):
                a = p.atoms()
                xs.append(float(a[0]))
                ys.append(float(a[1]))
    outline = {"edgeCutsItems": edge_items, "bbox": None}
    if xs and ys:
        outline["bbox"] = {"minX": min(xs), "minY": min(ys), "maxX": max(xs), "maxY": max(ys),
                           "width": round(max(xs) - min(xs), 6), "height": round(max(ys) - min(ys), 6),
                           "derived": "caja envolvente de puntos de control; arcos aproximados por extremos"}
    else:
        missing.add("outline", "no hay gráficos en Edge.Cuts: el contorno de la placa no está definido")
    data["outline"] = outline

    data["counts"] = {
        "footprints": len(fps), "pads": pad_count, "segments": len(segs), "arcs": len(arcs), "vias": len(vias),
        "zones": len(zones), "nets": len(nets), "holes": sum(c for c in drills.values()),
    }
    data["units"] = {"value": "mm", "basis": "format_spec", "reference": FORMAT_DOC}
    return data
