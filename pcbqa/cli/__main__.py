"""python3 -m pcbqa.cli {health,run,loop,selftest}."""

import argparse
from collections import Counter
import io
from pathlib import Path
import sys
import unittest
import uuid

from .runner import EXPECTED_VERSION, Runner, file_record, write_json


ROOT = Path(__file__).resolve().parents[1]
SONDA = ROOT / "examples" / "kicad-10.0.8-sonda"


def run_summary(record: dict, folder: str) -> dict:
    return {
        "execution": f"{folder}/execution.json",
        "result": record["result"], "exitCode": record["engine"]["exitCode"],
        "ruleCounts": dict(Counter(o["raw"]["type"] for o in record["observations"])),
        "toolError": record["toolError"],
    }


def loop(runner: Runner, boards: list[Path], output: Path, *, project: Path | None = None,
         rules: Path | None = None, max_attempts: int = 3) -> dict:
    if not 1 <= max_attempts <= 3 or not 1 <= len(boards) <= max_attempts:
        raise ValueError("Supply 1 to max-attempts revisions; max-attempts cannot exceed 3.")
    # Only measure supplied revisions. Applying proposals is a separate approved
    # editing operation; retrying an unchanged failed board would not fix it.
    sources = list(dict.fromkeys(Path(p).resolve() for p in [*boards, project, rules] if p))
    before = {str(p): file_record(p)["sha256"] for p in sources}
    output.mkdir(parents=True, exist_ok=False)
    summary = {"format": "pcbqa.cli-loop.v1", "attempts": [],
               "stopReason": "revision_sequence_exhausted", "originalsUnchanged": None,
               "comparison": "not_executed: production comparator is not present in this repository"}
    for i, board in enumerate(boards, 1):
        folder = f"attempt-{i}"
        result = runner.run(board, output / folder, project=project, rules=rules)
        summary["attempts"].append(run_summary(result, folder))
        write_json(output / "loop.json", summary)
        if result["result"] in ("no_findings", "tool_error"):
            summary["stopReason"] = result["result"]
            break
    summary["originalsUnchanged"] = all(p.is_file() and file_record(p)["sha256"] == before[str(p)] for p in sources)
    if not summary["originalsUnchanged"]:
        summary["stopReason"] = "source_changed"
    write_json(output / "loop.json", summary)
    return summary


def selftest(runner: Runner, output: Path, repetitions: int) -> dict:
    if not 1 <= repetitions <= 3:
        raise ValueError("Repetitions must be between 1 and 3.")
    output.mkdir(parents=True, exist_ok=False)
    inputs = [SONDA / c / "placa.kicad_pcb" for c in ("A", "B", "invalido")]
    before = {p: file_record(p)["sha256"] for p in inputs}
    tests = []
    for i in range(1, repetitions + 1):
        folder = f"repeat-{i}"
        measurement = loop(runner, inputs[:2], output / folder)
        actual = [(a["result"], a["exitCode"], a["ruleCounts"]) for a in measurement["attempts"]]
        expected = [("findings", 5, {"clearance": 1, "track_dangling": 2}),
                    ("findings", 5, {"track_dangling": 2})]
        tests.append({"case": folder + "/A-B", "passed": actual == expected and measurement["originalsUnchanged"],
                      "evidence": f"{folder}/loop.json", "actual": actual})

    # Empty copper is only a transport control for exit 0. It is not a corrected
    # revision of A, a demo fixture, or evidence of functional electrical behavior.
    control = output / "control.kicad_pcb"
    text = inputs[0].read_text(encoding="utf-8")
    control.write_text("\n".join(line for line in text.splitlines()
                                if not line.lstrip().startswith("(segment")) + "\n", encoding="utf-8")
    for i in range(1, repetitions + 1):
        folder = f"clean-control-{i}"
        record = runner.run(control, output / folder)
        tests.append({"case": folder, "passed": record["result"] == "no_findings" and record["engine"]["exitCode"] == 0,
                      **run_summary(record, folder)})
    record = runner.run(inputs[2], output / "invalid-board")
    tests.append({"case": "invalid-board", "passed": record["result"] == "tool_error"
                  and record["engine"]["exitCode"] == 3 and record["toolError"]["kind"] == "input_invalid"
                  and not record["reports"], **run_summary(record, "invalid-board")})
    record = runner.run(None, output / "missing-schematic", check_type="sch_erc")
    tests.append({"case": "missing-schematic", "passed": record["result"] == "not_executed"
                  and bool(record["notExecutedReason"]) and record["engine"]["argv"] == [],
                  **run_summary(record, "missing-schematic")})
    unchanged = all(p.is_file() and file_record(p)["sha256"] == before[p] for p in inputs)
    summary = {"passed": all(t["passed"] for t in tests) and unchanged,
               "originalsUnchanged": unchanged, "repetitions": repetitions, "tests": tests,
               "note": "Real KiCad probes; clean-control is not a functional validation or the F2 demo fixture."}
    write_json(output / "selftest.json", summary)
    return summary


