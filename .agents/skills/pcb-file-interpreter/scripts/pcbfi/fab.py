"""Artefactos de fabricación y montaje: Gerber RS-274X/X2, Excellon, Gerber job,
posiciones (KiCad ASCII y CSV), BOM CSV, IPC-D-356 y netlist S-expression de KiCad.

Todo es lectura de texto con límites. Lo que el archivo no declara se reporta como
ausente: por ejemplo, un Gerber sin %MO no tiene unidades; un CSV de posiciones no
declara unidades; un Gerber sin atributos X2 .N no permite recuperar redes.
"""
from __future__ import annotations

import csv
import io
import json
import re
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

from .common import Missing, num
from .sexpr import parse

MAX_LINES = 5_000_000
GERBER_SPEC = "The Gerber Layer Format Specification (Ucamco): comandos %FS, %MO y atributos X2 %TF/%TA/%TO"
EXCELLON_REF = "Formato Excellon (XNC); atributos #@! de KiCad según su documentación de exportación"

# ---------------------------------------------------------------- Gerber
_FS = re.compile(r"%FS([LT])([AI])X(\d)(\d)Y(\d)(\d)\*%")
_COORD = re.compile(r"([XYIJ])([+-]?\d+)")
_AD = re.compile(r"%ADD(\d+)([A-Za-z_.$][A-Za-z0-9_.$]*)(?:,([^*]*))?\*%")


def interpret_gerber(text: str, missing: Missing) -> Dict[str, Any]:
    # Los comandos extendidos van entre % y pueden ocupar varias líneas.
    fs = _FS.search(text)
    mo = re.search(r"%MO(MM|IN)\*%", text)
    tf: Dict[str, List[str]] = {}
    for m in re.finditer(r"%TF\.?([A-Za-z0-9_.$]+),?([^*]*)\*%", text):
        tf[m.group(1)] = [x for x in m.group(2).split(",")] if m.group(2) else []
    nets, comps, pins = set(), set(), set()
    for m in re.finditer(r"%TO\.(N|C|P),([^*]*)\*%", text):
        vals = m.group(2).split(",")
        if m.group(1) == "N":
            nets.update(v for v in vals if v)
        elif m.group(1) == "C":
            comps.add(vals[0])
        else:
            comps.add(vals[0])
            pins.add(",".join(vals[:2]))
    aper_funcs = Counter(m.group(1).split(",")[0] for m in re.finditer(r"%TA\.AperFunction,([^*]*)\*%", text))
    apertures = []
    for m in _AD.finditer(text):
        apertures.append({"d": int(m.group(1)), "template": m.group(2), "params": m.group(3)})
    macros = len(re.findall(r"%AM", text))
    ops = Counter()
    xs: List[int] = []
    ys: List[int] = []
    regions = 0
    lines = 0
    for raw in text.split("*"):
        lines += 1
        if lines > MAX_LINES:
            raise ValueError("demasiados comandos Gerber")
        cmd = raw.strip().lstrip("%")
        if not cmd or cmd.startswith(("G04", "TF", "TA", "TO", "TD", "FS", "MO", "AD", "AM", "LP", "LM", "LR", "LS", "SR")):
            if cmd.startswith("G36"):
                regions += 1
            continue
        if cmd.startswith("G36"):
            regions += 1
        m = re.search(r"D0?([123])$", cmd)
        if m and ("X" in cmd or "Y" in cmd):
            ops[{"1": "D01_interpolate", "2": "D02_move", "3": "D03_flash"}[m.group(1)]] += 1
            for c in _COORD.finditer(cmd):
                if c.group(1) == "X":
                    xs.append(int(c.group(2)))
                elif c.group(1) == "Y":
                    ys.append(int(c.group(2)))
    data: Dict[str, Any] = {}
    fmt = None
    if fs:
        fmt = {"zeroOmission": {"L": "leading", "T": "trailing"}[fs.group(1)],
               "notation": {"A": "absolute", "I": "incremental"}[fs.group(2)],
               "x": [int(fs.group(3)), int(fs.group(4))], "y": [int(fs.group(5)), int(fs.group(6))]}
    else:
        missing.add("formatSpecification", "sin %FS: las coordenadas no se pueden escalar")
    data["formatSpecification"] = fmt
    units = {"MM": "mm", "IN": "in"}.get(mo.group(1)) if mo else None
    data["units"] = {"value": units, "basis": "declared_in_file" if units else None, "reference": GERBER_SPEC}
    if units is None:
        missing.add("units", "sin %MO: la especificación lo exige y no se asume mm ni pulgadas")
    data["x2"] = {"present": bool(tf), "fileAttributes": tf}
    ff = tf.get("FileFunction")
    data["fileFunction"] = ff
    if ff is None:
        missing.add("fileFunction", "sin %TF.FileFunction: la capa no se deduce del nombre del archivo")
    data["generationSoftware"] = tf.get("GenerationSoftware")
    data["apertures"] = apertures
    data["apertureFunctions"] = dict(sorted(aper_funcs.items()))
    data["apertureMacros"] = macros
    data["operations"] = dict(sorted(ops.items()))
    data["regions"] = regions
    data["endOfFile"] = bool(re.search(r"M02\*\s*$", text.strip()))
    if not data["endOfFile"]:
        missing.add("M02", "el archivo no termina con M02 (posible truncado)")
    if fmt and units and xs and ys:
        scale = 10 ** fmt["x"][1]
        to_mm = 25.4 if units == "in" else 1.0
        data["extentMm"] = {"minX": min(xs) / scale * to_mm, "maxX": max(xs) / scale * to_mm,
                            "minY": min(ys) / scale * to_mm, "maxY": max(ys) / scale * to_mm,
                            "derived": "extremos de coordenadas, sin el tamaño de las aperturas"}
    else:
        data["extentMm"] = None
    data["netAttributes"] = {"nets": sorted(nets), "components": sorted(comps), "pinCount": len(pins)}
    if not nets:
        missing.add("netAttributes.nets", "sin atributos %TO.N: las redes no son recuperables desde este Gerber")
    return data


