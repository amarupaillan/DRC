#!/usr/bin/env python3
"""Exporta con kicad-cli los artefactos de fabricación de la fixture demo-led (A).

Salida: ../fab/demo-led-A/ (Gerber X2, Excellon PTH/NPTH, mapa, posiciones ASCII y CSV,
IPC-D-356, BOM y netlist) y ../fab/demo-led-A/EXPORT.json con versión del motor,
argumentos, códigos de salida y sha256. Trabaja sobre copias; no toca las fuentes.

Uso: python3 -I -B fixtures/tools/export_fab.py [--cli /ruta/kicad-cli]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "scripts"))

from pcbfi import engine  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cli")
    a = ap.parse_args()
    src = HERE.parent / "kicad" / "demo-led" / "A"
    out = HERE.parent / "fab" / "demo-led-A"
    out.mkdir(parents=True, exist_ok=True)
    b = engine.export_board(src / "demo.kicad_pcb", ["gerbers", "drill", "pos", "pos_csv", "ipcd356"], out,
                            src / "demo.kicad_pro", cli=a.cli)
    s = engine.export_sch(src / "demo.kicad_sch", [src / "led.kicad_sch"], out, src / "demo.kicad_pro", cli=a.cli)
    for r in b.get("runs", []) + s.get("runs", []):
        r.pop("stderr", None)
    rec = {"source": "fixtures/kicad/demo-led/A", "board": b, "schematic": s}
    (out / "EXPORT.json").write_text(json.dumps(rec, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"board": b.get("result"), "schematic": s.get("result"),
                      "files": [f["name"] for f in b.get("files", []) + s.get("files", [])]}, ensure_ascii=False))
    return 0 if b.get("result") == "exported" and s.get("result") == "exported" else 1


if __name__ == "__main__":
    raise SystemExit(main())
