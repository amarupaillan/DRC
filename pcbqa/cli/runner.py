"""Bounded, auditable KiCad DRC transport using only the Python standard library.

execution.json is test evidence, not a replacement for PcbQaRun or comparePcbQaRuns.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import threading
import time
from datetime import datetime, timezone


EXPECTED_VERSION = "10.0.8"
DRC_ARGV = [
    "pcb", "drc", "--format", "json", "--units", "mm",
    "--severity-error", "--severity-warning", "--severity-exclusions",
    "--exit-code-violations", "--output", "drc.json", "board.kicad_pcb",
]
SECTIONS = ("violations", "unconnected_items", "schematic_parity")
NOT_CHECKED = [
    "Functional electrical behavior was not validated.",
    "No simulation was run.",
    "No physical test or certification is implied.",
    "Schematic rules (ERC) were not run in this check.",
    "User/global footprint libraries are not loaded by this standalone probe.",
]
REPORT_LIMIT = 32 * 1024 * 1024


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def write_json(path: Path, value: dict) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def file_record(path: Path) -> dict:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as stream:
        while chunk := stream.read(65536):
            digest.update(chunk)
            size += len(chunk)
    return {"name": path.name, "sha256": digest.hexdigest(), "bytes": size}


def find_cli(explicit: str | None = None) -> str:
    if explicit:
        # Resolve relative paths before changing cwd. A missing explicit binary must
        # stay missing: never silently fall back to a different KiCad installation.
        return str(Path(explicit).expanduser().resolve())
    found = shutil.which("kicad-cli")
    if found:
        return str(Path(found).resolve())
    mac = Path("/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli")
    return str(mac) if mac.is_file() else "kicad-cli"


def fixed_environment(work: Path, expected_version: str) -> dict[str, str]:
    home = work / "profile"
    config = home / "config"
    minor = ".".join(expected_version.split(".")[:2])
    for folder in (config, config / minor):
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "fp-lib-table").write_text("(fp_lib_table (version 7))\n", encoding="utf-8")
        (folder / "sym-lib-table").write_text("(sym_lib_table (version 7))\n", encoding="utf-8")
    env = {
        "PATH": "/usr/bin:/bin",
        "HOME": str(home),
        "LANG": "C",
        "LC_ALL": "C",
        "KICAD_CONFIG_HOME": str(config),
        "XDG_CONFIG_HOME": str(home),
    }
    # Do not set TMPDIR to the run directory on macOS. Real probes found that
    # AppKit/KiCad can hang before writing a report with that configuration.
    if os.name == "nt":
        env.update({
            "SystemRoot": os.environ.get("SystemRoot", r"C:\Windows"),
            "PATH": r"C:\Windows\System32;C:\Windows",
            "USERPROFILE": str(home), "APPDATA": str(home),
            "TEMP": str(home), "TMP": str(home),
        })
    return env


def execute(binary: str, argv: list[str], work: Path, env: dict[str, str],
            timeout: float, output_limit: int) -> dict:
    """Capture a bounded stdout/stderr stream; kill the process group on POSIX."""
    started = time.monotonic()
    buffers = [bytearray(), bytearray()]
    lock = threading.Lock()
    exceeded = threading.Event()
    result = {"argv": argv, "exitCode": None, "timedOut": False,
              "outputLimitExceeded": False, "launchError": None}
    try:
        proc = subprocess.Popen(
            [binary, *argv], cwd=work, env=env, stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, shell=False,
            start_new_session=(os.name != "nt"),
        )
    except OSError as error:
        result["launchError"] = str(error)
    else:
        def read_stream(stream, index):
            try:
                while chunk := stream.read(4096):
                    with lock:
                        left = max(0, output_limit - sum(map(len, buffers)))
                        buffers[index].extend(chunk[:left])
                        if len(chunk) > left:
                            exceeded.set()
            finally:
                stream.close()

        readers = [threading.Thread(target=read_stream, args=(stream, i), daemon=True)
                   for i, stream in enumerate((proc.stdout, proc.stderr))]
        for thread in readers:
            thread.start()
        while proc.poll() is None or any(t.is_alive() for t in readers):
            report = work / "drc.json"
            if report.is_file() and report.stat().st_size > REPORT_LIMIT:
                exceeded.set()
            if exceeded.is_set() or time.monotonic() - started >= timeout:
                result["outputLimitExceeded"] = exceeded.is_set()
                result["timedOut"] = not exceeded.is_set()
                if os.name != "nt":
                    try:
                        os.killpg(proc.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                elif proc.poll() is None:
                    proc.kill()
                break
            time.sleep(0.01)
        proc.wait()
        for thread in readers:
            thread.join(timeout=1)
        result["exitCode"] = proc.returncode
        result["outputLimitExceeded"] |= exceeded.is_set()
    result["durationMs"] = round((time.monotonic() - started) * 1000)
    result["stdout"] = bytes(buffers[0])
    result["stderr"] = bytes(buffers[1])
    return result


def process_error(result: dict) -> dict | None:
    if result["launchError"]:
        return {"kind": "launch_failed", "message": result["launchError"]}
    if result["outputLimitExceeded"]:
        return {"kind": "output_limit", "message": "Process output exceeded the configured byte limit."}
    if result["timedOut"]:
        return {"kind": "timeout", "message": "Process exceeded the configured time limit."}
    return None


def save_process(work: Path, prefix: str, result: dict) -> dict:
    metadata = {k: v for k, v in result.items() if k not in ("stdout", "stderr")}
    for key in ("stdout", "stderr"):
        path = work / f"{prefix}.{key}.txt"
        path.write_bytes(result[key])
        metadata[key] = file_record(path)
    return metadata


def validate_report(report: object, version: str) -> None:
    """Reject absent/malformed sections; {} must never become no_findings."""
    if not isinstance(report, dict):
        raise ValueError("Report must be a JSON object.")
    expected = {"$schema": "https://schemas.kicad.org/drc.v1.json",
                "coordinate_units": "mm", "kicad_version": version,
                "source": "board.kicad_pcb"}
    for key, value in expected.items():
        if report.get(key) != value:
            raise ValueError(f"Unexpected or missing {key}.")
    for key in (*SECTIONS, "ignored_checks", "included_severities"):
        if not isinstance(report.get(key), list):
            raise ValueError(f"Missing or invalid {key}.")
    if set(report["included_severities"]) != {"error", "warning", "exclusion"}:
        raise ValueError("Report does not include errors, warnings and exclusions.")
    for check in report["ignored_checks"]:
        if not isinstance(check, dict) or not isinstance(check.get("key"), str) or not isinstance(check.get("description"), str):
            raise ValueError("Malformed ignored check.")
    for section in SECTIONS:
        for entry in report[section]:
            if not isinstance(entry, dict) or any(not isinstance(entry.get(k), str) or not entry[k]
                                                  for k in ("type", "severity", "description")):
                raise ValueError("Malformed finding.")
            if entry["severity"] not in ("error", "warning", "exclusion"):
                raise ValueError("Unknown finding severity.")
            if not isinstance(entry.get("items"), list) or any(not isinstance(i, dict) for i in entry["items"]):
                raise ValueError("Malformed finding items.")


class Runner:
    def __init__(self, binary: str | None = None, expected_version: str = EXPECTED_VERSION,
                 timeout: float = 30, output_limit: int = 1024 * 1024):
        if not math.isfinite(timeout) or timeout <= 0 or output_limit <= 0:
            raise ValueError("Timeout and output limit must be positive and finite.")
        if not re.fullmatch(r"\d+\.\d+\.\d+", expected_version):
            raise ValueError("Expected version must be an exact x.y.z version.")
        self.binary = find_cli(binary)
        self.expected_version = expected_version
        self.timeout = timeout
        self.output_limit = output_limit

    def health(self, destination: Path) -> dict:
        destination = destination.resolve()
        destination.mkdir(parents=True, exist_ok=False)
        result = execute(self.binary, ["version"], destination,
                         fixed_environment(destination, self.expected_version),
                         self.timeout, self.output_limit)
        error = process_error(result)
        version = result["stdout"].decode("utf-8", errors="replace").strip() or None
        if not error and result["exitCode"] != 0:
            error = {"kind": "unexpected_exit_code", "message": "Version command failed."}
        if not error and version != self.expected_version:
            error = {"kind": "version_mismatch", "message": f"Expected {self.expected_version}; got {version}."}
        health = {"connected": error is None, "binary": self.binary, "version": version,
                  "expectedVersion": self.expected_version, "toolError": error,
                  "process": save_process(destination, "version", result)}
        write_json(destination / "health.json", health)
        return health

    def run(self, board: Path | None, destination: Path, *, project: Path | None = None,
            rules: Path | None = None, check_type: str = "pcb_drc") -> dict:
        if check_type not in ("pcb_drc", "sch_erc"):
            raise ValueError("Unsupported check type.")
        destination = destination.resolve()
        destination.mkdir(parents=True, exist_ok=False)
        record = {
            "format": "pcbqa.cli-evidence.v1", "checkType": check_type,
            "result": "not_executed", "notExecutedReason": "Motor sin conectar.",
            "toolError": None, "startedAt": now(), "finishedAt": None,
            "engine": {"name": "kicad-cli", "version": None, "argv": [],
                       "exitCode": None, "timedOut": False, "durationMs": None},
            "inputs": {}, "reports": [], "observations": [],
            "coverage": {"ruleCodesReported": [], "ignoredChecks": [],
                         "includedSeverities": [], "notChecked": list(NOT_CHECKED)},
            "limits": {"timeoutSeconds": self.timeout, "outputBytes": self.output_limit,
                       "reportBytes": REPORT_LIMIT},
        }
        # Persist the empty state before trying any connection.
        write_json(destination / "execution.json", record)
        if check_type == "sch_erc":
            record["notExecutedReason"] = "No schematic or hierarchical sheets supplied; ERC was not executed."
            return self._finish(destination, record)
        record["notExecutedReason"] = None
        try:
            for key, source, name, limit in (
                ("board", board, "board.kicad_pcb", 25 * 1024 * 1024),
                ("project", project, "board.kicad_pro", 2 * 1024 * 1024),
                ("customRules", rules, "board.kicad_dru", 1024 * 1024),
            ):
                if source is None:
                    if key == "board":
                        raise ValueError("No board supplied.")
                    continue
                source = Path(source).resolve()
                target = destination / name
                if source.suffix != target.suffix or not source.is_file():
                    raise ValueError(f"Invalid {key} input.")
                with source.open("rb") as stream:
                    data = stream.read(limit + 1)
                if len(data) > limit:
                    raise ValueError(f"{key} input exceeds its size limit.")
                target.write_bytes(data)
                record["inputs"][key] = file_record(target)
                if key == "project":
                    parsed = json.loads(data)
                    if not isinstance(parsed, dict):
                        raise ValueError("Project must be a JSON object.")
        except (OSError, ValueError) as error:
            record["toolError"] = {"kind": "input_invalid", "message": str(error)}
            record["result"] = "tool_error"
            return self._finish(destination, record)

        health = self.health(destination / "preflight")
        record["engine"]["version"] = health["version"]
        if not health["connected"]:
            record["result"] = "tool_error"
            record["toolError"] = health["toolError"]
            return self._finish(destination, record)
        env = fixed_environment(destination, self.expected_version)
        result = execute(self.binary, list(DRC_ARGV), destination, env, self.timeout, self.output_limit)
        record["engine"].update(save_process(destination, "drc", result))
        record["environmentKeys"] = sorted(env)
        record["toolError"] = process_error(result)
        # Even on failure retain any raw report, without parsing it as a success.
        report_path = destination / "drc.json"
        if report_path.is_file():
            record["reports"].append(file_record(report_path))
        if not record["toolError"]:
            code = result["exitCode"]
            if code not in (0, 5):
                kind = "input_invalid" if code == 3 else "unexpected_exit_code"
                record["toolError"] = {"kind": kind, "message": f"KiCad exited with code {code}. See drc.stderr.txt."}
            elif not report_path.is_file():
                record["toolError"] = {"kind": "report_missing", "message": "KiCad did not write drc.json."}
            else:
                try:
                    if report_path.stat().st_size > REPORT_LIMIT:
                        raise ValueError("Report exceeds the configured size limit.")
                    report = json.loads(report_path.read_bytes())
                    validate_report(report, health["version"])
                    observations = [
                        {"jsonPointer": f"/{section}/{i}", "raw": entry}
                        for section in SECTIONS for i, entry in enumerate(report[section])
                    ]
                    if (code == 0) != (len(observations) == 0):
                        raise ValueError("Exit code contradicts report contents.")
                    record["observations"] = observations
                    record["coverage"].update({
                        "ruleCodesReported": sorted({o["raw"]["type"] for o in observations}),
                        "ignoredChecks": report["ignored_checks"],
                        "includedSeverities": report["included_severities"],
                    })
                except (ValueError, OSError, TypeError) as error:
                    record["toolError"] = {"kind": "report_invalid", "message": str(error)}
        record["result"] = "tool_error" if record["toolError"] else ("findings" if record["observations"] else "no_findings")
        return self._finish(destination, record)

    @staticmethod
    def _finish(destination: Path, record: dict) -> dict:
        record["finishedAt"] = now()
        if record["result"] == "tool_error":
            record["coverage"]["notChecked"].insert(0, "DRC did not complete successfully; no passing result is established.")
        try:
            record["inputCopiesUnchanged"] = all(
                file_record(destination / item["name"])["sha256"] == item["sha256"]
                for item in record["inputs"].values()
            )
        except OSError:
            record["inputCopiesUnchanged"] = False
        if not record["inputCopiesUnchanged"]:
            record["result"] = "tool_error"
            record["toolError"] = {"kind": "input_modified", "message": "Engine changed a copied input."}
        write_json(destination / "execution.json", record)
        return record