# ---------------------------------------------------------------- Gerber job (.gbrjob)
def interpret_gbrjob(doc: Dict[str, Any], missing: Missing) -> Dict[str, Any]:
    gs = doc.get("GeneralSpecs") or {}
    data = {
        "generationSoftware": (doc.get("Header") or {}).get("GenerationSoftware"),
        "size": gs.get("Size"), "layerNumber": gs.get("LayerNumber"), "boardThickness": gs.get("BoardThickness"),
        "finish": gs.get("Finish"), "designRules": doc.get("DesignRules"),
        "files": [{"path": f.get("Path"), "fileFunction": f.get("FileFunction"), "polarity": f.get("FilePolarity")}
                  for f in doc.get("FilesAttributes") or []],
        "materialStackup": doc.get("MaterialStackup"),
        "units": {"value": "mm", "basis": "format_spec", "reference": "Gerber Job Format (Ucamco): unidades en mm"},
    }
    for k, v in (("materialStackup", data["materialStackup"]), ("boardThickness", data["boardThickness"]),
                 ("designRules", data["designRules"])):
        missing.check(v, k, "el job file no lo declara")
    return data


# ---------------------------------------------------------------- Excellon
def interpret_excellon(text: str, missing: Missing) -> Dict[str, Any]:
    lines = text.splitlines()
    if len(lines) > MAX_LINES:
        raise ValueError("demasiadas líneas Excellon")
    units = None
    zeros = None
    attrs: Dict[str, List[str]] = {}
    tools: Dict[str, Dict[str, Any]] = {}
    pending_func = None
    current = None
    in_header = False
    header_seen = False
    end = False
    fmt_comment = None
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line.startswith(";"):
            m = re.match(r";\s*#@!\s*(TF|TA)\.([A-Za-z]+),(.*)$", line)
            if m:
                if m.group(1) == "TF":
                    attrs[m.group(2)] = m.group(3).split(",")
                else:
                    pending_func = m.group(3).split(",")
            if line.startswith("; FORMAT="):
                fmt_comment = line[2:]
            continue
        if line == "M48":
            in_header = header_seen = True
            continue
        if in_header and line in ("%", "M95"):
            in_header = False
            continue
        if in_header:
            m = re.match(r"^(METRIC|INCH)(?:,(LZ|TZ))?", line)
            if m:
                units = "mm" if m.group(1) == "METRIC" else "in"
                zeros = m.group(2)
                continue
            m = re.match(r"^T(\d+)(?:F\d+)?(?:S\d+)?C([\d.]+)", line)
            if m:
                tools[f"T{int(m.group(1))}"] = {"tool": f"T{int(m.group(1))}", "diameter": float(m.group(2)),
                                                "hits": 0, "slots": 0, "function": pending_func}
                pending_func = None
            continue
        if line in ("M30", "M00"):
            end = True
            continue
        m = re.match(r"^T(\d+)$", line)
        if m:
            current = f"T{int(m.group(1))}"
            continue
        if line.startswith(("X", "Y")) and current in tools:
            if "G85" in line:
                tools[current]["slots"] += 1
            else:
                tools[current]["hits"] += 1
        elif line.startswith(("G00", "M15")) and current in tools:
            tools[current]["slots"] += 1 if line.startswith("G00") else 0
    data: Dict[str, Any] = {"headerPresent": header_seen}
    data["units"] = {"value": units, "basis": "declared_in_file" if units else None, "reference": EXCELLON_REF}
    if units is None:
        missing.add("units", "sin METRIC/INCH en la cabecera; no se asumen unidades")
    data["zeroFormat"] = zeros
    data["formatComment"] = fmt_comment
    data["fileAttributes"] = attrs
    ff = attrs.get("FileFunction")
    plated = None
    if ff:
        plated = {"Plated": True, "NonPlated": False}.get(ff[0])
    data["plated"] = plated
    if plated is None:
        missing.add("plated", "el archivo no declara si los agujeros son metalizados (TF.FileFunction)")
    data["tools"] = list(tools.values())
    data["totalHits"] = sum(t["hits"] for t in tools.values())
    data["endOfProgram"] = end
    if not end:
        missing.add("M30", "sin fin de programa (posible truncado)")
    if not tools:
        missing.add("tools", "no hay herramientas declaradas")
    return data


