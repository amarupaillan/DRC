"""Edición aprobada: solo sobre una copia, con diff semántico y geométrico, y sin tocar el original."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from support import CLI, DEMO_A, DEMO_B, ENGINE_REASON, LED_A_SEGMENT, Missing, SCHEMA, cli
from pcbfi import diff, edit, kicad_pcb
from pcbfi.jsonschema_lite import validate

BOARD = DEMO_A / "demo.kicad_pcb"
PRO = DEMO_A / "demo.kicad_pro"
FIX_WIDTH = [{"op": "set_track_width", "uuid": LED_A_SEGMENT, "width": 0.25}]
CITES = [{"report": "evidence/demo-led-A-drc/report.json", "pointer": "/violations/0", "ruleCode": "track_width"}]


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def approved(ops, board=BOARD, who="persona de prueba"):
    plan = edit.propose(board, ops, "prueba", CITES)
    plan["approval"] = {"approvedBy": who, "approvedAt": "2026-12-06T00:00:00-03:00", "planHash": plan["planHashToApprove"]}
    return plan


def full(text):
    return kicad_pcb.interpret(text, Missing())


class RefusalTests(unittest.TestCase):
    def refuse(self, plan, code, board=BOARD, out=None):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(edit.EditRefused) as cm:
                edit.apply(plan, board, Path(out or d) / "out", run_engine=False)
            self.assertEqual(cm.exception.code, code)
            self.assertFalse((Path(out or d) / "out").exists())  # un rechazo no escribe nada

    def test_plan_without_approval_is_refused(self):
        plan = edit.propose(BOARD, FIX_WIDTH, "prueba", CITES)
        self.assertIsNone(plan["approval"])
        self.assertTrue(plan["requiresHumanApproval"])
        self.refuse(plan, "not_approved")
        for bad in ({}, {"approvedBy": "", "approvedAt": "x", "planHash": plan["planHashToApprove"]},
                    {"approvedBy": "alguien", "planHash": plan["planHashToApprove"]}):
            plan["approval"] = bad
            self.refuse(plan, "not_approved")

    def test_approval_of_another_plan_is_refused(self):
        plan = approved(FIX_WIDTH)
        plan["operations"] = [{"op": "set_track_width", "uuid": LED_A_SEGMENT, "width": 0.3}]  # cambiado tras aprobar
        self.refuse(plan, "approval_mismatch")

    def test_plan_for_another_board_is_refused(self):
        self.refuse(approved(FIX_WIDTH), "original_changed", board=DEMO_B / "demo.kicad_pcb")

    def test_rule_changes_are_forbidden(self):
        for op in ({"op": "set_rule", "name": "min_track_width", "value": 0.1},
                   {"op": "add_exclusion", "marker": "track_width|…"},
                   {"op": "set_severity", "rule": "track_width", "severity": "ignore"},
                   {"op": "edit_dru", "text": "(rule x)"},
                   {"op": "set_netclass_clearance", "class": "Default", "value": 0.1}):
            with self.subTest(op=op["op"]):
                with self.assertRaises(edit.EditRefused) as cm:
                    edit.propose(BOARD, [op], "haz que pase", [])
                self.assertEqual(cm.exception.code, "rule_change_forbidden")

    def test_unknown_operations_and_bad_arguments(self):
        for ops, code in (([{"op": "delete_footprint", "reference": "D1"}], "operation_not_allowed"),
                          ([], "empty_plan"),
                          ([{"op": "set_track_width", "uuid": LED_A_SEGMENT, "width": 0}], "bad_argument"),
                          ([{"op": "set_track_width", "uuid": LED_A_SEGMENT, "width": "ancho"}], "bad_argument"),
                          ([{"op": "move_footprint", "reference": "R1", "dx": 5000, "dy": 0}], "bad_argument")):
            with self.subTest(ops=ops):
                with self.assertRaises(edit.EditRefused) as cm:
                    edit.propose(BOARD, ops, "x", [])
                self.assertEqual(cm.exception.code, code)

    def test_missing_targets_and_overlaps(self):
        self.refuse(approved([{"op": "set_track_width", "uuid": "no-existe", "width": 0.25}]), "target_not_found")
        self.refuse(approved([{"op": "move_footprint", "reference": "R99", "dx": 1, "dy": 0}]), "target_not_found")
        self.refuse(approved(FIX_WIDTH + FIX_WIDTH), "overlapping_edits")

    def test_output_folder_cannot_be_the_original_folder(self):
        with tempfile.TemporaryDirectory() as d:
            src = Path(d) / "demo.kicad_pcb"
            src.write_bytes(BOARD.read_bytes())
            before = sha(src)
            with self.assertRaises(edit.EditRefused) as cm:
                edit.apply(approved(FIX_WIDTH, board=src), src, Path(d), run_engine=False)
            self.assertEqual(cm.exception.code, "would_overwrite_original")
            self.assertEqual(sha(src), before)

    def test_cli_refuses_without_approval_with_exit_code_3(self):
        with tempfile.TemporaryDirectory() as d:
            ops = Path(d) / "ops.json"
            ops.write_text(json.dumps(FIX_WIDTH), encoding="utf-8")
            code, out, _ = cli("edit", "propose", "--board", str(BOARD), "--ops", str(ops), "--reason", "x", "--out", str(Path(d) / "plan.json"))
            self.assertEqual(code, 0)
            code, out, _ = cli("edit", "apply", "--plan", str(Path(d) / "plan.json"), "--board", str(BOARD),
                               "--out-dir", str(Path(d) / "out"), "--no-engine")
            self.assertEqual(code, 3)
            self.assertEqual(json.loads(out)["code"], "not_approved")
            self.assertFalse((Path(d) / "out").exists())


class ApplyTests(unittest.TestCase):
    def test_plan_validates_against_schema(self):
        schema = json.loads((SCHEMA / "edit-plan.v1.schema.json").read_text(encoding="utf-8"))
        self.assertEqual(validate(edit.propose(BOARD, FIX_WIDTH, "prueba", CITES), schema), [])
        self.assertEqual(validate(approved(FIX_WIDTH), schema), [])
        bad = approved(FIX_WIDTH)
        bad["operations"][0]["op"] = "relax_rule"
        self.assertTrue(validate(bad, schema))

    def test_width_fix_changes_four_characters_and_equals_fixture_b(self):
        before = sha(BOARD)
        with tempfile.TemporaryDirectory() as d:
            rep = edit.apply(approved(FIX_WIDTH), BOARD, Path(d) / "out", project=PRO, run_engine=False)
            copy = Path(d) / "out" / "demo.kicad_pcb"
            self.assertEqual(copy.read_bytes(), (DEMO_B / "demo.kicad_pcb").read_bytes())
            self.assertTrue((Path(d) / "out" / "edit-report.json").exists())
            self.assertEqual((Path(d) / "out" / "demo.kicad_pro").read_bytes(), PRO.read_bytes())
        self.assertEqual(sha(BOARD), before)
        self.assertEqual(rep["original"], {"name": "demo.kicad_pcb", "sha256Before": before, "sha256After": before, "unchanged": True})
        self.assertEqual(rep["textEdits"], [{"start": rep["textEdits"][0]["start"], "end": rep["textEdits"][0]["start"] + 4,
                                             "before": "0.15", "after": "0.25", "op": "op0"}])
        self.assertEqual((rep["charsReplaced"], rep["charsWritten"]), (4, 4))
        self.assertTrue(rep["rulesHash"]["unchanged"])
        self.assertEqual(rep["drc"]["copy"]["result"], "not_executed")  # sin motor no se afirma nada
        self.assertNotIn("comparison", rep)
        self.assertIn("requiere otra aprobación humana", rep["requiresHumanDecision"])

    def test_diff_is_geometric_only_for_a_width_change(self):
        with tempfile.TemporaryDirectory() as d:
            rep = edit.apply(approved(FIX_WIDTH), BOARD, Path(d) / "out", run_engine=False)
        sem, geo = rep["diff"]["semantic"], rep["diff"]["geometric"]
        self.assertFalse(rep["diff"]["identical"])
        self.assertFalse(any(sem.values()))
        self.assertEqual(geo["tracksChanged"], [{"uuid": LED_A_SEGMENT, "net": "/LED/LED_A", "width": {"from": 0.15, "to": 0.25}}])
        self.assertEqual(geo["footprintsMoved"], [])

    def test_move_footprint_and_track_and_change_value(self):
        ops = [{"op": "move_footprint", "reference": "R1", "dx": 1.5, "dy": -0.25},
               {"op": "move_track", "uuid": LED_A_SEGMENT, "dx": 0, "dy": 0.5},
               {"op": "set_footprint_value", "reference": "D1", "value": 'LED "verde"'}]
        with tempfile.TemporaryDirectory() as d:
            rep = edit.apply(approved(ops), BOARD, Path(d) / "out", run_engine=False)
            new = full((Path(d) / "out" / "demo.kicad_pcb").read_text(encoding="utf-8"))
        geo, sem = rep["diff"]["geometric"], rep["diff"]["semantic"]
        self.assertEqual(geo["footprintsMoved"], [{"footprint": "R1", "dx": 1.5, "dy": -0.25, "dRot": 0.0, "distance": 1.520691}])
        (t,) = geo["tracksChanged"]
        self.assertEqual((t["start"]["dy"], t["end"]["dy"], t["start"]["dx"]), (0.5, 0.5, 0.0))
        self.assertEqual(sem["footprintsChanged"], [{"footprint": "D1", "fields": {"value": {"from": "LED_rojo", "to": 'LED "verde"'}}}])
        fps = {f["reference"]: f for f in new["footprints"]}
        self.assertEqual(fps["R1"]["at"], {"x": 121.5, "y": 59.75})
        self.assertEqual(fps["D1"]["value"], 'LED "verde"')  # comillas escapadas y releídas
        self.assertEqual(new["counts"], full(BOARD.read_text(encoding="utf-8"))["counts"])

    def test_everything_outside_the_edit_is_byte_identical(self):
        with tempfile.TemporaryDirectory() as d:
            rep = edit.apply(approved(FIX_WIDTH), BOARD, Path(d) / "out", run_engine=False)
            new = (Path(d) / "out" / "demo.kicad_pcb").read_text(encoding="utf-8")
        old = BOARD.read_text(encoding="utf-8")
        s, e = rep["textEdits"][0]["start"], rep["textEdits"][0]["end"]
        self.assertEqual(old[:s], new[:s])
        self.assertEqual(old[e:], new[e:])

    def test_identical_boards_have_empty_diff(self):
        a = full(BOARD.read_text(encoding="utf-8"))
        self.assertTrue(diff.board_diff(a, a)["identical"])

    def test_diff_between_fixture_a_and_parity_case(self):
        from support import CASES
        b = full((DEMO_B / "demo.kicad_pcb").read_text(encoding="utf-8"))
        unconnected = full((CASES / "unconnected" / "demo.kicad_pcb").read_text(encoding="utf-8"))
        d = diff.board_diff(b, unconnected)
        self.assertEqual(d["geometric"]["tracksRemoved"], [LED_A_SEGMENT])
        self.assertEqual(d["semantic"]["countsDelta"], {"segments": -1})
        self.assertEqual(d["geometric"]["trackLengthDeltaByNet"], {"/LED/LED_A": -8.4})

    def test_kicad5_legacy_syntax_can_be_edited(self):
        from support import FIX
        board = FIX / "kicad" / "legacy-v5" / "legacy.kicad_pcb"
        ops = [{"op": "set_track_width", "uuid": "5F000002", "width": 0.3},
               {"op": "set_footprint_value", "reference": "R1", "value": "1k2"},
               {"op": "move_footprint", "reference": "R1", "dx": -1, "dy": 0}]
        with tempfile.TemporaryDirectory() as d:
            rep = edit.apply(approved(ops, board=board), board, Path(d) / "out", run_engine=False)
            new = full((Path(d) / "out" / "legacy.kicad_pcb").read_text(encoding="utf-8"))
        self.assertEqual(new["tracks"][0]["width"], 0.3)
        self.assertEqual((new["footprints"][0]["value"], new["footprints"][0]["at"]), ("1k2", {"x": 109.0, "y": 60.0}))
        self.assertTrue(rep["original"]["unchanged"])
        self.assertEqual(len(rep["textEdits"]), 4)  # ancho, valor y las dos coordenadas de la huella

    def test_kicad10_format_can_be_edited_too(self):
        from support import FIX
        board = FIX / "kicad" / "demo-led-v10" / "A" / "demo.kicad_pcb"
        with tempfile.TemporaryDirectory() as d:
            rep = edit.apply(approved(FIX_WIDTH, board=board), board, Path(d) / "out", run_engine=False)
        self.assertEqual(rep["textEdits"][0]["before"], "0.15")
        self.assertEqual(rep["diff"]["geometric"]["tracksChanged"][0]["width"], {"from": 0.15, "to": 0.25})


@unittest.skipUnless(CLI, ENGINE_REASON)
class ApplyWithEngineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.before = sha(BOARD)
        cls.listing = sorted(p.name for p in DEMO_A.iterdir())
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = Path(cls.tmp.name) / "out"
        cls.rep = edit.apply(approved(FIX_WIDTH), BOARD, cls.out, project=PRO)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_original_and_its_folder_are_untouched(self):
        self.assertTrue(self.rep["validationComplete"])
        for side in ("original", "copy"):
            report = self.rep["drc"][side]["report"]
            self.assertEqual(sha(self.out / report["name"]), report["sha256"])
        self.assertEqual(sha(BOARD), self.before)
        self.assertTrue(self.rep["original"]["unchanged"])
        self.assertEqual(sorted(p.name for p in DEMO_A.iterdir()), self.listing)  # el motor no dejó .kicad_prl

    def test_drc_before_and_after_with_the_same_rules(self):
        drc = self.rep["drc"]
        self.assertEqual((drc["original"]["result"], drc["original"]["summary"]["byRuleCode"]), ("findings", {"track_width": 1}))
        self.assertEqual((drc["copy"]["result"], drc["copy"]["summary"]["total"]), ("no_findings", 0))
        self.assertEqual(drc["original"]["rulesHash"], drc["copy"]["rulesHash"])
        self.assertEqual(drc["copy"]["engine"]["version"], "10.0.8")
        c = self.rep["comparison"]
        self.assertTrue(c["comparable"])
        self.assertEqual(c["counts"], {"resolved": 1})  # y ningún `new`

    def test_reexport_is_revalidated_and_only_copper_changes(self):
        rx = self.rep["reexport"]
        self.assertEqual(rx["result"], "exported")
        self.assertEqual(rx["revalidation"]["invalid"], [])
        self.assertEqual(rx["revalidation"]["gerberLayers"], 11)
        self.assertEqual(rx["revalidation"]["missing"], [])
        fd = rx["fabricationDiff"]
        self.assertEqual([c["file"] for c in fd["changed"]], ["board-F_Cu.gtl", "board-job.gbrjob"])
        self.assertEqual(fd["changed"][0]["aperturesRemoved"], ["C,0.150000"])
        self.assertEqual(fd["changed"][1]["designRulesBefore"][0]["MinLineWidth"], 0.15)
        self.assertEqual(fd["changed"][1]["designRulesAfter"][0]["MinLineWidth"], 0.25)
        self.assertEqual(len(fd["unchanged"]), 13)
        self.assertTrue((self.out / "fab" / "board-F_Cu.gtl").exists())

    def test_edited_legacy_and_kicad10_copies_still_load_in_the_engine(self):
        from support import FIX
        for board, ops in ((FIX / "kicad" / "legacy-v5" / "legacy.kicad_pcb",
                            [{"op": "set_footprint_value", "reference": "R1", "value": "1k2"}]),
                           (FIX / "kicad" / "demo-led-v10" / "A" / "demo.kicad_pcb", FIX_WIDTH)):
            with self.subTest(board=board.parent.name):
                with tempfile.TemporaryDirectory() as d:
                    rep = edit.apply(approved(ops, board=board), board, Path(d) / "out", reexport=False)
                self.assertIn(rep["drc"]["copy"]["result"], ("findings", "no_findings"))  # el motor leyó la copia
                self.assertTrue(rep["original"]["unchanged"])

    def test_edit_that_introduces_a_violation_is_reported_as_new(self):
        """Separar la pista LED_A de sus pads no resuelve nada: el motor debe mostrar hallazgos nuevos."""
        ops = [{"op": "move_track", "uuid": LED_A_SEGMENT, "dx": 0, "dy": 6.2}]
        with tempfile.TemporaryDirectory() as d:
            rep = edit.apply(approved(ops), BOARD, Path(d) / "out", project=PRO, reexport=False)
        self.assertTrue(rep["original"]["unchanged"])
        self.assertEqual(rep["drc"]["copy"]["result"], "findings")
        self.assertGreaterEqual(rep["comparison"]["counts"].get("new", 0), 1)
        self.assertNotIn("resolved", rep["comparison"]["counts"])  # la pista sigue midiendo 0,15 mm
        self.assertEqual(rep["comparison"]["counts"].get("moved"), 1)


if __name__ == "__main__":
    unittest.main()
