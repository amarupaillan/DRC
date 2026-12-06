"""Relate a published two-layer process width to KiCad board constraints."""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

from check_kicad_profile import ENGINE, FIXTURE

TRACE = "22222222-2222-4222-8222-222222222222"
CASES = [("control", "0.1500", 0.1000, False),
         ("proceso_A", "0.1500", 0.1524, True),
         ("proceso_B", "0.1524", 0.1524, False)]


def main():
    version = subprocess.check_output([ENGINE, "version"], text=True).strip()
    if version != "10.0.8":
        raise ValueError(f"KiCad 10.0.8 required, found {version}")
    template = (FIXTURE / "B/placa.kicad_pcb").read_bytes()
    if hashlib.sha256(template).hexdigest() != "4fe2f4ce8edb97843fffd7566b44792fb7e334fdb6df69256a617e0ffd86967e":
        raise ValueError("Reference board changed")
    observations = []
    args = ["pcb", "drc", "--format", "json", "--severity-error", "--exit-code-violations",
            "-o", "report.json", "placa.kicad_pcb"]
    for label, width, minimum, violates in CASES:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary)
            board = template.replace(b"(width 0.25)", f"(width {width})".encode(), 1)
            (path / "placa.kicad_pcb").write_bytes(board)
            settings = {"meta": {"version": 2}, "rules": {"min_track_width": minimum}}
            project = {"meta": {"version": 1}, "board": {"design_settings": settings}}
            (path / "placa.kicad_pro").write_text(json.dumps(project))
            result = subprocess.run([ENGINE, *args], cwd=temporary, capture_output=True, timeout=60)
            report = json.loads((path / "report.json").read_text())
            findings = [(v["type"], v["severity"], [i["uuid"] for i in v["items"]])
                        for v in report["violations"]]
            expected = [("track_width", "error", [TRACE])] if violates else []
            if (result.returncode != (5 if violates else 0) or findings != expected
                    or report["included_severities"] != ["error"] or report["unconnected_items"]
                    or report["schematic_parity"]):
                raise ValueError(f"{label}: unexpected code or findings")
            observations.append({"caso": label, "ancho_mm": width, "minimo_proyecto_mm": minimum,
                                 "codigo": result.returncode, "marcadores": findings})
    print(json.dumps({"id": "PCB-DFX-001", "kicad": version, "args": args,
                      "observaciones": observations}, indent=2))


if __name__ == "__main__":
    main()
