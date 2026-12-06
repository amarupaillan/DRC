#!/usr/bin/env python3
"""Evidencia que no es DRC/ERC directo: simulación, edición aprobada y estrés.

  evidence/sim/<modelo>.result.json     resultado de cada modelo de fixtures/sim/
  evidence/edit-demo-led-A/             operaciones, plan propuesto, plan aprobado y reporte
                                        de la edición sobre una copia (con DRC y reexportación)
  evidence/stress/stress.json           volumen, tiempos, combinaciones, entradas hostiles y
                                        escalado del motor medidos en esta máquina

La aprobación del plan de evidence/edit-demo-led-A la pone esta herramienta y lo dice:
ejercita el flujo; no representa la decisión de una persona sobre un diseño real.

Uso: python3 -I -B fixtures/tools/run_extras.py [--sim] [--edit] [--stress] [--cli RUTA]
Sin opciones ejecuta las tres partes. Todo trabaja sobre copias temporales.
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
FIX = HERE.parent
SKILL = FIX.parent
EVID = SKILL / "evidence"
sys.path.insert(0, str(SKILL / "scripts"))

from pcbfi import edit, simulate, stress  # noqa: E402

LED_A_SEGMENT = "63748888-a766-50dd-a764-d8ab5eccccb2"


def dump(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def run_sim() -> dict:
    out = {}
    for p in sorted((FIX / "sim").glob("*.model.json")):
        r = simulate.run(json.loads(p.read_text(encoding="utf-8")))
        dump(EVID / "sim" / p.name.replace(".model.json", ".result.json"), r)
        out[p.name] = r["result"]
    return out


def run_edit(cli) -> dict:
    a = FIX / "kicad" / "demo-led" / "A"
    ops = [{"op": "set_track_width", "uuid": LED_A_SEGMENT, "width": 0.25}]
    cites = [{"report": "evidence/demo-led-A-drc/report.json", "pointer": "/violations/0", "ruleCode": "track_width"}]
    plan = edit.propose(a / "demo.kicad_pcb", ops, "Corregir el hallazgo track_width de /violations/0 subiendo el "
                        "ancho de la pista LED_A de 0,15 a 0,25 mm. No se toca ninguna regla.", cites)
    d = EVID / "edit-demo-led-A"
    dump(d / "ops.json", ops)
    dump(d / "plan-proposed.json", plan)
    approved = json.loads(json.dumps(plan))
    approved["approval"] = {"approvedBy": "fixtures/tools/run_extras.py (aprobación de prueba, no de una persona)",
                            "approvedAt": "2026-12-06T00:00:00-03:00", "planHash": plan["planHashToApprove"]}
    dump(d / "plan-approved.json", approved)
    with tempfile.TemporaryDirectory(prefix="pcbfi-edit-") as tmp:
        rep = edit.apply(approved, a / "demo.kicad_pcb", Path(tmp) / "copy", project=a / "demo.kicad_pro", cli=cli)
        copy = (Path(tmp) / "copy" / "demo.kicad_pcb").read_bytes()
    same_as_b = copy == (FIX / "kicad" / "demo-led" / "B" / "demo.kicad_pcb").read_bytes()
    rep["copyEqualsFixtureB"] = same_as_b
    dump(d / "edit-report.json", rep)
    return {"originalUnchanged": rep["original"]["unchanged"], "copyEqualsFixtureB": same_as_b,
            "comparison": (rep.get("comparison") or {}).get("counts"), "drcCopy": rep["drc"]["copy"].get("result")}


def run_stress(cli) -> dict:
    r = stress.run(FIX / "kicad" / "demo-led" / "A", sizes=[10, 100, 1000, 10000, 50000],
                   engine_sizes=[10, 100, 300, 1000, 3000], cli=cli)
    dump(EVID / "stress" / "stress.json", r)
    return {"totalS": r["totalS"], "hostileAllOk": r["hostileAllOk"]}


def main() -> int:
    ap = argparse.ArgumentParser()
    for name in ("sim", "edit", "stress"):
        ap.add_argument(f"--{name}", action="store_true")
    ap.add_argument("--cli")
    a = ap.parse_args()
    every = not (a.sim or a.edit or a.stress)
    out = {}
    if a.sim or every:
        out["sim"] = run_sim()
    if a.edit or every:
        out["edit"] = run_edit(a.cli)
    if a.stress or every:
        out["stress"] = run_stress(a.cli)
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    _ = shutil
    raise SystemExit(main())