# ---------------------------------------------------------------- Posiciones
POS_COLUMNS = ("Ref", "Val", "Package", "PosX", "PosY", "Rot", "Side")


def interpret_pos_ascii(text: str, missing: Missing) -> Dict[str, Any]:
    units = None
    angle = None
    header = None
    rows = []
    version = None
    for raw in text.splitlines():
        line = raw.rstrip()
        m = re.match(r"^## Unit = (\w+), Angle = (\w+)", line)
        if m:
            units, angle = m.group(1), m.group(2)
            continue
        m = re.match(r"^### Printed by KiCad version (.+)$", line)
        if m:
            version = m.group(1).strip()
            continue
        if line.startswith("# Ref"):
            header = line[1:].split()
            continue
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if header and len(parts) >= len(header):
            # Val y Package no llevan espacios en el formato ASCII de KiCad
            rows.append(dict(zip(header, parts[:len(header)])))
    return _pos_rows(rows, units, angle, "declared_in_file" if units else None, version, missing, header)


def interpret_pos_csv(text: str, missing: Missing) -> Dict[str, Any]:
    rdr = csv.DictReader(io.StringIO(text))
    rows = [dict(r) for r in rdr]
    missing.add("units", "el CSV de posiciones de KiCad no declara unidades; no se infieren")
    return _pos_rows(rows, None, None, None, None, missing, rdr.fieldnames)


