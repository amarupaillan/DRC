#!/usr/bin/env python3
"""Ejecuta con kicad-cli todos los casos DRC/ERC del skillset y guarda la evidencia.

Por cada caso escribe en ../../evidence/<caso>/:
  report.json   reporte original del motor, byte a byte
  record.json   motor y versión, argv, código de salida, duración, entradas con sha256,
                hash del reporte, resultado según el contrato, rulesHash e interpretación
Y en ../../evidence/:
  INDEX.json        resumen de todos los casos y de las comparaciones A → B
  comparisons/*.json

Trabaja sobre copias temporales; no modifica las fixtures. La fecha del reporte y las
duraciones cambian en cada corrida; el resto debe repetirse igual con el mismo motor.

Uso: python3 -I -B fixtures/tools/run_evidence.py [--cli RUTA] [--check]
  --check  no escribe: ejecuta y compara con INDEX.json (código 1 si algo difiere)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
FIX = HERE.parent
SKILL = FIX.parent
EVID = SKILL / "evidence"
sys.path.insert(0, str(SKILL / "scripts"))

from pcbfi import compare, engine, kicad_rules, reports  # noqa: E402
from pcbfi.common import Missing, sha256_bytes  # noqa: E402

K = FIX / "kicad"
DEMO = K / "demo-led"
CASES = K / "demo-led-cases"
KC = K / "knowledge-copy"
SN = FIX / "rules" / "same-name"


def demo(d: Path, parity: bool = True):
    return dict(kind="drc", board=d / "demo.kicad_pcb", project=d / "demo.kicad_pro",
                sch=[d / "demo.kicad_sch", d / "led.kicad_sch"], parity=parity)


def demo_erc(d: Path):
    return dict(kind="erc", sch=[d / "demo.kicad_sch", d / "led.kicad_sch"], project=d / "demo.kicad_pro")


def kc_erc(variant: str):
    c = KC / "erc" / "comun"
    return dict(kind="erc", sch=[KC / "erc" / variant / "circuito.kicad_sch", c / "Sonda.kicad_sym", c / "sym-lib-table"],
                project=c / "circuito.kicad_pro")


RUNS = {
    # fixture propia, con proyecto, esquema jerárquico y paridad pedida
    "demo-led-A-drc": demo(DEMO / "A"),
    "demo-led-B-drc": demo(DEMO / "B"),
    "demo-led-A-erc": demo_erc(DEMO / "A"),
    "demo-led-B-erc": demo_erc(DEMO / "B"),
    "demo-led-unconnected-drc": demo(CASES / "unconnected"),
    "demo-led-parity-value-drc": demo(CASES / "parity-value"),
    "demo-led-marker-exclusion-drc": demo(CASES / "marker-exclusion"),
    "demo-led-B-drc-no-parity": demo(DEMO / "B", parity=False),
    "demo-led-v10-A-drc": dict(kind="drc", board=K / "demo-led-v10" / "A" / "demo.kicad_pcb",
                               project=K / "demo-led-v10" / "A" / "demo.kicad_pro"),
    "legacy-v5-drc": dict(kind="drc", board=K / "legacy-v5" / "legacy.kicad_pcb"),
    # copia del knowledge local (regla personalizada, clase de red y exclusión)
    "knowledge-rule-A-drc": dict(kind="drc", board=KC / "pcb" / "A" / "placa.kicad_pcb", rules=KC / "pcb" / "regla" / "placa.kicad_dru"),
    "knowledge-rule-B-drc": dict(kind="drc", board=KC / "pcb" / "B" / "placa.kicad_pcb", rules=KC / "pcb" / "regla" / "placa.kicad_dru"),
    "knowledge-class-A-drc": dict(kind="drc", board=KC / "pcb" / "A" / "placa.kicad_pcb", project=KC / "pcb" / "clase" / "placa.kicad_pro"),
    "knowledge-exclusion-A-drc": dict(kind="drc", board=KC / "pcb" / "A" / "placa.kicad_pcb", rules=KC / "pcb" / "exclusion" / "placa.kicad_dru"),
    "knowledge-norules-A-drc": dict(kind="drc", board=KC / "pcb" / "A" / "placa.kicad_pcb"),
    "knowledge-erc-A": kc_erc("A"),
    "knowledge-erc-B": kc_erc("B"),
    "knowledge-erc-sin-cable": kc_erc("sin-cable"),
    # reglas con el mismo nombre o nombre base
    "same-name-last-0.3-drc": dict(kind="drc", board=SN / "last-0.3" / "placa.kicad_pcb", rules=SN / "last-0.3" / "placa.kicad_dru"),
    "same-name-last-0.8-drc": dict(kind="drc", board=SN / "last-0.8" / "placa.kicad_pcb", rules=SN / "last-0.8" / "placa.kicad_dru"),
    "same-name-base-overlap-drc": dict(kind="drc", board=SN / "base-name-overlap" / "placa.kicad_pcb", rules=SN / "base-name-overlap" / "placa.kicad_dru"),
    "same-name-no-unit-drc": dict(kind="drc", board=SN / "no-unit" / "placa.kicad_pcb", rules=SN / "no-unit" / "placa.kicad_dru"),
    # entrada inválida: el motor debe dar tool_error, nunca aprobado
    "invalid-truncated-drc": dict(kind="drc", board=FIX / "invalid" / "truncated.kicad_pcb"),
}

COMPARISONS = [
    ("demo-led-A-drc", "demo-led-B-drc"),                    # corrección geométrica: resolved
    ("demo-led-B-drc", "demo-led-unconnected-drc"),          # regresión: new en unconnected_items
    ("demo-led-B-drc", "demo-led-parity-value-drc"),         # regresión: new en schematic_parity
    ("demo-led-A-drc", "demo-led-marker-exclusion-drc"),     # exclusión por marcador: excluded, nunca resolved
    ("knowledge-rule-A-drc", "knowledge-rule-B-drc"),        # resolved con regla personalizada
    ("knowledge-rule-A-drc", "knowledge-exclusion-A-drc"),   # exclusión por regla: rules_changed
    ("same-name-last-0.8-drc", "same-name-last-0.3-drc"),    # reordenar reglas: rules_changed
    ("knowledge-erc-A", "knowledge-erc-B"),                  # ERC: resolved
    ("knowledge-erc-sin-cable", "knowledge-erc-B"),          # ERC: resolved ×3
    ("demo-led-A-drc", "invalid-truncated-drc"),             # corrida incompleta: not comparable
]


def run_case(name: str, spec: dict, cli) -> dict:
    if spec["kind"] == "drc":
        r = engine.run_drc(spec["board"], spec.get("project"), spec.get("rules"), schematics=spec.get("sch", ()),
                           parity=spec.get("parity", False), cli=cli)
        try:
            rh, _ = kicad_rules.rules_hash(
                spec["project"].read_text(encoding="utf-8") if spec.get("project") else None,
                spec["rules"].read_bytes() if spec.get("rules") else None,
                spec["board"].read_text(encoding="utf-8"))
        except Exception as e:  # noqa: BLE001
            rh = None
            r["rulesHashError"] = f"{type(e).__name__}: {e}"
        r["rulesHash"] = rh
    else:
        r = engine.run_erc(spec["sch"][0], spec["sch"][1:], spec.get("project"), cli=cli)
        # En ERC las reglas son las severidades del proyecto: se usa el hash del .kicad_pro.
        r["rulesHash"] = sha256_bytes(spec["project"].read_bytes()) if spec.get("project") else None
        r["rulesHashNote"] = "ERC: sha256 del .kicad_pro (el contrato pcbqa.v1 aún no define rulesHash para sch_erc)"
    doc = r.pop("reportJson", None)
    if doc is not None:
        m = Missing()
        r["interpretation"] = (reports.interpret_drc(doc, m, parity_requested=spec.get("parity", False))
                               if spec["kind"] == "drc" else reports.interpret_erc(doc, m))
        r["interpretationMissing"] = m.to_list()
    r["case"] = name
    return r


def summarize(r: dict) -> dict:
    i = r.get("interpretation") or {}
    s = i.get("summary") or {}
    return {
        "result": r.get("result"), "toolError": r.get("toolError"), "exitCode": (r.get("engine") or {}).get("exitCode"),
        "engineVersion": (r.get("engine") or {}).get("version"), "checkType": r.get("checkType"),
        "rulesHash": r.get("rulesHash"), "inputs": r.get("inputs"),
        "total": s.get("total"), "excluded": s.get("excluded"), "bySection": s.get("bySection"),
        "bySeverity": s.get("bySeverity"), "byRuleCode": s.get("byRuleCode"),
        "parity": (i.get("parity") or {}).get("status"),
        "ignoredChecks": (i.get("coverage") or {}).get("ignoredChecks"),
        "includedSeverities": (i.get("coverage") or {}).get("includedSeverities"),
        "fingerprints": sorted(f["fingerprint"] for f in i.get("findings", [])),
    }


def as_side(r: dict) -> dict:
    i = dict(r.get("interpretation") or {"findings": [], "kind": "drc" if r.get("checkType") == "pcb_drc" else "erc"})
    i["rulesHash"] = r.get("rulesHash")
    i["result"] = r.get("result")
    return i


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cli")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    cli = engine.find_cli(a.cli)
    if cli is None:
        print(json.dumps({"result": "not_executed", "notExecutedReason": "kicad-cli no encontrado"}))
        return 2
    records = {}
    index = {"schema": "pcbfi.evidence.v1", "engine": {"name": "kicad-cli", "version": engine.engine_version(cli)},
             "cases": {}, "comparisons": {}}
    for name, spec in RUNS.items():
        # El reporte original se lee de una corrida que conserva la carpeta.
        r = run_case(name, spec, cli)
        records[name] = r
        index["cases"][name] = summarize(r)
    for a_name, b_name in COMPARISONS:
        c = compare.compare(as_side(records[a_name]), as_side(records[b_name]))
        index["comparisons"][f"{a_name}__{b_name}"] = {"comparable": c["comparable"], "reason": c["reason"],
                                                       "counts": c["counts"]}
        records[f"cmp:{a_name}__{b_name}"] = c
    if a.check:
        old = json.loads((EVID / "INDEX.json").read_text(encoding="utf-8"))
        diffs = []
        for name, cur in index["cases"].items():
            prev = old["cases"].get(name)
            if prev != cur:
                keys = sorted(k for k in set(cur) | set(prev or {}) if (prev or {}).get(k) != cur.get(k))
                diffs.append({"case": name, "fields": keys})
        for name, cur in index["comparisons"].items():
            if old["comparisons"].get(name) != cur:
                diffs.append({"comparison": name})
        if old.get("engine") != index["engine"]:
            diffs.append({"engine": {"stored": old.get("engine"), "current": index["engine"]}})
        print(json.dumps({"checked": len(index["cases"]), "comparisons": len(index["comparisons"]), "differences": diffs},
                         indent=2, ensure_ascii=False))
        return 1 if diffs else 0
    EVID.mkdir(exist_ok=True)
    (EVID / "comparisons").mkdir(exist_ok=True)
    for name, r in records.items():
        if name.startswith("cmp:"):
            (EVID / "comparisons" / (name[4:] + ".json")).write_text(
                json.dumps(r, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            continue
        d = EVID / name
        d.mkdir(exist_ok=True)
        raw = r.pop("reportBytes", None)
        if raw is not None:
            (d / "report.json").write_bytes(raw)
        elif (d / "report.json").exists():
            (d / "report.json").unlink()
        (d / "record.json").write_text(json.dumps(r, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (EVID / "INDEX.json").write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"written": len(index["cases"]), "comparisons": len(index["comparisons"]),
                      "engine": index["engine"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
