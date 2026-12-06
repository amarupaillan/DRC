"""Motor real (kicad-cli): contrato de resultados, aislamiento y evidencia reproducible.

Las pruebas que necesitan el motor se omiten si no está instalado; una prueba omitida
no cuenta como aprobada. Las de contrato y aislamiento no necesitan motor.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from support import CASES, CLI, DEMO_A, DEMO_B, ENGINE_REASON, EVID, FIX, SKILL
from pcbfi import engine


class ContractClassificationTests(unittest.TestCase):
    """Tabla de docs/pcbqa/CONTRACT.md."""

    EMPTY = json.dumps({"violations": [], "unconnected_items": [], "schematic_parity": []}).encode()
    ONE = json.dumps({"violations": [{"type": "clearance"}], "unconnected_items": [], "schematic_parity": []}).encode()
    ERC_ONE = json.dumps({"sheets": [{"path": "/", "violations": [{"type": "pin_to_pin"}]}]}).encode()

    def test_table(self):
        cases = [
            ((0, False, self.EMPTY), ("no_findings", None)),
            ((5, False, self.ONE), ("findings", None)),
            ((5, False, self.ERC_ONE), ("findings", None)),
            ((0, False, None), ("tool_error", "report_missing")),
            ((5, False, None), ("tool_error", "report_missing")),
            ((0, False, b"{no es json"), ("tool_error", "report_invalid")),
            ((0, False, self.ONE), ("tool_error", "report_invalid")),      # 0 con entradas
            ((5, False, self.EMPTY), ("tool_error", "report_invalid")),    # 5 sin entradas
            ((3, False, None), ("tool_error", "input_invalid")),
            ((1, False, self.EMPTY), ("tool_error", "unexpected_exit_code")),
            ((-11, False, None), ("tool_error", "unexpected_exit_code")),
            ((None, True, None), ("tool_error", "timeout")),
        ]
        for args, (result, err) in cases:
            with self.subTest(args=args[:2]):
                c = engine.classify(*args)
                self.assertEqual((c["result"], c["toolError"]), (result, err))

    def test_no_classification_means_approved(self):
        results = {engine.classify(*a)["result"] for a in ((0, False, self.EMPTY), (5, False, self.ONE), (3, False, None))}
        self.assertEqual(results, {"no_findings", "findings", "tool_error"})


class IsolationTests(unittest.TestCase):
    def test_fixed_environment_does_not_inherit_secrets(self):
        os.environ["PCBFI_CANARY_SECRET"] = "no-debe-llegar-al-motor"
        try:
            env = engine._env("/tmp/x")
        finally:
            del os.environ["PCBFI_CANARY_SECRET"]
        self.assertEqual(sorted(env), ["HOME", "LANG", "LC_ALL", "PATH", "TMPDIR"])
        self.assertNotIn("PCBFI_CANARY_SECRET", env)
        self.assertEqual(env["HOME"], "/tmp/x")

    def test_only_allowlisted_subcommands_run(self):
        for ok in (["version"], ["pcb", "drc", "x"], ["sch", "erc", "x"], ["pcb", "export", "gerbers"], ["sch", "export", "netlist"]):
            engine.check_argv(ok)
        for bad in (["jobset", "run", "x.kicad_jobset"], ["pcb", "import", "x"], ["pcb", "render"], ["sch", "export", "python-bom"],
                    ["fp", "upgrade"], ["pcb", "drc", "--save-board", "x"], ["pcb", "drc", "--refill-zones", "x"],
                    ["pcb", "drc", "-D", "A=B", "x"], []):
            with self.subTest(argv=bad):
                with self.assertRaises(ValueError):
                    engine.check_argv(bad)

    def test_fixed_argv_matches_the_contract(self):
        self.assertEqual(engine.DRC_ARGS, ["pcb", "drc", "--format", "json", "--units", "mm", "--severity-error",
                                           "--severity-warning", "--severity-exclusions", "--exit-code-violations"])
        self.assertIn("--severity-exclusions", engine.ERC_ARGS)

    def test_user_file_names_are_validated(self):
        with tempfile.TemporaryDirectory() as d:
            rd = engine.RunDir(str(Path(d) / "run"))
            for bad in ("../x.kicad_pcb", "a b.kicad_sch", "-rf", "x;rm.kicad_sch", ""):
                with self.subTest(name=bad):
                    with self.assertRaises(ValueError):
                        rd.add(DEMO_A / "demo.kicad_pcb", bad)

    def test_no_shell_and_no_code_execution_primitives_in_the_package(self):
        """El paquete no usa shell=True, eval, exec, pickle ni import dinámico."""
        import re
        banned = re.compile(r"shell\s*=\s*True|\beval\(|\bexec\(|\bpickle\b|__import__|os\.system|\bpopen\b|importlib")
        for p in sorted((SKILL / "scripts").rglob("*.py")):
            with self.subTest(file=p.name):
                self.assertIsNone(banned.search(p.read_text(encoding="utf-8")), p)
        src = (SKILL / "scripts" / "pcbfi" / "engine.py").read_text(encoding="utf-8")
        self.assertIn("shell=False", src)
        self.assertIn("stdin=subprocess.DEVNULL", src)

    def test_missing_engine_is_not_executed_never_passed(self):
        r = engine.run_drc(DEMO_A / "demo.kicad_pcb", cli="/no/existe/kicad-cli") if not engine.find_cli() else None
        if r is not None:
            self.assertEqual(r["result"], "not_executed")
        old = (engine.MAC_APP, os.environ.pop("KICAD_CLI", None), os.environ.get("PATH"))
        engine.MAC_APP = "/no/existe"
        os.environ["PATH"] = "/no/existe"
        try:
            self.assertIsNone(engine.find_cli())
            r = engine.run_drc(DEMO_A / "demo.kicad_pcb")
            e = engine.run_erc(DEMO_A / "demo.kicad_sch")
            x = engine.export_board(DEMO_A / "demo.kicad_pcb", ["gerbers"], Path(tempfile.gettempdir()) / "pcbfi-nunca")
        finally:
            engine.MAC_APP = old[0]
            os.environ["PATH"] = old[2]
            if old[1] is not None:
                os.environ["KICAD_CLI"] = old[1]
        for res in (r, e, x):
            self.assertEqual(res["result"], "not_executed")
            self.assertIn("kicad-cli no encontrado", res["notExecutedReason"])
        self.assertFalse((Path(tempfile.gettempdir()) / "pcbfi-nunca" / "board-F_Cu.gtl").exists())

    def test_parity_without_schematic_is_not_executed(self):
        r = engine.run_drc(DEMO_A / "demo.kicad_pcb", parity=True)
        self.assertEqual(r["result"], "not_executed")
        self.assertIn("sin esquemático", r["notExecutedReason"])


@unittest.skipUnless(CLI, ENGINE_REASON)
class RealEngineTests(unittest.TestCase):
    def test_version_is_recorded(self):
        self.assertRegex(engine.engine_version(CLI), r"^\d+\.\d+\.\d+")

    def test_run_record_has_everything_the_contract_asks(self):
        listing = sorted(p.name for p in DEMO_A.iterdir())
        r = engine.run_drc(DEMO_A / "demo.kicad_pcb", DEMO_A / "demo.kicad_pro",
                           schematics=[DEMO_A / "demo.kicad_sch", DEMO_A / "led.kicad_sch"], parity=True)
        self.assertEqual(sorted(p.name for p in DEMO_A.iterdir()), listing)  # nada escrito junto a la fixture
        self.assertEqual((r["result"], r["toolError"], r["checkType"]), ("findings", None, "pcb_drc"))
        eng = r["engine"]
        self.assertEqual((eng["name"], eng["exitCode"], eng["timedOut"]), ("kicad-cli", 5, False))
        self.assertEqual(eng["argv"], ["kicad-cli", *engine.DRC_ARGS, "--schematic-parity", "--output", "drc.json", "board.kicad_pcb"])
        self.assertGreater(eng["durationMs"], 0)
        names = [i["name"] for i in r["inputs"]]
        self.assertEqual(names, ["board.kicad_pcb", "board.kicad_pro", "board.kicad_sch", "led.kicad_sch"])  # nombres fijos
        import hashlib
        self.assertEqual(r["inputs"][0]["sha256"], hashlib.sha256((DEMO_A / "demo.kicad_pcb").read_bytes()).hexdigest())
        self.assertEqual(r["report"]["sha256"], hashlib.sha256(r["reportBytes"]).hexdigest())
        self.assertEqual(json.loads(r["reportBytes"])["source"], "board.kicad_pcb")
        self.assertNotIn(str(Path.home()), json.dumps({k: v for k, v in r.items() if k != "reportBytes"}))

    def test_timeout_is_tool_error(self):
        r = engine.run_drc(DEMO_A / "demo.kicad_pcb", timeout=0.001)
        self.assertEqual((r["result"], r["toolError"]), ("tool_error", "timeout"))
        self.assertTrue(r["engine"]["timedOut"])
        self.assertIsNone(r["engine"]["exitCode"])

    def test_invalid_board_is_tool_error_input_invalid(self):
        r = engine.run_drc(FIX / "invalid" / "truncated.kicad_pcb")
        self.assertEqual((r["result"], r["toolError"], r["engine"]["exitCode"]), ("tool_error", "input_invalid", 3))
        self.assertIsNone(r["report"])
        self.assertTrue(r["stderr"])  # el motivo del motor queda registrado

    def test_parity_really_runs_on_the_renamed_copy(self):
        d = CASES / "parity-value"
        with_parity = engine.run_drc(d / "demo.kicad_pcb", d / "demo.kicad_pro",
                                     schematics=[d / "demo.kicad_sch", d / "led.kicad_sch"], parity=True)
        without = engine.run_drc(d / "demo.kicad_pcb", d / "demo.kicad_pro",
                                 schematics=[d / "demo.kicad_sch", d / "led.kicad_sch"], parity=False)
        self.assertEqual(len(with_parity["reportJson"]["schematic_parity"]), 1)
        self.assertEqual(without["reportJson"]["schematic_parity"], [])
        self.assertEqual(without["result"], "no_findings")  # sin pedir paridad, la discrepancia no se ve

    def test_erc_on_hierarchical_schematic(self):
        r = engine.run_erc(DEMO_B / "demo.kicad_sch", [DEMO_B / "led.kicad_sch"], DEMO_B / "demo.kicad_pro")
        self.assertEqual((r["result"], r["checkType"], r["engine"]["exitCode"]), ("no_findings", "sch_erc", 0))
        self.assertEqual([s["path"] for s in r["reportJson"]["sheets"]], ["/", "/LED/"])

    def test_engine_report_truncation_is_flagged(self):
        """300 pistas sueltas por construcción; el motor lista 199 y 499: el intérprete lo advierte."""
        from pcbfi import reports, stress
        from pcbfi.common import Missing
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "sintetica.kicad_pcb"
            p.write_text(stress.synthetic_board(300, 300), encoding="utf-8")
            r = engine.run_drc(p)
        i = reports.interpret_drc(r["reportJson"], Missing(), parity_requested=False)
        self.assertEqual(i["summary"]["byRuleCode"]["track_dangling"], 199)
        self.assertEqual(i["sections"]["unconnected_items"]["count"], 499)
        self.assertEqual(sorted((s["section"], s["ruleCode"]) for s in i["truncation"]["suspected"]),
                         [("unconnected_items", None), ("violations", "lib_footprint_issues"), ("violations", "track_dangling")])

    def test_format_upgrade_is_not_byte_reproducible_but_semantically_identical(self):
        """`pcb upgrade` genera UUID aleatorios para campos nuevos: el hash cambia, el diseño no."""
        import shutil
        from pcbfi import diff, kicad_pcb
        from pcbfi.common import Missing
        texts = []
        for _ in range(2):
            with tempfile.TemporaryDirectory() as d:
                shutil.copyfile(DEMO_A / "demo.kicad_pcb", Path(d) / "demo.kicad_pcb")
                r = engine._run(CLI, ["pcb", "upgrade", "--force", "demo.kicad_pcb"], d, d, 120)
                self.assertEqual(r["exitCode"], 0)
                texts.append((Path(d) / "demo.kicad_pcb").read_text(encoding="utf-8"))
        self.assertNotEqual(texts[0], texts[1])
        a, b = (kicad_pcb.interpret(t, Missing()) for t in texts)
        self.assertTrue(diff.board_diff(a, b)["identical"])
        frozen = kicad_pcb.interpret((FIX / "kicad" / "demo-led-v10" / "A" / "demo.kicad_pcb").read_text(encoding="utf-8"), Missing())
        self.assertTrue(diff.board_diff(frozen, a)["identical"])
        self.assertEqual(sorted(a["footprints"][0]["properties"]), ["Datasheet", "Description"])  # los campos que agrega KiCad 10

    def test_stored_evidence_is_reproducible(self):
        """Vuelve a ejecutar los 23 casos y compara con evidence/INDEX.json (resultado, códigos, huellas, hashes)."""
        p = subprocess.run([sys.executable, "-I", "-B", str(FIX / "tools" / "run_evidence.py"), "--check"],
                           capture_output=True, timeout=600, check=False)
        out = json.loads(p.stdout.decode("utf-8"))
        self.assertEqual(out["differences"], [], out)
        self.assertEqual((p.returncode, out["checked"], out["comparisons"]), (0, 23, 10))

    def test_stored_reports_are_byte_exact(self):
        import hashlib
        index = json.loads((EVID / "INDEX.json").read_text(encoding="utf-8"))
        for case in index["cases"]:
            rec = json.loads((EVID / case / "record.json").read_text(encoding="utf-8"))
            with self.subTest(case=case):
                if rec["report"] is None:
                    self.assertFalse((EVID / case / "report.json").exists())
                    self.assertEqual(rec["result"], "tool_error")
                else:
                    self.assertEqual(hashlib.sha256((EVID / case / "report.json").read_bytes()).hexdigest(), rec["report"]["sha256"])
                self.assertNotIn("/Users/", json.dumps(rec))


if __name__ == "__main__":
    unittest.main()