def _pos_rows(rows, units, angle, basis, version, missing: Missing, header) -> Dict[str, Any]:
    out = []
    for r in rows:
        out.append({"ref": r.get("Ref"), "value": r.get("Val"), "package": r.get("Package"),
                    "x": num(r.get("PosX")), "y": num(r.get("PosY")), "rot": num(r.get("Rot")), "side": r.get("Side")})
    lacking = [c for c in POS_COLUMNS if not header or c not in header]
    for c in lacking:
        missing.add(f"columns.{c}", "columna ausente")
    return {"units": {"value": units, "basis": basis, "reference": "cabecera '## Unit =' de KiCad"},
            "angleUnits": angle, "generatorVersion": version, "components": out, "count": len(out),
            "sides": dict(Counter(r["side"] for r in out)),
            "coordinateNote": "KiCad exporta Y invertida respecto del lienzo (Y positiva hacia arriba)."}


# ---------------------------------------------------------------- BOM
REF_HEADERS = ("ref", "refs", "reference", "references", "designator", "designators", "refdes")
_RANGE = re.compile(r"^([A-Za-z_#]+)(\d+)-([A-Za-z_#]*)(\d+)$")


def _expand_refs(cell: str) -> Tuple[List[str], List[str]]:
    out, bad = [], []
    for tok in re.split(r"[,\s;]+", cell.strip()):
        if not tok:
            continue
        m = _RANGE.match(tok)
        if m and (not m.group(3) or m.group(3) == m.group(1)) and int(m.group(4)) >= int(m.group(2)) \
                and int(m.group(4)) - int(m.group(2)) <= 10000:
            out.extend(f"{m.group(1)}{i}" for i in range(int(m.group(2)), int(m.group(4)) + 1))
        elif re.match(r"^[A-Za-z_#]+\d+[A-Za-z]?$", tok):
            out.append(tok)
        else:
            bad.append(tok)
    return out, bad


def find_bom_header(text: str) -> Optional[Tuple[int, str, List[str]]]:
    sample = text[:65536]
    for delim in (",", ";", "\t"):
        rdr = csv.reader(io.StringIO(sample), delimiter=delim)
        for i, row in enumerate(rdr):
            if i > 20:
                break
            low = [c.strip().lower() for c in row]
            if any(h in low for h in REF_HEADERS) and len(row) >= 2:
                return i, delim, row
    return None


def interpret_bom(text: str, missing: Missing) -> Dict[str, Any]:
    hdr = find_bom_header(text)
    if hdr is None:
        raise ValueError("no se encontró una fila de cabecera con columna de referencias")
    idx, delim, header = hdr
    rows = list(csv.reader(io.StringIO(text), delimiter=delim))[idx + 1:]
    low = [h.strip().lower() for h in header]

    def col(*names):
        for n in names:
            if n in low:
                return low.index(n)
        return None

    c_ref = col(*REF_HEADERS)
    c_val = col("value", "val", "valor", "comment")
    c_fp = col("footprint", "package", "huella")
    c_qty = col("qty", "quantity", "cantidad")
    c_mpn = col("mpn", "manufacturer part number", "mfr part", "part number")
    c_mfr = col("manufacturer", "mfr", "fabricante")
    c_dnp = col("dnp", "do not populate")
    lines = []
    all_refs: List[str] = []
    issues = []
    for r in rows:
        if not any(x.strip() for x in r):
            continue
        g = lambda c: (r[c].strip() if c is not None and c < len(r) else None) or None  # noqa: E731
        refs, bad = _expand_refs(g(c_ref) or "")
        qty = num(g(c_qty))
        if qty is not None and refs and int(qty) != len(refs):
            issues.append({"refs": g(c_ref), "issue": f"Qty={g(c_qty)} no coincide con {len(refs)} referencias"})
        if bad:
            issues.append({"refs": g(c_ref), "issue": f"referencias no interpretables: {bad}"})
        all_refs.extend(refs)
        lines.append({"refs": refs, "value": g(c_val), "footprint": g(c_fp), "qty": qty, "mpn": g(c_mpn),
                      "manufacturer": g(c_mfr), "dnp": g(c_dnp)})
    dup = sorted(k for k, v in Counter(all_refs).items() if v > 1)
    for name, c in (("value", c_val), ("footprint", c_fp), ("qty", c_qty), ("mpn", c_mpn), ("manufacturer", c_mfr)):
        if c is None:
            missing.add(f"columns.{name}", "columna ausente en la BOM; no se rellena desde otras fuentes")
    return {"delimiter": delim, "headerRow": idx, "columns": header, "lines": lines, "lineCount": len(lines),
            "referenceCount": len(all_refs), "duplicateReferences": dup, "issues": issues,
            "units": {"value": None, "basis": None, "reference": "una BOM no tiene coordenadas"}}


