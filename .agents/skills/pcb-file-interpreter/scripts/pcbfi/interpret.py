"""Orquestador de interpretación: entradas -> detección -> parser -> proyecto -> JSON.

Salida conforme a schema/pcb-interpretation.v1.schema.json. Determinista: no incluye
fecha ni rutas absolutas, salvo que se pida `timestamp=True`.
"""
from __future__ import annotations

import csv
import json
import os
import time
from collections import Counter
from pathlib import Path, PurePosixPath
from typing import Any, Dict, List, Optional, Tuple

from . import capabilities, fab, kicad_pcb, kicad_rules, kicad_sch, reports
from .common import DISCLAIMER, SCHEMA_ID, TOOL_NAME, TOOL_VERSION, Missing, decode_text, sha256_bytes
from .detect import detect
from .safezip import ZipLimits, read_zip
from .sexpr import SExprError

MAX_FILE_BYTES = 64 * 1024 * 1024
MAX_DIR_FILES = 5000
MAX_SHEET_DEPTH = 32


class Source:
    def __init__(self, display: str, container: str, data: bytes):
        self.display = display
        self.container = container  # carpeta o ZIP de origen (para asociar archivos por nombre)
        self.data = data

    @property
    def basename(self) -> str:
        return PurePosixPath(self.display.split("!")[-1]).name


def collect(paths: List[str], zip_limits: Optional[ZipLimits] = None) -> Tuple[List[Source], List[Dict[str, Any]]]:
    sources: List[Source] = []
    problems: List[Dict[str, Any]] = []
    parents = [Path(p).absolute().parent for p in paths]
    base = Path(os.path.commonpath(parents)) if parents else Path(".")
    file_names = [Path(p).name for p in paths if Path(p).is_file()]
    separate_revisions = len(set(file_names)) != len(file_names)
    for p in paths:
        path = Path(p)
        label = path.absolute().relative_to(base).as_posix()
        if path.is_symlink():
            problems.append({"input": path.name, "code": "symlink_rejected"})
            continue
        if path.is_dir():
            n = 0
            for dirpath, dirnames, filenames in os.walk(path, followlinks=False):
                dirnames[:] = sorted(d for d in dirnames if not d.startswith(".") and not Path(dirpath, d).is_symlink())
                for f in sorted(filenames):
                    fp = Path(dirpath, f)
                    if f.startswith(".") or fp.is_symlink() or not fp.is_file():
                        continue
                    n += 1
                    if n > MAX_DIR_FILES:
                        problems.append({"input": path.name, "code": "too_many_files"})
                        break
                    rel = fp.relative_to(path).as_posix()
                    parent = Path(rel).parent.as_posix()
                    _add_file(fp, f"{label}/{rel}", label if parent == "." else f"{label}/{parent}",
                              sources, problems, zip_limits)
        elif path.is_file():
            _add_file(path, label, str(PurePosixPath(label).parent) if separate_revisions else ".", sources, problems, zip_limits)
        else:
            problems.append({"input": path.name, "code": "not_found"})
    return sources, problems


def _add_file(fp: Path, display: str, container: str, sources, problems, zip_limits) -> None:
    size = fp.stat().st_size
    if size > MAX_FILE_BYTES:
        problems.append({"input": display, "code": "file_too_large", "bytes": size})
        return
    data = fp.read_bytes()
    if data[:4] in (b"PK\x03\x04", b"PK\x05\x06"):
        zr = read_zip(data, zip_limits)
        problems.append({"input": display, "code": "zip_opened", "sha256": sha256_bytes(data), "bytes": len(data),
                         "rejected": zr.rejected, "skipped": zr.skipped, "error": zr.error})
        for name in sorted(zr.members):
            sources.append(Source(f"{display}!{name}", f"{display}!{PurePosixPath(name).parent.as_posix()}",
                                  zr.members[name]))
        return
    sources.append(Source(display, container, data))


def _parse(fmt: str, text: str, missing: Missing) -> Dict[str, Any]:
    if fmt == "kicad_pcb":
        return kicad_pcb.interpret(text, missing)
    if fmt == "kicad_sch":
        return kicad_sch.interpret(text, missing)
    if fmt == "kicad_pro":
        return kicad_rules.interpret_pro(text, missing)
    if fmt == "kicad_dru":
        return kicad_rules.interpret_dru(text, missing)
    if fmt == "kicad_drc_report":
        return reports.interpret_drc(json.loads(text), missing)
    if fmt == "kicad_erc_report":
        return reports.interpret_erc(json.loads(text), missing)
    if fmt == "gerber":
        return fab.interpret_gerber(text, missing)
    if fmt == "gerber_job":
        return fab.interpret_gbrjob(json.loads(text), missing)
    if fmt == "excellon":
        return fab.interpret_excellon(text, missing)
    if fmt == "pos_kicad_ascii":
        return fab.interpret_pos_ascii(text, missing)
    if fmt == "pos_csv":
        return fab.interpret_pos_csv(text, missing)
    if fmt == "bom_csv":
        return fab.interpret_bom(text, missing)
    if fmt == "ipc_d_356":
        return fab.interpret_ipc356(text, missing)
    if fmt == "kicad_netlist":
        return fab.interpret_netlist(text, missing)
    raise KeyError(fmt)


