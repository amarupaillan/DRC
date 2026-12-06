"""Ejecutor de kicad-cli: DRC, ERC y exportaciones, siempre sobre una copia.

Reglas aplicadas (docs/pcbqa/handoff/01-reglas-universales.md):
- RU-4: se copia a una carpeta por corrida y los hashes se calculan antes de ejecutar.
- RU-5: el archivo raíz se pasa con nombre fijo; los nombres del usuario no llegan a argv.
  Excepción declarada: las hojas hijas conservan su nombre porque el esquema raíz las
  referencia por nombre; solo se aceptan nombres simples ([A-Za-z0-9._-]).
- RU-7/8/9: sin shell, límite de tiempo y de salida, entorno fijo (HOME propio de la corrida).
- RU-11/13: se registra versión, argv, código de salida, timeout, duración, hashes y reporte.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

from .common import sha256_bytes
from .sexpr import parse

MAC_APP = "/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli"
SAFE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$")
DEFAULT_TIMEOUT = 120.0
MAX_OUTPUT = 4 * 1024 * 1024

DRC_ARGS = ["pcb", "drc", "--format", "json", "--units", "mm", "--severity-error", "--severity-warning",
            "--severity-exclusions", "--exit-code-violations"]
ERC_ARGS = ["sch", "erc", "--format", "json", "--units", "mm", "--severity-error", "--severity-warning",
            "--severity-exclusions", "--exit-code-violations"]


class EngineUnavailable(RuntimeError):
    pass


def find_cli(explicit: Optional[str] = None) -> Optional[str]:
    for cand in (explicit, os.environ.get("KICAD_CLI"), shutil.which("kicad-cli"), MAC_APP):
        if cand and os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return None


def _env(home: str) -> Dict[str, str]:
    return {"PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "HOME": home, "LANG": "en_US.UTF-8", "LC_ALL": "en_US.UTF-8",
            "TMPDIR": home}


# Únicos subcomandos que este skillset ejecuta. `jobset` queda fuera a propósito: un jobset puede
# lanzar comandos arbitrarios. `--save-board` y `--refill-zones` quedan fuera porque escriben la placa.
ALLOWED_SUBCOMMANDS = (
    ("version",), ("pcb", "drc"), ("sch", "erc"), ("pcb", "upgrade"),
    ("pcb", "export", "gerbers"), ("pcb", "export", "drill"), ("pcb", "export", "pos"), ("pcb", "export", "ipcd356"),
    ("sch", "export", "bom"), ("sch", "export", "netlist"),
)
FORBIDDEN_FLAGS = ("--save-board", "--refill-zones", "--define-var", "-D")


def check_argv(args: Sequence[str]) -> None:
    head = tuple(args[:3])
    if not any(head[:len(a)] == a for a in ALLOWED_SUBCOMMANDS):
        raise ValueError(f"subcomando de kicad-cli no permitido: {' '.join(args[:3])}")
    for a in args:
        if a in FORBIDDEN_FLAGS:
            raise ValueError(f"opción de kicad-cli no permitida: {a}")


def _run(cli: str, args: Sequence[str], cwd: str, home: str, timeout: float) -> Dict[str, Any]:
    check_argv(args)
    t0 = time.monotonic()
    try:
        with tempfile.TemporaryFile() as stdout, tempfile.TemporaryFile() as stderr:
            p = subprocess.run([cli, *args], cwd=cwd, env=_env(home), stdin=subprocess.DEVNULL,
                               stdout=stdout, stderr=stderr, timeout=timeout, shell=False, check=False)
            stdout.seek(0)
            stderr.seek(0)
            return {"exitCode": p.returncode, "timedOut": False, "durationMs": round((time.monotonic() - t0) * 1000, 1),
                    "stdout": stdout.read(MAX_OUTPUT).decode("utf-8", "replace"),
                    "stderr": _clean_stderr(stderr.read(MAX_OUTPUT).decode("utf-8", "replace"))}
    except subprocess.TimeoutExpired:
        return {"exitCode": None, "timedOut": True, "durationMs": round((time.monotonic() - t0) * 1000, 1),
                "stdout": "", "stderr": ""}


def _clean_stderr(s: str) -> str:
    return "\n".join(l for l in s.splitlines() if not l.startswith("Fontconfig warning"))


_VERSION_CACHE: Dict[str, Optional[str]] = {}


def engine_version(cli: str, timeout: float = 30) -> Optional[str]:
    """Versión exacta que informa `kicad-cli version` (se consulta una vez por proceso)."""
    if cli not in _VERSION_CACHE:
        with tempfile.TemporaryDirectory(prefix="pcbfi-ver-") as d:
            r = _run(cli, ["version"], d, d, timeout)
        _VERSION_CACHE[cli] = (r["stdout"].strip() or None) if r["exitCode"] == 0 else None
    return _VERSION_CACHE[cli]


class RunDir:
    """Carpeta temporal por corrida. Copia las entradas y calcula sus hashes antes de ejecutar."""

    def __init__(self, keep: Optional[str] = None):
        self.path = Path(keep) if keep else Path(tempfile.mkdtemp(prefix="pcbfi-run-"))
        if keep:
            self.path.mkdir(parents=True, exist_ok=False)
        self.home = self.path / ".home"
        self.home.mkdir(exist_ok=True)
        self.inputs: List[Dict[str, Any]] = []
        self._keep = keep is not None

    def add(self, src: Path, dest_name: str) -> Path:
        if not SAFE_NAME.fullmatch(dest_name):
            raise ValueError(f"nombre de archivo no permitido en la corrida: {dest_name!r}")
        if not Path(src).is_file() or Path(src).stat().st_size > 64 * 1024 * 1024:
            raise ValueError(f"entrada ausente o demasiado grande: {Path(src).name}")
        data = Path(src).read_bytes()
        if dest_name.endswith(".kicad_pro") and not isinstance(json.loads(data), dict):
            raise ValueError("el proyecto debe ser un objeto JSON")
        dst = self.path / dest_name
        with dst.open("xb") as handle:
            handle.write(data)
        self.inputs.append({"name": dest_name, "sha256": sha256_bytes(data), "bytes": len(data)})
        return dst

    def cleanup(self) -> None:
        if not self._keep:
            shutil.rmtree(self.path, ignore_errors=True)


def stage_schematics(rd: RunDir, paths: Sequence[Path], root_name: str, project: Optional[Path] = None) -> None:
    """Stage only supplied native sheets and local KiCad symbol libraries."""
    names = {Path(p).name for p in paths}
    for index, path in enumerate(paths):
        name = root_name if index == 0 else Path(path).name
        staged = rd.add(path, name)
        root = parse(staged.read_text(encoding="utf-8-sig"))
        if index == 0 and project:
            rd.add(project, Path(root_name).with_suffix(".kicad_pro").name)
        if name.endswith(".kicad_sch") and root.tag == "kicad_sch":
            for sheet in root.find_all("sheet"):
                refs = [p.atom(1) for p in sheet.find_all("property")
                        if (p.atom() or "").lower().replace(" ", "") == "sheetfile"]
                if len(refs) != 1 or not refs[0] or not SAFE_NAME.fullmatch(refs[0]) or refs[0] not in names or not refs[0].endswith(".kicad_sch"):
                    raise ValueError(f"hoja hija ausente o fuera del conjunto local: {refs}")
        elif index and name.endswith(".kicad_sym") and root.tag == "kicad_symbol_lib":
            continue
        elif index and name == "sym-lib-table" and root.tag == "sym_lib_table":
            for lib in root.find_all("lib"):
                kind, uri, opts = lib.find("type"), lib.find("uri"), lib.find("options")
                prefix = "${KIPRJMOD}/"
                source = (uri.atom() or "") if uri else ""
                local = source[len(prefix):]
                if (kind is None or kind.atom() != "KiCad" or not source.startswith(prefix)
                        or not SAFE_NAME.fullmatch(local) or not local.endswith(".kicad_sym")
                        or local not in names or (opts and opts.atom())):
                    raise ValueError("tabla de símbolos fuera del subconjunto local soportado")
        else:
            raise ValueError(f"entrada de esquemático no soportada: {name}")


def classify(exit_code: Optional[int], timed_out: bool, report: Optional[bytes]) -> Dict[str, Any]:
    """Tabla de resultados de docs/pcbqa/CONTRACT.md."""
    if timed_out:
        return {"result": "tool_error", "toolError": "timeout"}
    if exit_code not in (0, 5):
        return {"result": "tool_error", "toolError": "input_invalid" if exit_code == 3 else "unexpected_exit_code"}
    if report is None:
        return {"result": "tool_error", "toolError": "report_missing"}
    try:
        doc = json.loads(report.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return {"result": "tool_error", "toolError": "report_invalid"}
    invalid = {"result": "tool_error", "toolError": "report_invalid"}
    if not isinstance(doc, dict):
        return invalid
    if "sheets" in doc and isinstance(doc["sheets"], list):
        if not doc["sheets"] or not all(isinstance(sheet, dict) for sheet in doc["sheets"]):
            return invalid
        sections = [sheet.get("violations") for sheet in doc["sheets"]]
    else:
        sections = [doc.get(key) for key in ("violations", "unconnected_items", "schematic_parity")]
    if not all(isinstance(section, list) and all(isinstance(item, dict) for item in section) for section in sections):
        return invalid
    entries = sum(map(len, sections))
    if exit_code == 0 and entries == 0:
        return {"result": "no_findings", "toolError": None}
    if exit_code == 5 and entries > 0:
        return {"result": "findings", "toolError": None}
    return {"result": "tool_error", "toolError": "report_invalid"}


def _record(cli, args, rd: RunDir, r, report_name, report_bytes, extra=None) -> Dict[str, Any]:
    rec = {
        "engine": {"name": "kicad-cli", "version": engine_version(cli), "argv": ["kicad-cli", *args],
                   "exitCode": r["exitCode"], "timedOut": r["timedOut"], "durationMs": r["durationMs"]},
        "inputs": rd.inputs,
        "report": ({"name": report_name, "sha256": sha256_bytes(report_bytes), "bytes": len(report_bytes)}
                   if report_bytes is not None else None),
        "stderr": r["stderr"][-4000:],
    }
    rec.update(classify(r["exitCode"], r["timedOut"], report_bytes) if report_name.endswith(".json") else {})
    if extra:
        rec.update(extra)
    return rec


def run_drc(board: Path, project: Optional[Path] = None, rules: Optional[Path] = None, *,
            schematics: Sequence[Path] = (), parity: bool = False, cli: Optional[str] = None,
            timeout: float = DEFAULT_TIMEOUT, keep_dir: Optional[str] = None) -> Dict[str, Any]:
    cli = find_cli(cli)
    if cli is None:
        return {"result": "not_executed", "notExecutedReason": "kicad-cli no encontrado (PATH, KICAD_CLI o app de macOS)"}
    if parity and not schematics:
        return {"result": "not_executed", "notExecutedReason": "paridad pedida sin esquemático"}
    rd = RunDir(keep_dir)
    try:
        stem = "board"
        rd.add(board, f"{stem}.kicad_pcb")
        if project:
            rd.add(project, f"{stem}.kicad_pro")
        if rules:
            rd.add(rules, f"{stem}.kicad_dru")
        if schematics:
            stage_schematics(rd, schematics, f"{stem}.kicad_sch")
        args = [*DRC_ARGS, *(["--schematic-parity"] if parity else []), "--output", "drc.json", f"{stem}.kicad_pcb"]
        r = _run(cli, args, str(rd.path), str(rd.home), timeout)
        rp = rd.path / "drc.json"
        report = rp.read_bytes() if rp.exists() else None
        rec = _record(cli, args, rd, r, "drc.json", report, {"checkType": "pcb_drc", "parityRequested": parity})
        rec["reportJson"] = json.loads(report) if report and rec.get("result") in ("findings", "no_findings") else None
        rec["reportBytes"] = report
        return rec
    except (ValueError, OSError) as exc:
        return {"result": "tool_error", "toolError": "input_invalid", "detail": str(exc), "inputs": rd.inputs}
    finally:
        rd.cleanup()


def run_erc(root_sch: Path, others: Sequence[Path] = (), project: Optional[Path] = None, *, cli: Optional[str] = None,
            timeout: float = DEFAULT_TIMEOUT, keep_dir: Optional[str] = None) -> Dict[str, Any]:
    cli = find_cli(cli)
    if cli is None:
        return {"result": "not_executed", "notExecutedReason": "kicad-cli no encontrado"}
    rd = RunDir(keep_dir)
    try:
        stem = Path(root_sch).stem
        if not SAFE_NAME.match(stem):
            raise ValueError("nombre de esquema raíz no permitido")
        # El nombre del proyecto se conserva: las instancias de símbolos (referencias) van ligadas a él.
        stage_schematics(rd, [root_sch, *others], f"{stem}.kicad_sch", project)
        args = [*ERC_ARGS, "--output", "erc.json", f"{stem}.kicad_sch"]
        r = _run(cli, args, str(rd.path), str(rd.home), timeout)
        rp = rd.path / "erc.json"
        report = rp.read_bytes() if rp.exists() else None
        rec = _record(cli, args, rd, r, "erc.json", report, {"checkType": "sch_erc"})
        rec["reportJson"] = json.loads(report) if report and rec.get("result") in ("findings", "no_findings") else None
        rec["reportBytes"] = report
        rec["argvNote"] = "El ERC conserva el nombre del proyecto porque las instancias de símbolos dependen de él."
        return rec
    except (ValueError, OSError) as exc:
        return {"result": "tool_error", "toolError": "input_invalid", "detail": str(exc), "inputs": rd.inputs}
    finally:
        rd.cleanup()


EXPORTS = {
    "gerbers": lambda out: ["pcb", "export", "gerbers", "--output", out + "/", "--layers",
                            "F.Cu,B.Cu,F.Paste,B.Paste,F.SilkS,B.SilkS,F.Mask,B.Mask,Edge.Cuts"],
    "drill": lambda out: ["pcb", "export", "drill", "--output", out + "/", "--format", "excellon",
                          "--excellon-units", "mm", "--excellon-separate-th", "--generate-map", "--map-format",
                          "gerberx2"],
    "pos": lambda out: ["pcb", "export", "pos", "--output", out + "/board.pos", "--format", "ascii", "--units", "mm",
                        "--side", "both"],
    "pos_csv": lambda out: ["pcb", "export", "pos", "--output", out + "/board-pos.csv", "--format", "csv", "--units",
                            "mm", "--side", "both"],
    "ipcd356": lambda out: ["pcb", "export", "ipcd356", "--output", out + "/board.d356"],
}


def export_board(board: Path, kinds: Sequence[str], out_dir: Path, project: Optional[Path] = None, *,
                 cli: Optional[str] = None, timeout: float = DEFAULT_TIMEOUT) -> Dict[str, Any]:
    """Reexporta artefactos de fabricación desde una copia de la placa."""
    cli = find_cli(cli)
    if cli is None:
        return {"result": "not_executed", "notExecutedReason": "kicad-cli no encontrado"}
    rd = RunDir()
    out_dir.mkdir(parents=True, exist_ok=True)
    runs = []
    try:
        staged_board = rd.add(board, "board.kicad_pcb")
        if project:
            rd.add(project, "board.kicad_pro")
        (rd.path / "out").mkdir()
        for k in kinds:
            args = EXPORTS[k]("out")
            if k == "gerbers":
                layers = parse(staged_board.read_text(encoding="utf-8-sig")).find("layers")
                if layers is not None:
                    inner = [layer.atom() for layer in layers.subnodes()
                             if re.fullmatch(r"In[0-9]+\.Cu", layer.atom() or "")]
                    args[-1] = ",".join([*inner, args[-1]])
            args.append("board.kicad_pcb")
            r = _run(cli, args, str(rd.path), str(rd.home), timeout)
            runs.append({"kind": k, "argv": ["kicad-cli", *args], "exitCode": r["exitCode"], "timedOut": r["timedOut"],
                         "durationMs": r["durationMs"], "stderr": r["stderr"][-2000:]})
        files = []
        for f in sorted((rd.path / "out").iterdir()):
            data = f.read_bytes()
            (out_dir / f.name).write_bytes(data)
            files.append({"name": f.name, "sha256": sha256_bytes(data), "bytes": len(data)})
        ok = all(r["exitCode"] == 0 for r in runs)
        return {"result": "exported" if ok else "tool_error", "engine": {"name": "kicad-cli", "version": engine_version(cli)},
                "inputs": rd.inputs, "runs": runs, "files": files}
    except (ValueError, OSError) as exc:
        return {"result": "tool_error", "toolError": "input_invalid", "detail": str(exc), "inputs": rd.inputs}
    finally:
        rd.cleanup()


def export_sch(root_sch: Path, others: Sequence[Path], out_dir: Path, project: Optional[Path] = None, *,
               cli: Optional[str] = None, timeout: float = DEFAULT_TIMEOUT) -> Dict[str, Any]:
    """BOM (CSV) y netlist (S-expression) del esquema, calculados por el motor."""
    cli = find_cli(cli)
    if cli is None:
        return {"result": "not_executed", "notExecutedReason": "kicad-cli no encontrado"}
    rd = RunDir()
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        stem = Path(root_sch).stem
        stage_schematics(rd, [root_sch, *others], f"{stem}.kicad_sch", project)
        runs = []
        for kind, args in (
            ("bom", ["sch", "export", "bom", "--output", "bom.csv", f"{stem}.kicad_sch"]),
            ("netlist", ["sch", "export", "netlist", "--format", "kicadsexpr", "--output", "netlist.net", f"{stem}.kicad_sch"]),
        ):
            r = _run(cli, args, str(rd.path), str(rd.home), timeout)
            runs.append({"kind": kind, "argv": ["kicad-cli", *args], "exitCode": r["exitCode"], "timedOut": r["timedOut"],
                         "durationMs": r["durationMs"], "stderr": r["stderr"][-2000:]})
        files = []
        for name in ("bom.csv", "netlist.net"):
            p = rd.path / name
            if p.exists():
                data = p.read_bytes()
                redacted = data.replace(str(rd.path.resolve()).encode("utf-8"), b"<runDir>")
                redacted = redacted.replace(str(rd.path).encode("utf-8"), b"<runDir>")
                (out_dir / name).write_bytes(redacted)
                files.append({"name": name, "sha256": sha256_bytes(redacted), "bytes": len(redacted),
                              "redactions": ["ruta absoluta de la carpeta temporal -> <runDir>"] if redacted != data else []})
        ok = all(r["exitCode"] == 0 for r in runs)
        return {"result": "exported" if ok else "tool_error", "engine": {"name": "kicad-cli", "version": engine_version(cli)},
                "inputs": rd.inputs, "runs": runs, "files": files}
    except (ValueError, OSError) as exc:
        return {"result": "tool_error", "toolError": "input_invalid", "detail": str(exc), "inputs": rd.inputs}
    finally:
        rd.cleanup()
