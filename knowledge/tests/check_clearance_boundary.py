"""Probe the boundary on two parallel tracks in KiCad 10.0.8."""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

from check_kicad_profile import ENGINE, FIXTURE


def main():
    version = subprocess.check_output([ENGINE, "version"], text=True).strip()
    if version != "10.0.8":
        raise SystemExit(f"KiCad 10.0.8 required, found {version}")
    board = (FIXTURE / "A/placa.kicad_pcb").read_bytes()
    if hashlib.sha256(board).hexdigest() != "0f7c4879dc290ba11052c9742dc70645b00c87439df146b6c25942e226422007":
        raise ValueError("Reference geometry changed")
    cases = [("60.449", "0.199", 5), ("60.450", "0.200", 0), ("60.451", "0.201", 0)]
    observations = []
    for coordinate, gap, expected_exit in cases:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            modified = board.replace(b"60.35", coordinate.encode("ascii"))
            (path / "placa.kicad_pcb").write_bytes(modified)
            args = ["pcb", "drc", "--format", "json", "--severity-error", "--exit-code-violations",
                    "-o", "drc.json", "placa.kicad_pcb"]
            process = subprocess.run([ENGINE, *args], cwd=tmp, capture_output=True, timeout=60)
            report = json.loads((path / "drc.json").read_text())
            findings = [(v["type"], v["severity"]) for v in report["violations"]]
            expected = [("clearance", "error")] if expected_exit else []
            if (process.returncode != expected_exit or findings != expected
                    or report["included_severities"] != ["error"]
                    or report["unconnected_items"] or report["schematic_parity"]):
                raise ValueError(f"Unexpected result at {gap} mm: {process.returncode} {findings}")
            observations.append({"centre_y_mm": coordinate, "gap_mm": gap,
                                 "exit": process.returncode, "findings": findings,
                                 "input_sha256": hashlib.sha256(modified).hexdigest()})
    print(json.dumps({"test_id": "PCB-GAP-001", "kicad": version,
                      "args": args, "cases": observations}, indent=2))


if __name__ == "__main__":
    main()
