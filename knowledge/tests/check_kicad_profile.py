"""Compare DRC reporting profiles on the repository's pinned probe. Python 3.8+."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "pcbqa/examples/kicad-10.0.8-sonda"
MAC_CLI = "/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli"
ENGINE = os.environ.get("KICAD_CLI") or shutil.which("kicad-cli") or MAC_CLI
EXPECTED = {
    ("A", "default"): (5, ["clearance/error", "track_dangling/warning", "track_dangling/warning"]),
    ("A", "errors"): (5, ["clearance/error"]),
    ("B", "default"): (5, ["track_dangling/warning", "track_dangling/warning"]),
    ("B", "errors"): (0, []),
    ("invalido", "default"): (3, None),
}


def check(revision, profile, expected_code, expected_findings):
    with tempfile.TemporaryDirectory() as temporary:
        source = FIXTURE / revision / "placa.kicad_pcb"
        shutil.copy(source, temporary)
        flags = ["--severity-error"] if profile == "errors" else []
        command = ["pcb", "drc", "--format", "json", "--exit-code-violations",
                   *flags, "-o", "report.json", source.name]
        process = subprocess.run([ENGINE, *command], cwd=temporary, capture_output=True, timeout=60)
        report_file = Path(temporary) / "report.json"
        report = json.loads(report_file.read_text()) if report_file.exists() else None
        findings = None
        severities = None
        if report is not None:
            findings = sorted(item["type"] + "/" + item["severity"] for item in report["violations"])
            severities = sorted(report["included_severities"])
            expected_severities = ["error"] if profile == "errors" else ["error", "warning"]
            if (severities != expected_severities or report["coordinate_units"] != "mm"
                    or report["unconnected_items"] or report["schematic_parity"]):
                raise ValueError(f"{revision}/{profile}: unexpected report coverage")
        if (process.returncode, findings) != (expected_code, expected_findings):
            raise ValueError(f"{revision}/{profile}: exit={process.returncode}, findings={findings}")
        return {"revision": revision, "profile": profile, "args": command,
                "input_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                "exit": process.returncode, "included_severities": severities, "findings": findings,
                "report_written": report_file.exists()}


def main():
    version = subprocess.check_output([ENGINE, "version"], text=True).strip()
    if version != "10.0.8":
        raise SystemExit(f"Fixture characterized on 10.0.8, found {version}. Requalify before comparison.")
    runs = [check(revision, profile, code, findings)
            for (revision, profile), (code, findings) in EXPECTED.items()]
    print(json.dumps({"test_id": "PCB-PROFILE-001", "kicad": version, "runs": runs}, indent=2))


if __name__ == "__main__":
    main()