PARSEABLE = {"kicad_pcb", "kicad_sch", "kicad_pro", "kicad_dru", "kicad_drc_report", "kicad_erc_report", "gerber",
             "gerber_job", "excellon", "pos_kicad_ascii", "pos_csv", "bom_csv", "ipc_d_356", "kicad_netlist"}


def interpret_source(src: Source, detail: str = "summary") -> Dict[str, Any]:
    det = detect(src.basename, src.data)
    fmt = det["format"]
    cap = capabilities.capability(fmt)
    out: Dict[str, Any] = {
        "name": src.display, "sha256": sha256_bytes(src.data), "bytes": len(src.data), "detected": det,
        "artifactClass": cap["class"], "supportStatus": cap["status"], "status": None, "error": None,
        "data": None, "missing": [], "capabilities": {k: cap[k] for k in ("interpret", "edit", "notRecoverable", "limits")},
    }
    if fmt in ("unknown", "sexpr_unknown") and det["extension"] in (".kicad_pcb", ".kicad_sch", ".kicad_pro", ".kicad_dru"):
        out["status"] = "invalid"
        out["error"] = {"code": "content_mismatch",
                        "message": f"la extensión {det['extension']} no coincide con el contenido ({det['evidence']})"}
        return out
    if fmt not in PARSEABLE:
        out["status"] = "invalid" if fmt in ("empty", "json_invalid", "binary_unknown", "gerber_incomplete") else (
            "recognized_not_parsed" if cap["status"] == "detect_only" else "unsupported")
        if out["status"] == "invalid":
            out["error"] = {"code": fmt, "message": det["evidence"]}
        return out
    text = decode_text(src.data)
    missing = Missing()
    t0 = time.perf_counter()
    try:
        data = _parse(fmt, text or "", missing)
        out["status"] = "parsed"
    except SExprError as e:
        out["status"] = "invalid"
        out["error"] = {"code": f"sexpr_{e.code}", "message": str(e), "offset": e.offset}
        return out
    except (ValueError, KeyError, IndexError, AttributeError, TypeError, RecursionError, csv.Error) as e:
        out["status"] = "invalid"
        out["error"] = {"code": "parse_error", "message": f"{type(e).__name__}: {str(e)[:300]}"}
        return out
    out["parseMs"] = round((time.perf_counter() - t0) * 1000, 3)
    if isinstance(data, dict):
        data.pop("_raw", None)
        if detail == "summary" and fmt == "kicad_pcb":
            data.pop("tracks", None)
            data.pop("vias", None)
            for f in data.get("footprints", []):
                f["padCount"] = len(f.get("pads", []))
                f.pop("pads", None)
    out["data"] = data
    out["missing"] = missing.to_list()
    return out


# ---------------------------------------------------------------- proyecto
def _by_container(files, sources):
    groups: Dict[str, List[Tuple[Dict[str, Any], Source]]] = {}
    for f, s in zip(files, sources):
        groups.setdefault(s.container, []).append((f, s))
    return groups


def _sch_refs(sch_files: List[Dict[str, Any]], project_stem: str) -> List[str]:
    refs = []
    for f in sch_files:
        for s in f["data"]["symbols"]:
            if s["isPower"] or s.get("onBoard") is False:
                continue
            ref = None
            for inst in s.get("instanceReferences") or []:
                if inst["project"] == project_stem and inst["reference"]:
                    ref = inst["reference"]
            refs.append(ref or s.get("reference"))
    return sorted(r for r in refs if r)


