"""Regresiones verificadas desde la CLI y sobre copias temporales de fixtures."""
import json
import tempfile
import unittest
from pathlib import Path

from support import CLI, DEMO_A, DEMO_B, ENGINE_REASON, EVID, FIX, cli, interp
from pcbfi import engine, simulate


class WorkflowTests(unittest.TestCase):
    def test_existing_edit_destination_is_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "revision"
            out.mkdir()
            marker = out / "demo.kicad_pcb"
            marker.write_bytes(b"revision previa")
            rc, stdout, _ = cli("edit", "apply", "--plan", str(EVID / "edit-demo-led-A/plan-approved.json"),
                                "--board", str(DEMO_A / marker.name), "--out-dir", str(out))
            self.assertEqual((rc, json.loads(stdout)["code"]), (3, "output_exists"))
            self.assertEqual(marker.read_bytes(), b"revision previa")

    def test_engine_error_record_is_comparable_as_incomplete(self):
        rc, stdout, _ = cli("compare", str(EVID / "demo-led-A-drc/record.json"),
                            str(EVID / "invalid-truncated-drc/record.json"))
        self.assertEqual((rc, json.loads(stdout)["reason"]), (0, "run_not_completed"))

    def test_parity_needs_matching_scope(self):
        rc, stdout, _ = cli("compare", str(EVID / "demo-led-parity-value-drc/record.json"),
                            str(EVID / "demo-led-B-drc-no-parity/record.json"))
        self.assertEqual((rc, json.loads(stdout)["reason"]), (0, "parity_scope_differs"))

    def test_partial_engine_report_is_invalid(self):
        for doc in ({}, [], {"violations": []}, {"sheets": [{"path": "/"}]}):
            self.assertEqual(engine.classify(0, False, json.dumps(doc).encode())["toolError"], "report_invalid")

    def test_same_basename_in_two_revisions_is_kept_separate(self):
        paths = [d / name for d in (DEMO_A, DEMO_B) for name in ("demo.kicad_pcb", "demo.kicad_pro")]
        result = interp(*paths)
        self.assertEqual(len(result["projects"]), 2)
        self.assertEqual({p["container"] for p in result["projects"]}, {"A", "B"})

    def test_units_and_nonphysical_inputs_are_rejected(self):
        for field, value in (("unit", "kohm"), ("nominal", 0), ("nominal", -1)):
            model = json.loads((FIX / "sim/divider-load.model.json").read_text())
            model["parameters"]["R1"][field] = value
            self.assertEqual(simulate.run(model)["result"], "not_executed")

    @unittest.skipUnless(CLI, ENGINE_REASON)
    def test_missing_child_prevents_partial_erc(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "erc"
            rc, _, _ = cli("engine", "erc", "--sch", str(DEMO_A / "demo.kicad_sch"), "--out", str(out))
            record = json.loads((out / "erc-record.json").read_text())
            self.assertEqual((rc, record["result"], record["toolError"]), (2, "tool_error", "input_invalid"))
            self.assertFalse((out / "erc.json").exists())

    @unittest.skipUnless(CLI, ENGINE_REASON)
    def test_reexport_includes_declared_internal_copper(self):
        with tempfile.TemporaryDirectory() as tmp:
            board = Path(tmp) / "four.kicad_pcb"
            text = (DEMO_A / "demo.kicad_pcb").read_text().replace('(31 "B.Cu" signal)',
                '(1 "In1.Cu" signal) (2 "In2.Cu" signal) (31 "B.Cu" signal)')
            board.write_text(text)
            out = Path(tmp) / "fab"
            result = engine.export_board(board, ["gerbers"], out)
            self.assertEqual(result["result"], "exported")
            functions = [p.read_text() for p in out.iterdir() if p.suffix != ".gbrjob"]
            for layer in ("L2,Inr", "L3,Inr"):
                self.assertTrue(any("FileFunction,Copper," + layer in f for f in functions))
