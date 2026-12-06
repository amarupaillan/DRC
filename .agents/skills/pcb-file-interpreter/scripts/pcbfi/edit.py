"""Edición aprobada de una placa KiCad, solo sobre una copia.

Flujo:
1. `propose`: arma un plan (`pcbfi.editplan.v1`) ligado al sha256 del original y a las
   operaciones exactas. `approval` queda en null.
2. Una persona revisa y completa `approval` con `approvedBy`, `approvedAt` y el
   `planHash` que imprime `propose`. Sin eso, `apply` se niega (RU-22).
3. `apply`: verifica hash del original y aprobación, aplica cambios de texto mínimos en
   memoria, escribe la copia en otra carpeta, comprueba que el original no cambió,
   calcula diff semántico y geométrico, ejecuta DRC en original y copia con las mismas
   reglas, compara A → B y reexporta fabricación desde la copia.

Operaciones permitidas: set_track_width, move_track, move_footprint, set_footprint_value.
Cualquier operación sobre reglas, severidades o exclusiones se rechaza (RU-23).
"""
from __future__ import annotations

import json
import math
import re
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from . import compare, diff, engine, kicad_pcb, kicad_rules, reports
from .common import Missing, sha256_bytes, sha256_canonical
from .sexpr import Atom, Node, fmt_num, parse

PLAN_SCHEMA = "pcbfi.editplan.v1"
ALLOWED = {"set_track_width", "move_track", "move_footprint", "set_footprint_value"}
FORBIDDEN_HINTS = ("rule", "severity", "exclu", "clearance", "netclass", "dru", "design_settings", "ignore")