# ---------------------------------------------------------------- IPC-D-356
def interpret_ipc356(text: str, missing: Missing) -> Dict[str, Any]:
    units = None
    unit_code = None
    nets: Dict[str, List[Dict[str, Any]]] = {}
    params: Dict[str, str] = {}
    unknown = 0
    for raw in text.splitlines():
        if raw.startswith("P  "):
            body = raw[3:].strip()
            key, _, val = body.partition(" ")
            params[key] = val.strip()
            if key == "UNITS":
                unit_code = val.strip()
            continue
        if raw[:3] in ("317", "327", "367") and len(raw) >= 30:
            net = raw[3:17].strip()
            ref = raw[20:26].strip()
            pin = raw[27:31].strip().lstrip("-")
            nets.setdefault(net, []).append({"ref": ref, "pin": pin, "record": raw[:3],
                                             "access": {"317": "through", "327": "smd", "367": "non_plated"}[raw[:3]]})
        elif raw.startswith("999"):
            continue
        elif raw.strip() and not raw.startswith("C "):
            unknown += 1
    if unit_code:
        units = {"CUST 0": "in (0.0001)", "CUST 1": "mm (0.001)", "CUST 2": "in (0.0001), grados"}.get(unit_code, unit_code)
    else:
        missing.add("units", "sin registro 'P  UNITS'")
    return {"parameters": params, "units": {"value": units, "basis": "declared_in_file" if unit_code else None,
                                            "reference": "IPC-D-356A, registro de parámetros UNITS"},
            "nets": {k: v for k, v in sorted(nets.items())}, "netCount": len([k for k in nets if k != "N/C"]),
            "unparsedLines": unknown,
            "limits": "Solo se leen red, referencia, pin y tipo de acceso de los registros 317/327/367."}


# ---------------------------------------------------------------- Netlist KiCad (S-expression)
def interpret_netlist(text: str, missing: Missing) -> Dict[str, Any]:
    root = parse(text)
    if root.tag != "export":
        raise ValueError("la raíz no es (export …)")
    ver = root.find("version")
    design = root.find("design")
    tool = design.find("tool").atom() if design is not None and design.find("tool") else None
    comps = []
    cn = root.find("components")
    for c in (cn.find_all("comp") if cn else []):
        comps.append({"ref": c.find("ref").atom() if c.find("ref") else None,
                      "value": c.find("value").atom() if c.find("value") else None,
                      "footprint": c.find("footprint").atom() if c.find("footprint") else None})
    nets = []
    nn = root.find("nets")
    for n in (nn.find_all("net") if nn else []):
        nodes = [{"ref": x.find("ref").atom() if x.find("ref") else None,
                  "pin": x.find("pin").atom() if x.find("pin") else None,
                  "pinType": x.find("pintype").atom() if x.find("pintype") else None} for x in n.find_all("node")]
        nets.append({"code": n.find("code").atom() if n.find("code") else None,
                     "name": n.find("name").atom() if n.find("name") else None,
                     "class": n.find("class").atom() if n.find("class") else None, "nodes": nodes})
    missing.check(nets, "nets", "la netlist no trae redes")
    return {"version": {"netlistFormat": ver.atom() if ver else None, "tool": tool}, "components": comps, "nets": nets,
            "units": {"value": None, "basis": None, "reference": "una netlist no tiene coordenadas"}}


def try_json(text: str, limit: int = 32 * 1024 * 1024) -> Optional[Any]:
    if len(text) > limit:
        return None
    try:
        return json.loads(text)
    except (json.JSONDecodeError, RecursionError):
        return None
