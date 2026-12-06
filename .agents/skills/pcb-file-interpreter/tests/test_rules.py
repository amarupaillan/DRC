"""Reglas: proyecto, reglas personalizadas, mismo nombre base y rulesHash del contrato."""
import json
import unittest

from support import CASES, DEMO_A, DEMO_B, FIX, Missing, evidence, file_of, interp
from pcbfi import kicad_rules

SN = FIX / "rules" / "same-name"
KC = FIX / "kicad" / "knowledge-copy" / "pcb"


def dru(name):
    return kicad_rules.interpret_dru((SN / name / "placa.kicad_dru").read_text(encoding="utf-8"), Missing())


def rules_hash(board, pro=None, rules=None):
    return kicad_rules.rules_hash(pro.read_text(encoding="utf-8") if pro else None,
                                  rules.read_bytes() if rules else None, board.read_text(encoding="utf-8"))[0]


class ProjectRulesTests(unittest.TestCase):
    def test_design_rules_severities_and_classes(self):
        d = file_of(interp(DEMO_A), "demo.kicad_pro")["data"]
        self.assertEqual(d["designRules"]["min_track_width"], 0.2)
        self.assertEqual(d["designRules"]["min_clearance"], 0.2)
        self.assertEqual(d["ruleSeverities"], {"lib_footprint_issues": "ignore", "lib_footprint_mismatch": "ignore"})
        self.assertEqual(d["ercRuleSeverities"], {"footprint_link_issues": "ignore", "lib_symbol_issues": "ignore"})
        self.assertEqual(d["netClasses"][0]["track_width"], 0.25)
        self.assertEqual(d["drcExclusionCount"], 0)

    def test_marker_exclusion_is_parsed_with_position_and_comment(self):
        d = file_of(interp(CASES / "marker-exclusion"), "demo.kicad_pro")["data"]
        self.assertEqual(d["drcExclusionCount"], 1)
        (ex,) = d["drcExclusionsParsed"]
        self.assertEqual(ex["ruleCode"], "track_width")
        self.assertEqual(ex["positionMm"], {"x": 125.0, "y": 60.0})
        self.assertEqual(ex["items"], ["63748888-a766-50dd-a764-d8ab5eccccb2"])  # el uuid nulo no es un objeto
        self.assertIn("caso de prueba", ex["comment"])

    def test_project_without_design_settings_reports_absence(self):
        m = Missing()
        d = kicad_rules.interpret_pro('{"meta": {"version": 1}}', m)
        self.assertIsNone(d["designRules"])
        self.assertIsNone(d["drcExclusionCount"])  # ausente no es cero
        fields = [x["field"] for x in m.to_list()]
        self.assertIn("designRules", fields)
        self.assertIn("drcExclusions", fields)
        self.assertIn("netClasses", fields)

    def test_invalid_project_json_is_invalid_not_empty(self):
        f = file_of(interp(FIX / "invalid" / "bad-json.kicad_pro"), "bad-json.kicad_pro")
        self.assertEqual((f["status"], f["error"]["code"]), ("invalid", "json_invalid"))
        self.assertIsNone(f["data"])

    def test_netclass_patterns_from_knowledge_fixture(self):
        d = file_of(interp(KC / "clase"), "placa.kicad_pro")["data"]
        self.assertEqual(d["netClassPatterns"], [{"pattern": "SIG_B", "netclass": "SEPARADA"}])
        self.assertEqual([c["name"] for c in d["netClasses"]], ["Default", "SEPARADA"])