def verify(runner: Runner, output: Path, repetitions: int) -> dict:
    output.mkdir(parents=True, exist_ok=False)
    log = io.StringIO()
    tests = unittest.defaultTestLoader.loadTestsFromName("pcbqa.cli.test_runner")
    transport = unittest.TextTestRunner(stream=log, verbosity=2).run(tests)
    (output / "transport-tests.txt").write_text(log.getvalue(), encoding="utf-8")
    # Skipped transport tests are explicitly incomplete, never a green gate.
    transport_passed = transport.wasSuccessful() and not transport.skipped
    real = selftest(runner, output / "real", repetitions)
    summary = {
        "passed": transport_passed and real["passed"],
        "engineVersion": runner.expected_version,
        "transport": {"passed": transport_passed, "tests": transport.testsRun,
                      "failures": len(transport.failures), "errors": len(transport.errors),
                      "skipped": len(transport.skipped), "log": "transport-tests.txt"},
        "real": {"passed": real["passed"], "summary": "real/selftest.json",
                 "originalsUnchanged": real["originalsUnchanged"]},
    }
    write_json(output / "verification.json", summary)
    return summary


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Reproducible KiCad CLI communication probes.")
    parser.add_argument("--kicad-cli", help="Explicit path to executable; otherwise PATH or macOS app.")
    parser.add_argument("--expected-version", default=EXPECTED_VERSION)
    parser.add_argument("--timeout", type=float, default=30)
    parser.add_argument("--output-limit", type=int, default=1024 * 1024)
    commands = parser.add_subparsers(dest="command", required=True)
    for command in ("health", "run", "loop", "selftest", "verify"):
        sub = commands.add_parser(command)
        sub.add_argument("--out", type=Path, help="New output directory (existing directories are refused).")
        if command in ("run", "loop"):
            sub.add_argument("--board", type=Path, action="append" if command == "loop" else "store", required=True)
            sub.add_argument("--project", type=Path)
            sub.add_argument("--rules", type=Path)
        if command == "loop":
            sub.add_argument("--max-attempts", type=int, default=3)
        if command in ("selftest", "verify"):
            sub.add_argument("--repetitions", type=int, default=3)
    args = parser.parse_args(argv)
    output = (args.out or Path(".pcbqa-cli") / f"{args.command}-{uuid.uuid4().hex[:12]}").resolve()
    try:
        runner = Runner(args.kicad_cli, args.expected_version, args.timeout, args.output_limit)
        if args.command == "health":
            result = runner.health(output)
            successful = result["connected"]
            print(f"KiCad {result['version'] or 'unknown'}: {'connected' if successful else 'tool_error'}")
        elif args.command == "run":
            result = runner.run(args.board, output, project=args.project, rules=args.rules)
            successful = result["result"] in ("findings", "no_findings")
            print(f"{result['result']}: exit={result['engine']['exitCode']}; observations={len(result['observations'])}")
        elif args.command == "loop":
            result = loop(runner, args.board, output, project=args.project, rules=args.rules, max_attempts=args.max_attempts)
            successful = result["stopReason"] not in ("tool_error", "source_changed")
            print(f"Loop: {result['stopReason']}; attempts={len(result['attempts'])}")
        elif args.command == "selftest":
            result = selftest(runner, output, args.repetitions)
            successful = result["passed"]
            for test in result["tests"]:
                print(f"{'PASS' if test['passed'] else 'FAIL'} {test['case']}")
        else:
            result = verify(runner, output, args.repetitions)
            successful = result["passed"]
            print(f"{'PASS' if result['transport']['passed'] else 'FAIL'} transport failure tests")
            print(f"{'PASS' if result['real']['passed'] else 'FAIL'} real KiCad probes")
        print(f"Evidence: {output}")
        if result.get("toolError"):
            print(result["toolError"]["message"], file=sys.stderr)
        return 0 if successful else 1
    except (ValueError, OSError) as error:
        parser.exit(2, f"error: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