def assemble_projects(files: List[Dict[str, Any]], sources: List[Source]) -> List[Dict[str, Any]]:
    projects = []
    for container, items in sorted(_by_container(files, sources).items()):
        by_name = {s.basename: (f, s) for f, s in items}
        boards = [(f, s) for f, s in items if f["detected"]["format"] == "kicad_pcb" and f["status"] == "parsed"]
        roots = [(f, s) for f, s in items if f["detected"]["format"] == "kicad_sch" and f["status"] == "parsed"]
        # Un esquema es raíz si ningún otro esquema del contenedor lo referencia como hoja.
        referenced = {c.get("file") for f, s in roots for c in f["data"]["childSheets"] if c.get("file")}
        stems = sorted({PurePosixPath(s.basename).stem for f, s in boards} |
                       {PurePosixPath(s.basename).stem for f, s in items if f["detected"]["format"] == "kicad_pro"} |
                       {PurePosixPath(s.basename).stem for f, s in roots if s.basename not in referenced})
        for stem in stems:
            pcb = by_name.get(f"{stem}.kicad_pcb")
            if pcb and pcb[0]["detected"]["format"] != "kicad_pcb":
                pcb = None
            pro = by_name.get(f"{stem}.kicad_pro")
            if pro and pro[0]["status"] == "parsed" and pro[0]["detected"]["format"] != "kicad_pro":
                pro = None
            dru = by_name.get(f"{stem}.kicad_dru")
            if dru and dru[0]["detected"]["format"] != "kicad_dru":
                dru = None
            sch = by_name.get(f"{stem}.kicad_sch")
            if sch and sch[0]["detected"]["format"] != "kicad_sch":
                sch = None
            proj: Dict[str, Any] = {"container": container, "stem": stem,
                                    "files": {k: (v[1].display if v else None) for k, v in
                                              (("board", pcb), ("project", pro), ("rules", dru), ("rootSchematic", sch))}}
            miss = Missing()
            for k, v in proj["files"].items():
                if v is None:
                    miss.add(f"files.{k}", f"no se entregó {stem}.{ {'board': 'kicad_pcb', 'project': 'kicad_pro', 'rules': 'kicad_dru', 'rootSchematic': 'kicad_sch'}[k]}")
            # rulesHash
            try:
                pro_text = decode_text(pro[1].data) if pro and pro[0]["status"] == "parsed" else None
                h, detail = kicad_rules.rules_hash(pro_text, dru[1].data if dru else None,
                                                   decode_text(pcb[1].data) if pcb and pcb[0]["status"] == "parsed" else None)
                proj["rulesHash"] = h
                proj["rulesHashDetail"] = detail
            except Exception as e:  # noqa: BLE001 - se reporta, no se oculta
                proj["rulesHash"] = None
                proj["rulesHashDetail"] = {"error": f"{type(e).__name__}: {e}"}
            if pro and pro[0]["status"] != "parsed":
                proj["rulesHash"] = None
                proj["rulesHashDetail"] = {"error": "kicad_pro inválido: tool_error / input_invalid según el contrato"}
            # jerarquía
            sheets_found, sheets_missing = [], []
            if sch and sch[0]["status"] == "parsed":
                seen = set()
                stack = [(sch, 0)]
                while stack:
                    (f, s), depth = stack.pop()
                    if s.basename in seen or depth > MAX_SHEET_DEPTH:
                        continue
                    seen.add(s.basename)
                    sheets_found.append(s.display)
                    for child in f["data"]["childSheets"]:
                        cf = child.get("file")
                        if not cf or "/" in cf or "\\" in cf or cf.startswith("."):
                            sheets_missing.append({"file": cf, "reason": "ruta no simple: no se sigue fuera del contenedor"})
                            continue
                        c = by_name.get(cf)
                        if c is None or c[0]["status"] != "parsed" or c[0]["detected"]["format"] != "kicad_sch":
                            sheets_missing.append({"file": cf, "reason": "no está entre las entradas o no se pudo leer"})
                        else:
                            stack.append((c, depth + 1))
                proj["hierarchy"] = {"sheetsResolved": sorted(sheets_found), "sheetsMissing": sheets_missing}
                for m in sheets_missing:
                    miss.add(f"hierarchy.{m['file']}", m["reason"])
                sch_files = [by_name[PurePosixPath(x.split("!")[-1]).name][0] for x in sheets_found]
                if pcb and pcb[0]["status"] == "parsed":
                    fp_refs = sorted(f["reference"] for f in pcb[0]["data"]["footprints"] if f["reference"]
                                     and "board_only" not in f["attributes"])
                    srefs = _sch_refs(sch_files, stem)
                    proj["staticReferenceCrossCheck"] = {
                        "onlyInSchematic": sorted(set(srefs) - set(fp_refs)),
                        "onlyInBoard": sorted(set(fp_refs) - set(srefs)),
                        "note": "Comparación estática de referencias. No reemplaza la paridad del motor "
                                "(`engine drc --parity`).",
                    }
            else:
                proj["hierarchy"] = None
            proj["missing"] = miss.to_list()
            projects.append(proj)
    return projects


