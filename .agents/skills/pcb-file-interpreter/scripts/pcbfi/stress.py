"""Pruebas de estrés no destructivas.

Todo se genera en memoria o en una carpeta temporal propia que se borra al final.
No toca fixtures ni originales y no ejecuta el contenido de ninguna entrada.

Casos:
- volumen: placas sintéticas benignas con N huellas y pistas; tiempo de parseo y caudal.
- combinaciones: conjuntos de archivos (placa sola, +pro, +dru, +sch, ZIP) y su estado.
- hostiles: anidamiento profundo, cadena sin cerrar, ZIP con traversal, symlink y bomba;
  se espera rechazo con código estable, nunca una excepción no controlada.
- motor (opcional): DRC con kicad-cli sobre placas sintéticas, con tiempo por tamaño.
"""
from __future__ import annotations

import io
import itertools
import platform
import shutil
import stat
import sys
import tempfile
import time
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional

from . import engine, reports
from .common import Missing
from .interpret import interpret_paths
from .safezip import ZipLimits, read_zip
from .sexpr import SExprError, parse


def synthetic_board(n_fp: int, n_seg: int) -> str:
    """Placa benigna: n_fp resistencias 0603 en rejilla y n_seg pistas cortas paralelas."""
    lines = ['(kicad_pcb (version 20240108) (generator "pcbfi-stress") (generator_version "8.0")',
             "  (general (thickness 1.6))", '  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))',
             "  (setup (pad_to_mask_clearance 0))", '  (net 0 "")']
    nets = max(1, n_fp)
    for i in range(1, nets + 1):
        lines.append(f'  (net {i} "N{i}")')
    side = int((n_fp ** 0.5) + 1)
    w = side * 3 + 10
    lines.append(f'  (gr_rect (start 0 0) (end {w} {w + n_seg * 0.5 + 10}) (stroke (width 0.1) (type default)) '
                 f'(fill none) (layer "Edge.Cuts") (uuid "00000000-0000-4000-8000-000000000000"))')
    for i in range(n_fp):
        x, y = 5 + (i % side) * 3, 5 + (i // side) * 3
        a, b = (i % nets) + 1, ((i + 1) % nets) + 1
        lines.append(
            f'  (footprint "Stress:R_0603" (layer "F.Cu") (uuid "10000000-0000-4000-8000-{i:012d}") (at {x} {y})\n'
            f'    (property "Reference" "R{i+1}" (at 0 -1.2 0) (layer "F.Fab") (uuid "20000000-0000-4000-8000-{i:012d}") (effects (font (size 0.5 0.5) (thickness 0.08))))\n'
            f'    (property "Value" "10k" (at 0 1.2 0) (layer "F.Fab") (uuid "30000000-0000-4000-8000-{i:012d}") (effects (font (size 0.5 0.5) (thickness 0.08))))\n'
            f'    (pad "1" smd rect (at -0.8 0) (size 0.8 0.95) (layers "F.Cu") (net {a} "N{a}") (uuid "40000000-0000-4000-8000-{i:012d}"))\n'
            f'    (pad "2" smd rect (at 0.8 0) (size 0.8 0.95) (layers "F.Cu") (net {b} "N{b}") (uuid "50000000-0000-4000-8000-{i:012d}")))')
    y0 = w + 5
    for j in range(n_seg):
        lines.append(f'  (segment (start 2 {y0 + j * 0.5}) (end 6 {y0 + j * 0.5}) (width 0.2) (layer "B.Cu") '
                     f'(net {(j % nets) + 1}) (uuid "60000000-0000-4000-8000-{j:012d}"))')
    lines.append(")")
    return "\n".join(lines) + "\n"


def _time(fn, repeat: int = 3):
    best = None
    res = None
    for _ in range(repeat):
        t0 = time.perf_counter()
        res = fn()
        dt = time.perf_counter() - t0
        best = dt if best is None else min(best, dt)
    return best, res


def _peak_rss_mb() -> Optional[float]:
    try:
        import resource
        v = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return round(v / (1024 * 1024 if sys.platform == "darwin" else 1024), 1)
    except Exception:  # noqa: BLE001 - plataforma sin `resource`
        return None


def volume(sizes: List[int], tmp: Path) -> List[Dict[str, Any]]:
    """Tiempo de parseo e interpretación por tamaño. Superar un límite es un resultado, no un fallo."""
    rows = []
    for n in sizes:
        txt = synthetic_board(n, n)
        p = tmp / f"vol-{n}.kicad_pcb"
        p.write_text(txt, encoding="utf-8")
        row: Dict[str, Any] = {"footprints": n, "segments": n, "bytes": len(txt.encode())}
        repeat = 1 if n >= 10000 else 3
        try:
            t_parse, _root = _time(lambda: parse(txt), repeat)
            row["sexprParseS"] = round(t_parse, 4)
        except SExprError as e:
            row["sexprParseS"] = None
            row["limitHit"] = e.code
        t_full, res = _time(lambda: interpret_paths([str(p)]), repeat)
        f = res["files"][0]
        row.update({"interpretS": round(t_full, 4), "MBperS": round(len(txt) / 1e6 / t_full, 2) if t_full else None,
                    "status": f["status"], "errorCode": (f["error"] or {}).get("code"),
                    "countsOk": bool(f["data"]) and f["data"]["counts"]["footprints"] == n and
                    f["data"]["counts"]["segments"] == n,
                    "peakRssMBSoFar": _peak_rss_mb()})
        rows.append(row)
    return rows


def combinations(fixture_dir: Path, tmp: Path) -> List[Dict[str, Any]]:
    """Todas las combinaciones no vacías de {pcb, pro, sch+hoja} de demo-led A, sueltas y en ZIP."""
    parts = {"pcb": ["demo.kicad_pcb"], "pro": ["demo.kicad_pro"], "sch": ["demo.kicad_sch", "led.kicad_sch"]}
    rows = []
    for r in range(1, len(parts) + 1):
        for combo in itertools.combinations(sorted(parts), r):
            d = tmp / ("combo-" + "-".join(combo))
            d.mkdir()
            for k in combo:
                for name in parts[k]:
                    shutil.copyfile(fixture_dir / name, d / name)
            zp = tmp / (d.name + ".zip")
            with zipfile.ZipFile(zp, "w") as z:
                for f in sorted(d.iterdir()):
                    z.write(f, f.name)
            for mode, target in (("dir", d), ("zip", zp)):
                res = interpret_paths([str(target)])
                proj = res["projects"][0] if res["projects"] else None
                rows.append({"files": list(combo), "mode": mode, "statuses": res["summary"]["byStatus"],
                             "project": bool(proj), "rulesHash": (proj or {}).get("rulesHash") is not None,
                             "missing": sorted(m["field"] for m in (proj or {}).get("missing", []))})
    return rows


def hostile(tmp: Path) -> List[Dict[str, Any]]:
    cases = []

    def expect_sexpr(name, text, code):
        try:
            parse(text)
            cases.append({"case": name, "ok": False, "got": "parsed"})
        except SExprError as e:
            cases.append({"case": name, "ok": e.code == code, "got": e.code, "expected": code})
        except RecursionError:
            cases.append({"case": name, "ok": False, "got": "RecursionError"})

    expect_sexpr("anidamiento 100000", "(" * 100000 + ")" * 100000, "too_deep")
    expect_sexpr("cadena sin cerrar", '(kicad_pcb (version "2024', "unterminated_string")
    expect_sexpr("paréntesis de cierre de más", "(kicad_pcb))", "unbalanced")
    expect_sexpr("segunda lista en la raíz", "(kicad_pcb) (otra)", "trailing_data")
    expect_sexpr("truncado", "(kicad_pcb (version 20240108) (net 0", "unbalanced")
    expect_sexpr("texto", "no es una placa", "not_a_list")
    try:
        parse("(a " + "x " * 2000 + ")", max_nodes=1000)
        cases.append({"case": "límite de nodos", "ok": False, "got": "parsed"})
    except SExprError as e:
        cases.append({"case": "límite de nodos", "ok": e.code == "too_many_nodes", "got": e.code})

    def zip_case(name, build, expect_code):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            build(z)
        r = read_zip(buf.getvalue(), ZipLimits(max_member_bytes=8 * 1024 * 1024, max_total_bytes=16 * 1024 * 1024))
        codes = [x["code"] for x in r.rejected] + ([r.error["code"]] if r.error else [])
        cases.append({"case": name, "ok": expect_code in codes, "got": codes, "extractedToDisk": False})

    zip_case("zip traversal", lambda z: z.writestr("../../escape.kicad_pcb", "(kicad_pcb)"), "path_traversal")
    zip_case("zip absoluto", lambda z: z.writestr("/etc/x.kicad_pcb", "(kicad_pcb)"), "absolute_path")

    def symlink(z):
        info = zipfile.ZipInfo("link.kicad_pcb")
        info.external_attr = (stat.S_IFLNK | 0o777) << 16
        z.writestr(info, "/etc/passwd")
    zip_case("zip symlink", symlink, "symlink")
    zip_case("zip bomba (ceros 12 MB)", lambda z: z.writestr("bomb.kicad_pcb", b"\0" * (12 * 1024 * 1024)), "member_too_large_declared")

    def ratio(z):
        z.writestr("ratio.gbr", b"G04 x*\n" * (400 * 1024))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        ratio(z)
    r = read_zip(buf.getvalue())
    cases.append({"case": "zip relación de compresión", "ok": any(x["code"] == "compression_ratio" for x in r.rejected),
                  "got": [x["code"] for x in r.rejected]})
    return cases


def engine_scaling(sizes: List[int], tmp: Path, cli: Optional[str]) -> Dict[str, Any]:
    if engine.find_cli(cli) is None:
        return {"result": "not_executed", "notExecutedReason": "kicad-cli no encontrado"}
    rows = []
    for n in sizes:
        p = tmp / f"eng-{n}.kicad_pcb"
        p.write_text(synthetic_board(n, n), encoding="utf-8")
        r = engine.run_drc(p, cli=cli, timeout=600)
        j = r.get("reportJson") or {}
        row = {"footprints": n, "segments": n, "result": r.get("result"), "toolError": r.get("toolError"),
               "durationMs": (r.get("engine") or {}).get("durationMs"),
               "violations": len(j.get("violations", [])), "unconnected": len(j.get("unconnected_items", [])),
               "expectedByConstruction": {"track_dangling": n, "unconnected_items": 2 * n}}
        if j:
            i = reports.interpret_drc(j, Missing(), parity_requested=False)
            row["byRuleCode"] = i["summary"]["byRuleCode"]
            row["truncationSuspected"] = i["truncation"]["suspected"]
        rows.append(row)
    return {"result": "executed", "rows": rows, "engineVersion": engine.engine_version(engine.find_cli(cli)),
            "note": ("Placas sintéticas con pistas sueltas: los hallazgos son esperados y no se interpretan como calidad. "
                     "Por construcción hay n pistas sin conectar y 2·n conexiones pendientes; si el reporte trae menos, "
                     "el motor truncó la lista.")}


def run(fixture_dir: Path, *, sizes: List[int], engine_sizes: List[int], cli: Optional[str] = None) -> Dict[str, Any]:
    tmp = Path(tempfile.mkdtemp(prefix="pcbfi-stress-"))
    try:
        t0 = time.perf_counter()
        out = {
            "schema": "pcbfi.stress.v1",
            "machine": {"python": platform.python_version(), "platform": platform.platform(),
                        "processor": platform.processor() or platform.machine()},
            "volume": volume(sizes, tmp),
            "combinations": combinations(fixture_dir, tmp),
            "hostile": hostile(tmp),
            "engineScaling": engine_scaling(engine_sizes, tmp, cli) if engine_sizes else
            {"result": "not_executed", "notExecutedReason": "no se pidieron tamaños de motor"},
            "nonDestructive": "todo en una carpeta temporal propia, borrada al terminar",
        }
        out["totalS"] = round(time.perf_counter() - t0, 3)
        out["hostileAllOk"] = all(c["ok"] for c in out["hostile"])
        return out
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