class EditRefused(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def plan_hash(plan: Dict[str, Any]) -> str:
    body = {k: v for k, v in plan.items() if k != "approval"}
    return sha256_canonical(body)


def propose(board: Path, operations: List[Dict[str, Any]], reason: str, cites: List[Dict[str, Any]]) -> Dict[str, Any]:
    data = Path(board).read_bytes()
    operations = json.loads(json.dumps(operations))  # copia: el plan no comparte objetos con quien lo pide
    cites = json.loads(json.dumps(cites))
    validate_ops(operations)
    plan = {"schema": PLAN_SCHEMA, "board": {"name": Path(board).name, "sha256": sha256_bytes(data)},
            "reason": reason, "cites": cites, "operations": operations,
            "requiresHumanApproval": True, "approval": None}
    plan["planHashToApprove"] = None
    plan["planHashToApprove"] = plan_hash({k: v for k, v in plan.items() if k != "planHashToApprove"})
    return plan


def validate_ops(ops: List[Dict[str, Any]]) -> None:
    if not isinstance(ops, list) or not ops:
        raise EditRefused("empty_plan", "el plan no tiene operaciones")
    for i, op in enumerate(ops):
        if not isinstance(op, dict):
            raise EditRefused("bad_argument", "operación inválida")
        name = str(op.get("op", ""))
        if name not in ALLOWED:
            if any(h in name.lower() for h in FORBIDDEN_HINTS):
                raise EditRefused("rule_change_forbidden",
                                  f"operación {i} «{name}» toca reglas o exclusiones: prohibido (RU-23); cambia rulesHash y no cuenta como mejora")
            raise EditRefused("operation_not_allowed", f"operación {i} «{name}» no está permitida; permitidas: {sorted(ALLOWED)}")
        for k in ("width", "dx", "dy"):
            if k in op and (type(op[k]) not in (int, float) or not math.isfinite(op[k])):
                raise EditRefused("bad_argument", f"operación {i}: {k} debe ser numérico")
        if name == "set_footprint_value" and not isinstance(op.get("value"), str):
            raise EditRefused("bad_argument", "Value debe ser texto")
        if name == "set_track_width" and not (0 < float(op.get("width", 0)) <= 50):
            raise EditRefused("bad_argument", f"operación {i}: ancho fuera de (0, 50] mm")
        if name in ("move_track", "move_footprint") and max(abs(float(op.get("dx", 0))), abs(float(op.get("dy", 0)))) > 1000:
            raise EditRefused("bad_argument", f"operación {i}: desplazamiento mayor que 1000 mm")


def check_approval(plan: Dict[str, Any]) -> None:
    ap = plan.get("approval")
    if not isinstance(ap, dict) or not all(isinstance(ap.get(k), str) and ap[k].strip() for k in ("approvedBy", "approvedAt")):
        raise EditRefused("not_approved", "el plan no tiene aprobación humana (approval.approvedBy y approvedAt)")
    expected = plan_hash({k: v for k, v in plan.items() if k not in ("approval", "planHashToApprove")})
    if ap.get("planHash") != expected:
        raise EditRefused("approval_mismatch", "approval.planHash no coincide con el plan: se aprobó otra versión")


def _find_by_uuid(root: Node, uid: str, tags: Tuple[str, ...]) -> Optional[Node]:
    for n in root.walk():
        if n.tag in tags:
            u = n.find("uuid") or n.find("tstamp")
            if u is not None and u.atom() == uid:
                return n
    return None


def _find_fp(root: Node, op: Dict[str, Any]) -> Node:
    if op.get("uuid"):
        n = _find_by_uuid(root, op["uuid"], ("footprint", "module"))
        if n is not None:
            return n
    ref = op.get("reference")
    hits = []
    for fp in root.find_all("footprint") + root.find_all("module"):
        for p in fp.find_all("property") + fp.find_all("fp_text"):
            a = p.atoms()
            if len(a) >= 2 and a[0] in ("Reference", "reference") and a[1] == ref:
                hits.append(fp)
    if len(hits) != 1:
        raise EditRefused("target_not_found", f"huella {op.get('uuid') or ref!r}: {len(hits)} coincidencias")
    return hits[0]


def _num_atoms(n: Optional[Node], count: int) -> List[Atom]:
    if n is None:
        raise EditRefused("target_malformed", "falta el nodo de coordenadas")
    atoms = [c for c in n.children[1:] if isinstance(c, Atom)]
    if len(atoms) < count:
        raise EditRefused("target_malformed", f"({n.tag} …) con menos de {count} valores")
    return atoms[:count]


def _quote(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def plan_edits(text: str, ops: List[Dict[str, Any]]) -> List[Tuple[int, int, str, str]]:
    root = parse(text)
    edits: List[Tuple[int, int, str, str]] = []
    for i, op in enumerate(ops):
        name = op["op"]
        if name in ("set_track_width", "move_track"):
            t = _find_by_uuid(root, op.get("uuid", ""), ("segment", "arc"))
            if t is None:
                raise EditRefused("target_not_found", f"operación {i}: pista {op.get('uuid')!r} no existe")
            if name == "set_track_width":
                (w,) = _num_atoms(t.find("width"), 1)
                edits.append((w.start, w.end, fmt_num(float(op["width"])), f"op{i}"))
            else:
                for tag in ("start", "mid", "end"):
                    nd = t.find(tag)
                    if nd is None:
                        continue
                    x, y = _num_atoms(nd, 2)
                    edits.append((x.start, x.end, fmt_num(float(x.value) + float(op.get("dx", 0))), f"op{i}"))
                    edits.append((y.start, y.end, fmt_num(float(y.value) + float(op.get("dy", 0))), f"op{i}"))
        elif name == "move_footprint":
            fp = _find_fp(root, op)
            x, y = _num_atoms(fp.find("at"), 2)
            edits.append((x.start, x.end, fmt_num(float(x.value) + float(op.get("dx", 0))), f"op{i}"))
            edits.append((y.start, y.end, fmt_num(float(y.value) + float(op.get("dy", 0))), f"op{i}"))
        elif name == "set_footprint_value":
            fp = _find_fp(root, op)
            tgt = None
            for p in fp.find_all("property") + fp.find_all("fp_text"):
                a = [c for c in p.children[1:] if isinstance(c, Atom)]
                if len(a) >= 2 and a[0].value in ("Value", "value"):
                    tgt = a[1]
            if tgt is None:
                raise EditRefused("target_malformed", f"operación {i}: la huella no tiene campo Value")
            edits.append((tgt.start, tgt.end, _quote(str(op["value"])), f"op{i}"))
    edits.sort(key=lambda e: e[0])
    for a, b in zip(edits, edits[1:]):
        if a[1] > b[0]:
            raise EditRefused("overlapping_edits", f"{a[3]} y {b[3]} modifican el mismo texto")
    return edits


def apply_text(text: str, edits: List[Tuple[int, int, str, str]]) -> str:
    out = text
    for s, e, new, _ in sorted(edits, key=lambda x: x[0], reverse=True):
        out = out[:s] + new + out[e:]
    return out


def _interp_full(text: str) -> Dict[str, Any]:
    return kicad_pcb.interpret(text, Missing())


def apply(plan: Dict[str, Any], board: Path, out_dir: Path, *, project: Optional[Path] = None,
          rules: Optional[Path] = None, run_engine: bool = True, reexport: bool = True,
          cli: Optional[str] = None) -> Dict[str, Any]:
    board = Path(board)
    out_dir = Path(out_dir)
    if project is None and board.with_suffix(".kicad_pro").is_file():
        project = board.with_suffix(".kicad_pro")
    if rules is None and board.with_suffix(".kicad_dru").is_file():
        rules = board.with_suffix(".kicad_dru")
    if plan.get("schema") != PLAN_SCHEMA:
        raise EditRefused("bad_plan", "schema del plan desconocido")
    validate_ops(plan.get("operations") or [])
    check_approval(plan)
    original = board.read_bytes()
    h0 = sha256_bytes(original)
    if h0 != (plan.get("board") or {}).get("sha256"):
        raise EditRefused("original_changed", "el sha256 de la placa no coincide con el plan aprobado")
    target = out_dir / board.name
    if target.resolve() == board.resolve() or out_dir.resolve() == board.parent.resolve():
        raise EditRefused("would_overwrite_original", "la carpeta de salida no puede ser la del original")
    if out_dir.exists() or out_dir.is_symlink():
        raise EditRefused("output_exists", "la revisión requiere una carpeta nueva")
    if (project and project.suffix != ".kicad_pro") or (rules and rules.suffix != ".kicad_dru"):
        raise EditRefused("bad_argument", "se requieren las fuentes KiCad del proyecto y las reglas")
    if board.suffix != ".kicad_pcb":
        raise EditRefused("bad_argument", "la edición requiere un archivo .kicad_pcb")
    text = original.decode("utf-8")
    edits = plan_edits(text, plan["operations"])
    new_text = apply_text(text, edits)
    try:
        new_full = _interp_full(new_text)
    except Exception as e:  # noqa: BLE001
        raise EditRefused("edited_copy_unparseable", f"la copia editada no se puede leer: {e}") from None
    # Hasta aquí no se escribió nada: todo rechazo ocurre antes de crear la carpeta de salida.
    try:
        out_dir.mkdir(parents=True, exist_ok=False)
    except FileExistsError:
        raise EditRefused("output_exists", "la carpeta de la revisión ya existe") from None
    target.write_text(new_text, encoding="utf-8")
    copied = {}
    for extra in (project, rules):
        if extra:
            dst = target.with_suffix(extra.suffix)
            dst.write_bytes(Path(extra).read_bytes())
            copied[extra.suffix] = dst
    report: Dict[str, Any] = {
        "schema": "pcbfi.editreport.v1",
        "plan": {"planHash": plan["approval"]["planHash"], "approvedBy": plan["approval"]["approvedBy"],
                 "approvedAt": plan["approval"]["approvedAt"], "operations": plan["operations"]},
        "original": {"name": board.name, "sha256Before": h0},
        "copy": {"name": target.name, "sha256": sha256_bytes(new_text.encode("utf-8")), "dir": out_dir.name},
        "textEdits": [{"start": s, "end": e, "before": text[s:e], "after": n, "op": tag} for s, e, n, tag in edits],
        "charsReplaced": sum(e - s for s, e, _, _ in edits),
        "charsWritten": sum(len(n) for _, _, n, _ in edits),
    }
    report["diff"] = diff.board_diff(_interp_full(text), new_full)
    pro_text = Path(project).read_text(encoding="utf-8") if project else None
    dru_b = Path(rules).read_bytes() if rules else None
    ha, _ = kicad_rules.rules_hash(pro_text, dru_b, text)
    hb, _ = kicad_rules.rules_hash(pro_text, dru_b, new_text)
    report["rulesHash"] = {"original": ha, "copy": hb, "unchanged": ha == hb}
    if run_engine:
        ra = engine.run_drc(board, project, rules, cli=cli)
        rb = engine.run_drc(target, copied.get(".kicad_pro"), copied.get(".kicad_dru"), cli=cli)
        report["drc"] = {"original": _drc_summary(ra, ha), "copy": _drc_summary(rb, hb)}
        for side, run in (("original", ra), ("copy", rb)):
            if run.get("reportBytes") is not None:
                raw_name = f"drc-{side}.json"
                (out_dir / raw_name).write_bytes(run["reportBytes"])
                report["drc"][side]["report"]["name"] = raw_name
        if ra.get("reportJson") is not None and rb.get("reportJson") is not None:
            ia = reports.interpret_drc(ra["reportJson"], Missing(), parity_requested=False)
            ib = reports.interpret_drc(rb["reportJson"], Missing(), parity_requested=False)
            ia.update(rulesHash=ha, result=ra["result"])
            ib.update(rulesHash=hb, result=rb["result"])
            report["comparison"] = compare.compare(ia, ib)
        else:
            report["comparison"] = {"comparable": False, "reason": "run_not_completed"}
        if reexport and rb.get("result") in ("findings", "no_findings"):
            from .interpret import interpret_paths
            fab_dir = out_dir / "fab"
            kinds = ["gerbers", "drill", "pos"]
            ex = engine.export_board(target, kinds, fab_dir, copied.get(".kicad_pro"), cli=cli)
            report["reexport"] = {"result": ex.get("result"), "files": ex.get("files"),
                                  "engine": ex.get("engine")}
            if ex.get("result") == "exported":
                interp = interpret_paths([str(fab_dir)])
                report["reexport"]["revalidation"] = {
                    "byStatus": interp["summary"]["byStatus"],
                    "invalid": [f["name"] for f in interp["files"] if f["status"] != "parsed"],
                    "gerberLayers": sum(len(s["gerberLayers"]) for s in interp.get("fabrication") or []),
                    "missing": [m for s in interp.get("fabrication") or [] for m in s["missing"]],
                }
                # Diff a nivel de fabricación: se exporta también el original a una carpeta temporal.
                with tempfile.TemporaryDirectory(prefix="pcbfi-fabdiff-") as td:
                    eo = engine.export_board(board, kinds, Path(td), project, cli=cli)
                    if eo.get("result") == "exported":
                        report["reexport"]["fabricationDiff"] = fab_diff(Path(td), fab_dir)
                    else:
                        report["reexport"]["fabricationDiff"] = {"result": "not_executed",
                                                                 "notExecutedReason": "no se pudo exportar el original"}
    else:
        report["drc"] = {"original": {"result": "not_executed", "notExecutedReason": "--no-engine"},
                         "copy": {"result": "not_executed", "notExecutedReason": "--no-engine"}}
    h1 = sha256_bytes(board.read_bytes())
    report["original"]["sha256After"] = h1
    report["original"]["unchanged"] = h0 == h1
    if h0 != h1:
        report["original"]["ALERT"] = "el original cambió durante la operación"
    reexport_record = report.get("reexport", {})
    checked = reexport_record.get("revalidation", {})
    report["validationComplete"] = bool(
        report["original"]["unchanged"] and report["rulesHash"]["unchanged"]
        and report.get("comparison", {}).get("comparable")
        and reexport_record.get("fabricationDiff", {}).get("result") == "executed"
        and checked.get("gerberLayers") and not checked.get("invalid")
        and not checked.get("missing"))
    report["requiresHumanDecision"] = ("La copia es una revisión nueva. Aplicarla al diseño original requiere otra "
                                       "aprobación humana; este comando nunca lo hace.")
    (out_dir / "edit-report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return report


_VOLATILE = re.compile(r"CreationDate|Created by KiCad|DRILL file|created on|Printed by KiCad")


def normalized_sha(data: bytes) -> str:
    """sha256 sin las líneas que cambian en cada exportación (fechas y sello del generador)."""
    lines = [l for l in data.decode("utf-8", "replace").splitlines() if not _VOLATILE.search(l)]
    return sha256_bytes("\n".join(lines).encode("utf-8"))


def fab_diff(dir_a: Path, dir_b: Path) -> Dict[str, Any]:
    """Compara dos exportaciones de fabricación archivo por archivo, ignorando fechas."""
    from . import fab
    names = sorted({p.name for p in dir_a.iterdir()} | {p.name for p in dir_b.iterdir()})
    changed, unchanged, only_a, only_b = [], [], [], []
    for n in names:
        pa, pb = dir_a / n, dir_b / n
        if not pa.exists():
            only_b.append(n)
        elif not pb.exists():
            only_a.append(n)
        elif normalized_sha(pa.read_bytes()) == normalized_sha(pb.read_bytes()):
            unchanged.append(n)
        else:
            entry: Dict[str, Any] = {"file": n}
            ta, tb = pa.read_text(encoding="utf-8", errors="replace"), pb.read_text(encoding="utf-8", errors="replace")
            if "%FS" in ta and "%FS" in tb:
                ga, gb = fab.interpret_gerber(ta, Missing()), fab.interpret_gerber(tb, Missing())
                ap = lambda g: sorted({f"{a['template']},{a['params']}" for a in g["apertures"]})  # noqa: E731
                entry["fileFunction"] = gb["fileFunction"]
                entry["aperturesRemoved"] = sorted(set(ap(ga)) - set(ap(gb)))
                entry["aperturesAdded"] = sorted(set(ap(gb)) - set(ap(ga)))
                entry["operationsBefore"], entry["operationsAfter"] = ga["operations"], gb["operations"]
            elif n.endswith(".gbrjob"):
                try:
                    ja, jb = json.loads(ta), json.loads(tb)
                    entry["designRulesBefore"], entry["designRulesAfter"] = ja.get("DesignRules"), jb.get("DesignRules")
                except json.JSONDecodeError:
                    entry["note"] = "job file ilegible"
            changed.append(entry)
    return {"result": "executed", "changed": changed, "unchanged": unchanged, "onlyInOriginal": only_a,
            "onlyInCopy": only_b, "note": "Comparación de texto sin fechas; no reconstruye la geometría de cobre."}


def _drc_summary(r: Dict[str, Any], rules_h: Optional[str]) -> Dict[str, Any]:
    out = {k: r.get(k) for k in ("result", "toolError", "notExecutedReason")}
    out["rulesHash"] = rules_h
    out["engine"] = r.get("engine")
    out["report"] = r.get("report")
    if r.get("reportJson"):
        i = reports.interpret_drc(r["reportJson"], Missing(), parity_requested=False)
        out["summary"] = i["summary"]
    return out


def load_plan(path: Path) -> Dict[str, Any]:
    raw = Path(path).read_text(encoding="utf-8")
    if len(raw) > 1024 * 1024:
        raise EditRefused("bad_plan", "plan demasiado grande")
    return json.loads(raw)