def assemble_fabrication(files: List[Dict[str, Any]], sources: List[Source]) -> List[Dict[str, Any]]:
    """Un conjunto de fabricación por carpeta o ZIP. Solo cruza lo que los archivos declaran."""
    sets = []
    for container, items in sorted(_by_container(files, sources).items()):
        fab_files = [f for f, _ in items if f["artifactClass"] in (capabilities.FAB, capabilities.ASSEMBLY)
                     and f["status"] == "parsed"]
        if not fab_files:
            continue
        by_fmt: Dict[str, List[Dict[str, Any]]] = {}
        for f in fab_files:
            by_fmt.setdefault(f["detected"]["format"], []).append(f)
        layers = sorted(({"file": f["name"], "fileFunction": f["data"]["fileFunction"], "units": f["data"]["units"]["value"]}
                         for f in by_fmt.get("gerber", [])), key=lambda x: x["file"])
        drills = sorted(({"file": f["name"], "plated": f["data"]["plated"], "units": f["data"]["units"]["value"],
                          "tools": [[t["tool"], t["diameter"], t["hits"]] for t in f["data"]["tools"]]}
                         for f in by_fmt.get("excellon", [])), key=lambda x: x["file"])
        miss = Missing()
        funcs = [",".join(l["fileFunction"] or []) for l in layers]
        if layers and not any(x.startswith("Profile") for x in funcs):
            miss.add("profile", "no hay Gerber con FileFunction Profile (contorno)")
        if layers and not any(x.startswith("Copper") for x in funcs):
            miss.add("copper", "no hay Gerber con FileFunction Copper")
        if layers and not drills:
            miss.add("drill", "hay Gerber pero ningún archivo de taladros")
        for l in layers:
            if l["fileFunction"] is None:
                miss.add(f"fileFunction:{l['file']}", "capa sin %TF.FileFunction; no se deduce del nombre")
            if l["units"] is None:
                miss.add(f"units:{l['file']}", "Gerber sin unidades declaradas")
        for d in drills:
            if d["units"] is None:
                miss.add(f"units:{d['file']}", "taladros sin unidades declaradas")
            if d["plated"] is None:
                miss.add(f"plated:{d['file']}", "taladros sin metalizado declarado")
        checks: Dict[str, Any] = {}
        present = {PurePosixPath(f["name"].split("!")[-1]).name for f, _ in items}
        for job in by_fmt.get("gerber_job", []):
            listed = [x["path"] for x in job["data"]["files"] if x.get("path")]
            checks["jobFilesNotPresent"] = sorted(set(listed) - present)
        refsets = {}
        for fmt, key in (("pos_kicad_ascii", "positions"), ("pos_csv", "positionsCsv")):
            for f in by_fmt.get(fmt, []):
                refsets[key] = {c["ref"] for c in f["data"]["components"] if c["ref"]}
        for f in by_fmt.get("bom_csv", []):
            refsets["bom"] = {r for line in f["data"]["lines"] for r in line["refs"]}
        for f in by_fmt.get("kicad_netlist", []):
            refsets["netlist"] = {c["ref"] for c in f["data"]["components"] if c["ref"]}
        names = sorted(refsets)
        diffs = []
        for i, a in enumerate(names):
            for b in names[i + 1:]:
                only_a, only_b = sorted(refsets[a] - refsets[b]), sorted(refsets[b] - refsets[a])
                if only_a or only_b:
                    diffs.append({"a": a, "b": b, "onlyInA": only_a, "onlyInB": only_b})
        if len(names) >= 2:
            checks["referenceSets"] = {"compared": names, "differences": diffs,
                                       "note": "Diferencias entre listas declaradas; una huella sin montaje puede faltar en posiciones a propósito."}
        sets.append({"container": container, "gerberLayers": layers, "drillFiles": drills, "crossChecks": checks,
                     "missing": miss.to_list(),
                     "note": ("Un conjunto de fabricación es una salida: no se puede editar ni contiene las reglas de "
                              "diseño. Para cambiar la placa se edita el diseño KiCad y se reexporta.")})
    return sets


def interpret_paths(paths: List[str], *, detail: str = "summary", timestamp: bool = False,
                    zip_limits: Optional[ZipLimits] = None) -> Dict[str, Any]:
    sources, problems = collect(paths, zip_limits)
    files = [interpret_source(s, detail) for s in sources]
    classes = Counter(f["artifactClass"] for f in files)
    out: Dict[str, Any] = {
        "schema": SCHEMA_ID,
        "tool": {"name": TOOL_NAME, "version": TOOL_VERSION},
        "inputProblems": problems,
        "files": files,
        "projects": assemble_projects(files, sources),
        "fabrication": assemble_fabrication(files, sources),
        "summary": {
            "files": len(files),
            "byClass": dict(sorted(classes.items())),
            "byStatus": dict(sorted(Counter(f["status"] for f in files).items())),
            "byFormat": dict(sorted(Counter(f["detected"]["format"] for f in files).items())),
        },
        "notChecked": [
            "DRC/ERC: este comando no ejecuta el motor; usar `pcbfi.py engine drc|erc`.",
            "Simulación eléctrica, térmica, EMC y mecánica: no se ejecutan aquí.",
            "Fabricabilidad con un proveedor concreto.",
            "Cualquier campo listado en `missing`.",
        ],
        "disclaimer": DISCLAIMER,
    }
    if timestamp:
        out["generatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    return out