class CustomRulesTests(unittest.TestCase):
    def test_rule_fields_and_units(self):
        d = kicad_rules.interpret_dru((KC / "regla" / "placa.kicad_dru").read_text(encoding="utf-8"), Missing())
        (r,) = d["rules"]
        self.assertEqual(r["name"], "Separacion entre SIG_A y SIG_B")
        self.assertEqual(r["condition"], "A.NetName == 'SIG_A' && B.NetName == 'SIG_B'")
        self.assertIsNone(r["severity"])
        self.assertEqual(r["constraints"], [{"type": "clearance", "min": {"raw": "0.8mm", "value": 0.8, "unit": "mm", "mm": 0.8}}])
        self.assertEqual(d["version"], {"fileFormat": "1"})
        self.assertEqual(d["sameBaseNameGroups"], [])

    def test_exclusion_severity_is_visible(self):
        d = kicad_rules.interpret_dru((KC / "exclusion" / "placa.kicad_dru").read_text(encoding="utf-8"), Missing())
        self.assertEqual(d["rules"][0]["severity"], "exclusion")

    def test_unit_conversion_only_when_declared(self):
        self.assertEqual(kicad_rules.parse_value("8mil")["mm"], 0.2032)
        self.assertEqual(kicad_rules.parse_value("0.1in")["mm"], 2.54)
        v = kicad_rules.parse_value("0.8")
        self.assertEqual((v["value"], v["unit"], v["mm"]), (0.8, None, None))
        self.assertIsNone(kicad_rules.parse_value("A.Width * 2")["value"])

    def test_value_without_unit_is_reported_missing_and_engine_agrees_it_is_not_mm(self):
        m = Missing()
        kicad_rules.interpret_dru((SN / "no-unit" / "placa.kicad_dru").read_text(encoding="utf-8"), m)
        self.assertEqual([x["field"] for x in m.to_list()], ["rules[0].clearance.min.unit"])
        # Evidencia real: con «0.8» sin unidad, kicad-cli 10.0.8 no reporta la separación de 0,50 mm,
        # mientras que con «0.8mm» sí. Asumir milímetros habría sido falso.
        self.assertEqual(evidence("same-name-no-unit-drc")["result"], "no_findings")
        self.assertEqual(evidence("knowledge-rule-A-drc")["interpretation"]["summary"]["byRuleCode"], {"clearance": 1})

    def test_same_exact_name_groups_and_shadowing(self):
        for variant, governing_value in (("last-0.3", "0.3mm"), ("last-0.8", "0.8mm")):
            with self.subTest(variant=variant):
                d = dru(variant)
                (g,) = d["sameBaseNameGroups"]
                self.assertTrue(g["exactDuplicateName"])
                self.assertEqual(g["ruleIndexes"], [0, 1])
                (sh,) = g["shadowing"]
                self.assertEqual((sh["governing"], sh["shadowed"], sh["constraintTypes"]), (1, 0, ["clearance"]))
                self.assertEqual(d["rules"][sh["governing"]]["constraints"][0]["min"]["raw"], governing_value)

    def test_engine_confirms_last_rule_governs(self):
        """A/B real: los mismos dos pads (0,50 mm) y las mismas dos reglas en distinto orden."""
        self.assertEqual(evidence("same-name-last-0.3-drc")["result"], "no_findings")
        r = evidence("same-name-last-0.8-drc")
        self.assertEqual(r["result"], "findings")
        self.assertEqual(r["interpretation"]["summary"]["byRuleCode"], {"clearance": 1})
        self.assertNotEqual(evidence("same-name-last-0.3-drc")["rulesHash"], r["rulesHash"])

    def test_same_base_name_with_different_conditions_is_not_decided_statically(self):
        d = dru("base-name-overlap")
        (g,) = d["sameBaseNameGroups"]
        self.assertFalse(g["exactDuplicateName"])
        self.assertEqual(g["names"], ["Separacion", "Separación (copia)"])
        self.assertEqual(g["baseName"], "separacion")
        self.assertEqual(g["shadowing"], [])
        self.assertIn("no se decide estáticamente", g["note"])
        # El motor sí lo decide: gobierna la regla posterior (0,3 mm) y no hay hallazgo.
        self.assertEqual(evidence("same-name-base-overlap-drc")["result"], "no_findings")

    def test_base_name_normalization(self):
        for name in ("Separación (copia)", "separacion (2)", "SEPARACION_copy", "Separacion  ", "separacion-v2", "Separacion [3]"):
            with self.subTest(name=name):
                self.assertEqual(kicad_rules.base_name(name), "separacion")
        self.assertNotEqual(kicad_rules.base_name("Separacion HV"), kicad_rules.base_name("Separacion"))

    def test_malformed_rules_file(self):
        f = file_of(interp(SN / "last-0.3"), "placa.kicad_dru")
        self.assertEqual(f["status"], "parsed")
        from pcbfi import interpret as it
        bad = it.interpret_source(it.Source("x.kicad_dru", ".", b'(version 1)\n(rule "a" (constraint clearance (min 1mm))'))
        self.assertEqual(bad["status"], "invalid")
        self.assertEqual(bad["error"]["code"], "sexpr_unbalanced")


