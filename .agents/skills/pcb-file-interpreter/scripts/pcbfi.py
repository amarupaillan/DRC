#!/usr/bin/env python3
"""PCB File Interpreter: CLI única del skillset.

Ejecutar siempre con `python3 -I -B` (modo aislado: no carga módulos de la carpeta actual
ni de las entradas). Solo usa la biblioteca estándar (Python 3.9+).

  interpret PATH...                interpreta archivos, carpetas o ZIP (sin motor)
  engine drc|erc|export|netlist    ejecuta kicad-cli sobre copias y registra la corrida
  compare A B                      compara dos registros/reportes DRC o ERC (A → B)
  edit propose|apply               edición aprobada sobre una copia
  simulate MODEL.json              tolerancias, esquinas, carga, Monte Carlo y térmica
  stress                           volumen, tiempos, combinaciones y entradas hostiles
  matrix [--markdown]              matriz soportado / pendiente
  validate FILE                    valida una salida contra su esquema JSON
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent
sys.path.insert(0, str(HERE))

from pcbfi import capabilities, compare, edit, engine, interpret, kicad_rules, reports, sexpr, simulate, stress  # noqa: E402
from pcbfi.common import Missing, sha256_bytes  # noqa: E402
from pcbfi.jsonschema_lite import validate_file  # noqa: E402


def _emit(obj, out: str = None) -> None:
    txt = json.dumps(obj, indent=2, ensure_ascii=False, sort_keys=False) + "\n"
    if out:
        with Path(out).open("x", encoding="utf-8") as dest:
            dest.write(txt)
        print(json.dumps({"written": out}, ensure_ascii=False))
    else:
        sys.stdout.write(txt)


def _rules_hash(board, project, rules):
    try:
        h, _ = kicad_rules.rules_hash(Path(project).read_text(encoding="utf-8") if project else None,
                                      Path(rules).read_bytes() if rules else None,
                                      Path(board).read_text(encoding="utf-8") if board else None)
        return h
    except Exception as e:  # noqa: BLE001
        return None


def cmd_interpret(a):
    if a.max_nodes:
        sexpr.LIMITS["max_nodes"] = max(1000, min(int(a.max_nodes), 50_000_000))
    _emit(interpret.interpret_paths(a.paths, detail=a.detail, timestamp=a.timestamp), a.out)
    return 0


def cmd_engine(a):
    out_dir = Path(a.out) if a.out else None
    missing = Missing()
    source = a.board if a.action in ("drc", "export") else (a.sch or [None])[0]
    if not source:
        raise ValueError("indica --board para PCB o --sch para esquemáticos")
    companion = Path(source).with_suffix(".kicad_pro")
    if a.project is None and companion.is_file():
        a.project = str(companion)
    companion = Path(source).with_suffix(".kicad_dru")
    if a.action == "drc" and a.rules is None and companion.is_file():
        a.rules = str(companion)
    if out_dir:
        out_dir.mkdir(parents=True, exist_ok=False)
    if a.action == "drc":
        r = engine.run_drc(Path(a.board), Path(a.project) if a.project else None, Path(a.rules) if a.rules else None,
                           schematics=[Path(s) for s in a.sch or []], parity=a.parity, cli=a.cli, timeout=a.timeout)
        r["rulesHash"] = _rules_hash(a.board, a.project, a.rules)
        if r.get("reportJson") is not None:
            r["interpretation"] = reports.interpret_drc(r["reportJson"], missing, parity_requested=a.parity)
    elif a.action == "erc":
        r = engine.run_erc(Path(a.sch[0]), [Path(s) for s in a.sch[1:]], Path(a.project) if a.project else None,
                           cli=a.cli, timeout=a.timeout)
        r["rulesHash"] = sha256_bytes(Path(a.project).read_bytes()) if a.project else None
        if r.get("reportJson") is not None:
            r["interpretation"] = reports.interpret_erc(r["reportJson"], missing)
    elif a.action == "export":
        if not out_dir:
            raise SystemExit("--out es obligatorio para export")
        r = engine.export_board(Path(a.board), a.kinds.split(","), out_dir, Path(a.project) if a.project else None,
                                cli=a.cli, timeout=a.timeout)
    elif a.action == "netlist":
        if not out_dir:
            raise SystemExit("--out es obligatorio para netlist")
        r = engine.export_sch(Path(a.sch[0]), [Path(s) for s in a.sch[1:]], out_dir,
                              Path(a.project) if a.project else None, cli=a.cli, timeout=a.timeout)
    else:
        raise SystemExit("acción desconocida")
    if a.action in ("drc", "erc"):
        r.setdefault("checkType", "pcb_drc" if a.action == "drc" else "sch_erc")
        r["interpretationMissing"] = missing.to_list()
    raw = r.pop("reportBytes", None)
    if out_dir and raw is not None:
        out_dir.mkdir(parents=True, exist_ok=True)
        name = "drc.json" if a.action == "drc" else "erc.json"
        (out_dir / name).write_bytes(raw)  # reporte original del motor, byte a byte
        r["savedReport"] = {"name": name, "sha256": r["report"]["sha256"]}
    rec = {k: v for k, v in r.items() if k != "reportJson"} if not a.keep_report else r
    _emit(rec, str(out_dir / f"{a.action}-record.json") if out_dir else None)
    return 0 if r.get("result") in ("findings", "no_findings", "exported") else 2


def _load_side(path: str, rules_hash: str = None):
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    if "interpretation" in doc and isinstance(doc["interpretation"], dict):  # registro de `engine`
        i = doc["interpretation"]
        i["rulesHash"] = doc.get("rulesHash")
        i["result"] = doc.get("result")
        return i
    if doc.get("result") in ("tool_error", "not_executed") and doc.get("checkType") in ("pcb_drc", "sch_erc"):
        return {"kind": "drc" if doc["checkType"] == "pcb_drc" else "erc", "result": doc["result"], "findings": []}
    if reports.is_drc(doc):
        i = reports.interpret_drc(doc, Missing())
    elif reports.is_erc(doc):
        i = reports.interpret_erc(doc, Missing())
    else:
        raise SystemExit(f"{path}: no es un reporte DRC/ERC ni un registro de `engine`")
    i["rulesHash"] = rules_hash
    i["result"] = "findings" if i["findings"] else "no_findings"
    return i


def cmd_compare(a):
    _emit(compare.compare(_load_side(a.a, a.rules_hash_a), _load_side(a.b, a.rules_hash_b)), a.out)
    return 0


def cmd_edit(a):
    try:
        if a.action == "propose":
            ops = json.loads(Path(a.ops).read_text(encoding="utf-8"))
            cites = json.loads(Path(a.cites).read_text(encoding="utf-8")) if a.cites else []
            _emit(edit.propose(Path(a.board), ops, a.reason or "", cites), a.out)
            return 0
        plan = edit.load_plan(Path(a.plan))
        rep = edit.apply(plan, Path(a.board), Path(a.out_dir), project=Path(a.project) if a.project else None,
                         rules=Path(a.rules) if a.rules else None, run_engine=not a.no_engine, cli=a.cli)
        _emit({"written": str(Path(a.out_dir) / "edit-report.json"), "originalUnchanged": rep["original"]["unchanged"],
               "rulesHashUnchanged": rep["rulesHash"]["unchanged"], "comparison": rep.get("comparison", {}).get("counts"),
               "drcCopy": rep["drc"]["copy"].get("result"), "validationComplete": rep["validationComplete"]})
        return 0 if rep["validationComplete"] else 2
    except edit.EditRefused as e:
        _emit({"refused": True, "code": e.code, "message": str(e)})
        return 3


def cmd_simulate(a):
    model = json.loads(Path(a.model).read_text(encoding="utf-8"))
    r = simulate.run(model)
    _emit(r, a.out)
    return 0 if r.get("result") == "executed" else 2


def cmd_stress(a):
    sizes = [int(x) for x in a.sizes.split(",") if x]
    esz = [int(x) for x in a.engine_sizes.split(",") if x] if a.engine_sizes else []
    r = stress.run(SKILL / "fixtures" / "kicad" / "demo-led" / "A", sizes=sizes, engine_sizes=esz, cli=a.cli)
    _emit(r, a.out)
    return 0 if r["hostileAllOk"] else 1


MATRIX_DOC = SKILL / "references" / "SUPPORT-MATRIX.md"
BEGIN, END = "<!-- BEGIN GENERATED: pcbfi.py matrix --write-doc -->", "<!-- END GENERATED -->"


def cmd_matrix(a):
    if a.write_doc:
        text = MATRIX_DOC.read_text(encoding="utf-8")
        head, rest = text.split(BEGIN, 1)
        _, tail = rest.split(END, 1)
        MATRIX_DOC.write_text(head + BEGIN + "\n\n" + capabilities.matrix_markdown() + "\n" + END + tail, encoding="utf-8")
        print(json.dumps({"written": str(MATRIX_DOC.relative_to(SKILL))}))
    elif a.markdown:
        sys.stdout.write(capabilities.matrix_markdown())
    else:
        _emit({"formats": capabilities.FORMATS, "pending": capabilities.PENDING})
    return 0


def cmd_validate(a):
    errs = validate_file(Path(a.file), Path(a.schema) if a.schema else None, SKILL / "schema")
    _emit({"file": a.file, "valid": not errs, "errors": errs[:50]})
    return 0 if not errs else 1


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="pcbfi", description="PCB File Interpreter")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("interpret")
    p.add_argument("paths", nargs="+")
    p.add_argument("--detail", choices=("summary", "full"), default="summary")
    p.add_argument("--timestamp", action="store_true")
    p.add_argument("--max-nodes", type=int, help="límite de nodos S-expression (por defecto 5 000 000; máximo 50 000 000)")
    p.add_argument("--out")
    p.set_defaults(fn=cmd_interpret)

    p = sub.add_parser("engine")
    p.add_argument("action", choices=("drc", "erc", "export", "netlist"))
    p.add_argument("--board")
    p.add_argument("--project")
    p.add_argument("--rules")
    p.add_argument("--sch", nargs="*", help="esquema raíz primero, luego hojas")
    p.add_argument("--parity", action="store_true")
    p.add_argument("--kinds", default="gerbers,drill,pos,pos_csv,ipcd356")
    p.add_argument("--cli")
    p.add_argument("--timeout", type=float, default=engine.DEFAULT_TIMEOUT)
    p.add_argument("--keep-report", action="store_true")
    p.add_argument("--out")
    p.set_defaults(fn=cmd_engine)

    p = sub.add_parser("compare")
    p.add_argument("a")
    p.add_argument("b")
    p.add_argument("--rules-hash-a")
    p.add_argument("--rules-hash-b")
    p.add_argument("--out")
    p.set_defaults(fn=cmd_compare)

    p = sub.add_parser("edit")
    p.add_argument("action", choices=("propose", "apply"))
    p.add_argument("--board", required=True)
    p.add_argument("--ops")
    p.add_argument("--cites")
    p.add_argument("--reason")
    p.add_argument("--plan")
    p.add_argument("--project")
    p.add_argument("--rules")
    p.add_argument("--out-dir")
    p.add_argument("--no-engine", action="store_true")
    p.add_argument("--cli")
    p.add_argument("--out")
    p.set_defaults(fn=cmd_edit)

    p = sub.add_parser("simulate")
    p.add_argument("model")
    p.add_argument("--out")
    p.set_defaults(fn=cmd_simulate)

    p = sub.add_parser("stress")
    p.add_argument("--sizes", default="10,100,1000,10000")
    p.add_argument("--engine-sizes", default="")
    p.add_argument("--cli")
    p.add_argument("--out")
    p.set_defaults(fn=cmd_stress)

    p = sub.add_parser("matrix")
    p.add_argument("--markdown", action="store_true")
    p.add_argument("--write-doc", action="store_true", help="reescribe el bloque generado de references/SUPPORT-MATRIX.md")
    p.set_defaults(fn=cmd_matrix)

    p = sub.add_parser("validate")
    p.add_argument("file")
    p.add_argument("--schema")
    p.set_defaults(fn=cmd_validate)

    a = ap.parse_args(argv)
    try:
        return a.fn(a)
    except (OSError, ValueError, TypeError, KeyError, IndexError) as exc:
        ap.exit(2, f"pcbfi: {exc}\n")


if __name__ == "__main__":
    raise SystemExit(main())
