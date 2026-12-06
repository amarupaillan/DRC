"""Failure injection tests. These fake processes do not count as real KiCad runs."""

import copy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from .__main__ import loop
from .runner import DRC_ARGV, Runner, execute, file_record, fixed_environment


SONDA = Path(__file__).resolve().parents[1] / "examples" / "kicad-10.0.8-sonda"


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="pcbqa-cli-test-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.board = SONDA / "A" / "placa.kicad_pcb"
        self.report = json.loads((SONDA / "A" / "drc.json").read_bytes())
        self.report.update(source="board.kicad_pcb", included_severities=["error", "warning", "exclusion"])
        self.sequence = 0
        self.stub_paths = set()
        if os.name == "nt":
            popen = subprocess.Popen

            def launch(args, **kwargs):
                if args[0] in self.stub_paths:
                    args = [sys.executable, *args]
                return popen(args, **kwargs)

            launcher = patch.object(subprocess, "Popen", launch)
            launcher.start()
            self.addCleanup(launcher.stop)

    def engine(self, body, version="10.0.8"):
        self.sequence += 1
        path = self.root / f"fake-kicad-{self.sequence}"
        path.write_text(
            f"#!{sys.executable}\nimport sys,json,time,os\nfrom pathlib import Path\n"
            f"if sys.argv[1:] == ['version']:\n print({version!r}); sys.exit(0)\n" + body + "\n",
            encoding="utf-8",
        )
        path.chmod(0o755)
        self.stub_paths.add(str(path))
        return str(path)

    def reported(self, report, code):
        return self.engine(f"Path('drc.json').write_text({json.dumps(report)!r})\nsys.exit({code})")

    def run_case(self, binary, **kwargs):
        self.sequence += 1
        return Runner(binary, **kwargs).run(self.board, self.root / f"run-{self.sequence}")

    def assert_error(self, record, kind):
        self.assertEqual(record["result"], "tool_error")
        self.assertEqual(record["toolError"]["kind"], kind)
        self.assertEqual(record["observations"], [])
        self.assertTrue(record["coverage"]["notChecked"])

    def test_empty_state_is_written_before_connecting(self):
        binary = self.reported(self.report, 5)
        original = Runner.health

        def inspect(runner, destination):
            state = json.loads((destination.parent / "execution.json").read_bytes())
            self.assertEqual(state["result"], "not_executed")
            self.assertTrue(state["notExecutedReason"])
            return original(runner, destination)

        with patch.object(Runner, "health", inspect):
            self.assertEqual(self.run_case(binary)["result"], "findings")

    def test_missing_binary_records_error(self):
        self.assert_error(self.run_case(str(self.root / "not-installed")), "launch_failed")

    def test_version_mismatch_prevents_drc(self):
        binary = self.engine("raise RuntimeError('DRC should never start')", version="10.0.7")
        record = self.run_case(binary)
        self.assert_error(record, "version_mismatch")
        self.assertEqual(record["engine"]["argv"], [])

    def test_missing_report_and_invalid_json(self):
        self.assert_error(self.run_case(self.engine("sys.exit(0)")), "report_missing")
        self.assert_error(self.run_case(self.engine("Path('drc.json').write_text('{'); sys.exit(0)")), "report_invalid")

    def test_incomplete_or_wrong_report_cannot_pass(self):
        reports = [{}, [], {**self.report, "violations": None},
                   {**self.report, "kicad_version": "9.0.0"},
                   {**self.report, "coordinate_units": "in"},
                   {**self.report, "source": "other.kicad_pcb"},
                   {**self.report, "included_severities": ["error", "warning"]}]
        missing = copy.deepcopy(self.report)
        del missing["unconnected_items"]
        reports.append(missing)
        malformed = copy.deepcopy(self.report)
        del malformed["violations"][0]["type"]
        reports.append(malformed)
        for report in reports:
            with self.subTest(report=report):
                self.assert_error(self.run_case(self.reported(report, 0)), "report_invalid")

    def test_exit_code_and_report_must_agree(self):
        self.assert_error(self.run_case(self.reported(self.report, 0)), "report_invalid")
        empty = {**self.report, "violations": []}
        self.assert_error(self.run_case(self.reported(empty, 5)), "report_invalid")
        self.assert_error(self.run_case(self.reported(empty, 7)), "unexpected_exit_code")

    def test_non_violation_sections_also_count(self):
        for section in ("unconnected_items", "schematic_parity"):
            report = {**self.report, "violations": [], section: [self.report["violations"][0]]}
            self.assert_error(self.run_case(self.reported(report, 0)), "report_invalid")

    def test_warnings_and_exclusions_remain_findings(self):
        for severity in ("warning", "exclusion"):
            report = copy.deepcopy(self.report)
            report["violations"] = [report["violations"][1]]
            report["violations"][0]["severity"] = severity
            record = self.run_case(self.reported(report, 5))
            self.assertEqual(record["result"], "findings")
            self.assertEqual(record["observations"][0]["raw"]["severity"], severity)
            self.assertEqual(record["observations"][0]["jsonPointer"], "/violations/0")

    def test_timeout_and_output_limit(self):
        self.assert_error(self.run_case(self.engine("time.sleep(5)"), timeout=0.3), "timeout")
        record = self.run_case(self.engine("sys.stdout.write('x'*2000000); sys.stdout.flush(); time.sleep(5)"), output_limit=16384)
        self.assert_error(record, "output_limit")
        files = [p for p in self.root.glob("run-*/drc.*.txt")]
        self.assertLessEqual(sum(p.stat().st_size for p in files), 16384)

    def test_environment_is_allowlisted(self):
        work = self.root / "environment"
        work.mkdir()
        with patch.dict(os.environ, {"PCBQA_TEST_SECRET": "do-not-inherit", "TMPDIR": str(work)}):
            env = fixed_environment(work, "10.0.8")
            self.assertNotIn("PCBQA_TEST_SECRET", env)
            self.assertNotIn("TMPDIR", env)
            record = execute(sys.executable, ["-c", "import os; print('PCBQA_TEST_SECRET' in os.environ)"],
                             work, env, 5, 4096)
        self.assertEqual(record["stdout"].strip(), b"False")

    def test_shell_names_are_never_arguments_and_sources_do_not_change(self):
        board = self.root / "input $(touch INJECTED); quote'.kicad_pcb"
        board.write_bytes(self.board.read_bytes())
        before = file_record(board)
        binary = self.reported(self.report, 5)
        record = Runner(binary).run(board, self.root / "safe-run")
        self.assertEqual(record["engine"]["argv"], DRC_ARGV)
        self.assertEqual(record["inputs"]["board"]["name"], "board.kicad_pcb")
        self.assertEqual(file_record(board), before)
        self.assertFalse((self.root / "safe-run" / "INJECTED").exists())
        self.assertTrue(record["inputCopiesUnchanged"])

    def test_missing_schematic_does_not_invoke_engine(self):
        record = Runner(str(self.root / "missing")).run(None, self.root / "erc", check_type="sch_erc")
        self.assertEqual(record["result"], "not_executed")
        self.assertTrue(record["notExecutedReason"])
        self.assertFalse((self.root / "erc" / "preflight").exists())

    def test_invalid_project_does_not_invoke_engine(self):
        project = self.root / "bad.kicad_pro"
        project.write_text("{", encoding="utf-8")
        record = Runner(str(self.root / "missing")).run(self.board, self.root / "project", project=project)
        self.assert_error(record, "input_invalid")
        self.assertFalse((self.root / "project" / "preflight").exists())

    def test_engine_modification_is_not_a_success(self):
        binary = self.engine("Path('board.kicad_pcb').unlink(); sys.exit(3)")
        self.assert_error(self.run_case(binary), "input_modified")

    def test_existing_directory_is_refused(self):
        with self.assertRaises(FileExistsError):
            Runner().run(self.board, self.root)

    def test_loop_stops_on_error_and_on_no_findings(self):
        empty = {**self.report, "violations": []}
        for i, (binary, reason) in enumerate([
            (self.engine("sys.exit(3)"), "tool_error"),
            (self.reported(empty, 0), "no_findings"),
        ]):
            result = loop(Runner(binary), [self.board] * 3, self.root / f"loop-{i}")
            self.assertEqual(len(result["attempts"]), 1)
            self.assertEqual(result["stopReason"], reason)
            self.assertTrue(result["originalsUnchanged"])
        with self.assertRaises(ValueError):
            loop(Runner(), [self.board] * 4, self.root / "too-many")


if __name__ == "__main__":
    unittest.main()
