"""Soporte común de las pruebas: rutas, carga del paquete y disponibilidad del motor."""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1]
SCRIPTS = SKILL / "scripts"
FIX = SKILL / "fixtures"
EVID = SKILL / "evidence"
SCHEMA = SKILL / "schema"
REPO = SKILL.parents[2]
SONDA = REPO / "pcbqa" / "examples" / "kicad-10.0.8-sonda"
DEMO_A = FIX / "kicad" / "demo-led" / "A"
DEMO_B = FIX / "kicad" / "demo-led" / "B"
CASES = FIX / "kicad" / "demo-led-cases"
FAB = FIX / "fab" / "demo-led-A"
LED_A_SEGMENT = "63748888-a766-50dd-a764-d8ab5eccccb2"

if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from pcbfi import engine  # noqa: E402
from pcbfi.common import Missing  # noqa: E402
from pcbfi.interpret import interpret_paths  # noqa: E402

# PCBFI_NO_ENGINE=1 omite las pruebas que necesitan kicad-cli aunque esté instalado.
CLI = None if os.environ.get("PCBFI_NO_ENGINE") == "1" else engine.find_cli()
ENGINE_REASON = "kicad-cli no disponible: prueba de motor omitida (no cuenta como aprobada)"


def file_of(result: dict, suffix: str) -> dict:
    hits = [f for f in result["files"] if f["name"].endswith(suffix)]
    assert len(hits) == 1, (suffix, [f["name"] for f in result["files"]])
    return hits[0]


def interp(*paths, detail: str = "summary") -> dict:
    return interpret_paths([str(p) for p in paths], detail=detail)


def evidence(case: str) -> dict:
    return json.loads((EVID / case / "record.json").read_text(encoding="utf-8"))


def evidence_report(case: str) -> dict:
    return json.loads((EVID / case / "report.json").read_text(encoding="utf-8"))


def cli(*args: str, timeout: float = 300):
    """Ejecuta la CLI en modo aislado, como lo hace un usuario."""
    p = subprocess.run([sys.executable, "-I", "-B", str(SCRIPTS / "pcbfi.py"), *args], capture_output=True,
                       timeout=timeout, check=False)
    return p.returncode, p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")


__all__ = ["SKILL", "SCRIPTS", "FIX", "EVID", "SCHEMA", "REPO", "SONDA", "DEMO_A", "DEMO_B", "CASES", "FAB",
           "LED_A_SEGMENT", "CLI", "ENGINE_REASON", "Missing", "file_of", "interp", "evidence", "evidence_report", "cli"]