class RulesHashTests(unittest.TestCase):
    def test_same_rules_same_hash_between_a_and_b(self):
        a = rules_hash(DEMO_A / "demo.kicad_pcb", DEMO_A / "demo.kicad_pro")
        b = rules_hash(DEMO_B / "demo.kicad_pcb", DEMO_B / "demo.kicad_pro")
        self.assertEqual(a, b)
        self.assertRegex(a, "^[0-9a-f]{64}$")

    def test_marker_exclusions_stay_outside_the_hash(self):
        a = rules_hash(DEMO_A / "demo.kicad_pcb", DEMO_A / "demo.kicad_pro")
        e = rules_hash(CASES / "marker-exclusion" / "demo.kicad_pcb", CASES / "marker-exclusion" / "demo.kicad_pro")
        self.assertEqual(a, e)

    def test_any_rule_change_changes_the_hash(self):
        base = rules_hash(DEMO_A / "demo.kicad_pcb", DEMO_A / "demo.kicad_pro")
        pro = json.loads((DEMO_A / "demo.kicad_pro").read_text(encoding="utf-8"))
        board = (DEMO_A / "demo.kicad_pcb").read_text(encoding="utf-8")
        relaxed = json.loads(json.dumps(pro))
        relaxed["board"]["design_settings"]["rules"]["min_track_width"] = 0.1
        ignored = json.loads(json.dumps(pro))
        ignored["board"]["design_settings"]["rule_severities"]["track_width"] = "ignore"
        klass = json.loads(json.dumps(pro))
        klass["net_settings"]["classes"][0]["clearance"] = 0.1
        for label, doc in (("relajar mínimo", relaxed), ("ignorar regla", ignored), ("clase de red", klass)):
            with self.subTest(change=label):
                self.assertNotEqual(kicad_rules.rules_hash(json.dumps(doc), None, board)[0], base)
        self.assertNotEqual(kicad_rules.rules_hash(json.dumps(pro), b"(version 1)\n", board)[0], base)
        self.assertNotEqual(kicad_rules.rules_hash(json.dumps(pro), None, board.replace("(pad_to_mask_clearance 0)",
                                                                                         "(pad_to_mask_clearance 0.05)"))[0], base)

    def test_non_rule_project_noise_does_not_change_the_hash(self):
        pro = json.loads((DEMO_A / "demo.kicad_pro").read_text(encoding="utf-8"))
        board = (DEMO_A / "demo.kicad_pcb").read_text(encoding="utf-8")
        base = kicad_rules.rules_hash(json.dumps(pro), None, board)[0]
        pro["sheets"].append(["x", "y"])
        pro["cvpcb"] = {"equivalence_files": []}
        self.assertEqual(kicad_rules.rules_hash(json.dumps(pro, indent=7), None, board)[0], base)

    def test_null_when_no_rules_attached(self):
        h, detail = kicad_rules.rules_hash(None, None, (DEMO_A / "demo.kicad_pcb").read_text(encoding="utf-8"))
        self.assertIsNone(h)
        self.assertIn("null por contrato", detail["reason"])

    def test_plot_params_are_excluded_from_board_setup(self):
        legacy = (FIX / "kicad" / "legacy-v5" / "legacy.kicad_pcb").read_text(encoding="utf-8")
        setup = kicad_rules.board_setup_text(legacy)
        self.assertIn("trace_min 0.2", setup)
        self.assertNotIn("pcbplotparams", setup)
        changed = legacy.replace("(outputformat 1)", "(outputformat 4)")
        self.assertEqual(kicad_rules.board_setup_text(changed), setup)

    def test_project_block_reports_rules_hash_and_invalid_project(self):
        (proj,) = interp(DEMO_A)["projects"]
        self.assertEqual(proj["rulesHash"], rules_hash(DEMO_A / "demo.kicad_pcb", DEMO_A / "demo.kicad_pro"))
        from pcbfi import interpret as it
        src = [it.Source("demo.kicad_pcb", ".", (DEMO_A / "demo.kicad_pcb").read_bytes()),
               it.Source("demo.kicad_pro", ".", (FIX / "invalid" / "bad-json.kicad_pro").read_bytes())]
        files = [it.interpret_source(s) for s in src]
        (p,) = it.assemble_projects(files, src)
        self.assertIsNone(p["rulesHash"])
        self.assertIn("input_invalid", p["rulesHashDetail"]["error"])


if __name__ == "__main__":
    unittest.main()
