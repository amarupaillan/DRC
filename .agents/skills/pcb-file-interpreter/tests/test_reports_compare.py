"""Reportes DRC/ERC reales: secciones, severidad, código, exclusiones, paridad, faltantes y A/B.

Todos los reportes usados aquí son salida real de kicad-cli 10.0.8 guardada en evidence/ o en
pcbqa/examples/kicad-10.0.8-sonda/. Los únicos datos sintéticos están rotulados como tales.
"""
import copy
import json
import unittest

from support import EVID, SONDA, Missing, evidence, evidence_report, file_of, interp
from pcbfi import compare, reports


def drc(case, parity=None, rules_hash="same"):
    i = reports.interpret_drc(evidence_report(case), Missing(), parity_requested=parity)
    i["rulesHash"] = evidence(case)["rulesHash"] if rules_hash == "same" else rules_hash
    i["result"] = evidence(case)["result"]
    return i


def erc(case):
    i = reports.interpret_erc(evidence_report(case), Missing())
    i["rulesHash"] = evidence(case)["rulesHash"]
    i["result"] = evidence(case)["result"]
    return i


def sonda(rev):
    i = reports.interpret_drc(json.loads((SONDA / rev / "drc.json").read_text(encoding="utf-8")), Missing())
    i["rulesHash"] = None
    i["result"] = "findings"
    return i


class DrcSectionsTests(unittest.TestCase):
    def test_violation_section_severity_and_code(self):
        i = drc("demo-led-A-drc", parity=True)
        self.assertEqual(i["sections"], {"violations": {"present": True, "count": 1},
                                         "unconnected_items": {"present": True, "count": 0},
                                         "schematic_parity": {"present": True, "count": 0}})
        (f,) = i["findings"]
        self.assertEqual((f["section"], f["ruleCode"], f["severity"], f["excluded"], f["pointer"]),
                         ("violations", "track_width", "error", False, "/violations/0"))
        self.assertEqual(f["items"][0]["uuid"], "63748888-a766-50dd-a764-d8ab5eccccb2")
        self.assertEqual(i["summary"]["activeBySeverity"], {"error": 1})
        self.assertEqual(i["engine"]["kicad_version"], "10.0.8")

    def test_unconnected_items_are_their_own_section(self):
        i = drc("demo-led-unconnected-drc", parity=True)
        self.assertEqual(i["summary"]["bySection"], {"unconnected_items": 1})
        self.assertEqual(i["unconnected"]["entries"], 1)
        self.assertEqual(i["findings"][0]["pointer"], "/unconnected_items/0")
        self.assertEqual(i["sections"]["violations"]["count"], 0)

    def test_parity_is_its_own_section_and_status_depends_on_the_request(self):
        i = drc("demo-led-parity-value-drc", parity=True)
        self.assertEqual(i["summary"]["bySection"], {"schematic_parity": 1})
        self.assertEqual(i["findings"][0]["ruleCode"], "footprint_symbol_mismatch")
        self.assertEqual(i["findings"][0]["severity"], "warning")
        self.assertEqual((i["parity"]["status"], i["parity"]["entries"]), ("checked", 1))

    def test_empty_parity_list_does_not_prove_parity(self):
        report = evidence_report("demo-led-B-drc-no-parity")
        self.assertEqual(report["schematic_parity"], [])
        self.assertEqual(reports.interpret_drc(report, Missing(), parity_requested=False)["parity"]["status"], "not_requested")
        unknown = reports.interpret_drc(report, Missing())  # un reporte suelto no dice si se pidió
        self.assertEqual(unknown["parity"]["status"], "unknown_if_requested")
        self.assertIn("no prueba la paridad", unknown["parity"]["note"])
        self.assertEqual(reports.interpret_drc(evidence_report("demo-led-B-drc"), Missing(), parity_requested=True)["parity"]["status"], "checked")

    def test_marker_exclusion_keeps_the_finding_and_its_comment(self):
        i = drc("demo-led-marker-exclusion-drc", parity=True)
        (f,) = i["findings"]
        self.assertTrue(f["excluded"])
        self.assertEqual(f["severity"], "error")  # el motor conserva la severidad original
        self.assertIn("caso de prueba", f["exclusionComment"])
        self.assertEqual(i["summary"]["excluded"], 1)
        self.assertEqual(i["summary"]["activeBySeverity"], {})
        self.assertEqual(i["summary"]["bySeverity"], {"error": 1})

    def test_rule_level_exclusion_from_knowledge_fixture(self):
        i = drc("knowledge-exclusion-A-drc")
        self.assertEqual((i["summary"]["total"], i["summary"]["excluded"]), (1, 1))
        self.assertEqual(evidence("knowledge-exclusion-A-drc")["engine"]["exitCode"], 5)

    def test_coverage_is_copied_from_the_report(self):
        i = drc("demo-led-A-drc")
        self.assertEqual(i["coverage"]["includedSeverities"], ["error", "warning", "exclusion"])
        self.assertIn("lib_footprint_issues", i["coverage"]["ignoredChecks"])  # ignorado de forma declarada
        self.assertIn("missing_courtyard", i["coverage"]["ignoredChecks"])
        self.assertIn("no prueba", i["coverage"]["statement"])
        self.assertNotIn("exclusionsHidden", i["coverage"])
        old = sonda("A")  # la sonda se corrió sin --severity-exclusions
        self.assertEqual(old["coverage"]["includedSeverities"], ["error", "warning"])
        self.assertIn("exclusionsHidden", old["coverage"])

    def test_missing_sections_and_fields_are_reported(self):
        """Datos sintéticos: reporte real al que se le quitan secciones."""
        doc = evidence_report("demo-led-A-drc")
        for k in ("schematic_parity", "unconnected_items", "ignored_checks", "kicad_version"):
            del doc[k]
        m = Missing()
        i = reports.interpret_drc(doc, m)
        fields = [x["field"] for x in m.to_list()]
        for k in ("schematic_parity", "unconnected_items", "ignored_checks", "kicad_version"):
            self.assertIn(k, fields)
        self.assertEqual(i["sections"]["schematic_parity"], {"present": False, "count": None})
        self.assertIsNone(i["unconnected"]["entries"])
        self.assertIsNone(i["parity"]["entries"])

    def test_date_without_timezone_is_flagged(self):
        self.assertIn("dateNote", drc("demo-led-A-drc")["engine"])

    def test_fingerprint_follows_the_contract_and_ignores_language(self):
        doc = evidence_report("demo-led-A-drc")
        a = reports.interpret_drc(doc, Missing())["findings"][0]["fingerprint"]
        translated = copy.deepcopy(doc)
        translated["violations"][0]["description"] = "Track width (board setup constraints min width 0.2000 mm; actual 0.1500 mm)"
        translated["violations"][0]["items"][0]["description"] = "Track [/LED/LED_A] on F.Cu, length 8.4000 mm"
        translated["violations"][0]["items"][0]["pos"] = {"x": 1, "y": 2}
        self.assertEqual(reports.interpret_drc(translated, Missing())["findings"][0]["fingerprint"], a)
        import hashlib
        expected = hashlib.sha256(b"track_width\n63748888-a766-50dd-a764-d8ab5eccccb2").hexdigest()
        self.assertEqual(a, expected)

    def test_fingerprint_without_uuid_uses_description_without_numbers(self):
        self.assertEqual(reports.item_identity({"description": "Pista [N1] longitud 20.0000 mm"}),
                         reports.item_identity({"description": "Pista [N1] longitud 21.5000 mm"}))

    def test_truncation_warning_at_observed_caps(self):
        """Datos sintéticos: un hallazgo real repetido hasta el tope observado (199 por código, 499 sin conectar)."""
        doc = evidence_report("demo-led-A-drc")
        v = doc["violations"][0]
        doc["violations"] = [copy.deepcopy(v) for _ in range(199)]
        doc["unconnected_items"] = [copy.deepcopy(v) for _ in range(499)]
        t = reports.interpret_drc(doc, Missing())["truncation"]
        self.assertEqual([(s["section"], s["ruleCode"], s["count"]) for s in t["suspected"]],
                         [("violations", "track_width", 199), ("unconnected_items", None, 499)])
        self.assertIn("cota inferior", t["note"])
        self.assertEqual(drc("demo-led-A-drc")["truncation"]["suspected"], [])

    def test_interpret_command_reads_a_report_file_as_check_report(self):
        f = file_of(interp(EVID / "demo-led-A-drc" / "report.json"), "report.json")
        self.assertEqual((f["artifactClass"], f["detected"]["format"], f["status"]), ("check_report", "kicad_drc_report", "parsed"))
        self.assertEqual(f["data"]["parity"]["status"], "unknown_if_requested")


class ErcTests(unittest.TestCase):
    def test_erc_findings_by_sheet_and_code(self):
        i = erc("knowledge-erc-sin-cable")
        self.assertEqual(i["kind"], "erc")
        self.assertEqual(i["summary"]["byRuleCode"], {"pin_not_connected": 2, "pin_not_driven": 1})
        self.assertEqual([s["path"] for s in i["sheets"]], ["/"])
        self.assertTrue(all(f["pointer"].startswith("/sheets/0/violations/") and f["sheet"] == "/" for f in i["findings"]))
        self.assertIn("no medidos", i["truncation"]["note"])

    def test_erc_pin_conflict(self):
        i = erc("knowledge-erc-A")
        (f,) = i["findings"]
        self.assertEqual((f["ruleCode"], f["severity"]), ("pin_to_pin", "error"))
        self.assertEqual(len(f["items"]), 2)

    def test_hierarchical_erc_lists_both_sheets(self):
        i = erc("demo-led-A-erc")
        self.assertEqual([s["path"] for s in i["sheets"]], ["/", "/LED/"])
        self.assertEqual(i["summary"]["total"], 0)
        for key in ("footprint_link_issues", "lib_symbol_issues"):  # ignorados de forma declarada en el proyecto
            self.assertIn(key, i["coverage"]["ignoredChecks"])


class CompareTests(unittest.TestCase):
    def test_geometric_fix_is_resolved_with_no_new(self):
        c = compare.compare(drc("demo-led-A-drc"), drc("demo-led-B-drc"))
        self.assertTrue(c["comparable"])
        self.assertEqual(c["counts"], {"resolved": 1})
        self.assertEqual(c["items"][0]["pointerA"], "/violations/0")

    def test_regressions_are_new(self):
        for case, section in (("demo-led-unconnected-drc", "unconnected_items"), ("demo-led-parity-value-drc", "schematic_parity")):
            with self.subTest(case=case):
                c = compare.compare(drc("demo-led-B-drc"), drc(case))
                self.assertEqual(c["counts"], {"new": 1})
                self.assertEqual(c["items"][0]["section"], section)

    def test_marker_exclusion_is_excluded_never_resolved(self):
        c = compare.compare(drc("demo-led-A-drc"), drc("demo-led-marker-exclusion-drc"))
        self.assertTrue(c["comparable"])  # las exclusiones no cambian rulesHash
        self.assertEqual(c["counts"], {"excluded": 1})

    def test_rule_changes_are_not_comparable(self):
        for a, b in (("knowledge-rule-A-drc", "knowledge-exclusion-A-drc"), ("same-name-last-0.8-drc", "same-name-last-0.3-drc"),
                     ("knowledge-rule-A-drc", "knowledge-norules-A-drc")):
            with self.subTest(pair=(a, b)):
                c = compare.compare(drc(a), drc(b))
                self.assertFalse(c["comparable"])
                self.assertEqual(c["reason"], "rules_changed")
                self.assertEqual(set(i["status"] for i in c["items"]), {"not_comparable"})
                self.assertNotIn("resolved", c["counts"])

    def test_sonda_hidden_exclusions_limit_resolution(self):
        """La sonda del repo: el clearance desaparece, una pista sigue igual y la otra cambia de posición."""
        c = compare.compare(sonda("A"), sonda("B"))
        self.assertTrue(c["comparable"])
        self.assertEqual(c["counts"], {"moved": 1, "not_comparable": 1, "still_present": 1})
        by = {(i["ruleCode"], i["status"]) for i in c["items"]}
        self.assertEqual(by, {("clearance", "not_comparable"), ("track_dangling", "still_present"), ("track_dangling", "moved")})

    def test_unknown_rules_with_other_engine_version(self):
        a, b = sonda("A"), sonda("B")
        b["engine"] = dict(b["engine"], kicad_version="10.0.9")
        c = compare.compare(a, b)
        self.assertEqual((c["comparable"], c["reason"]), (False, "rules_unknown"))

    def test_engine_version_change_with_same_rules_is_reported_not_blocking(self):
        a, b = drc("demo-led-A-drc"), drc("demo-led-B-drc")
        b["engine"] = dict(b["engine"], kicad_version="10.0.9")
        c = compare.compare(a, b)
        self.assertTrue(c["comparable"])
        self.assertTrue(c["engineVersionChanged"])

    def test_incomplete_run_or_other_check_type(self):
        bad = {"kind": "drc", "findings": [], "rulesHash": None, "result": "tool_error", "engine": {}}
        self.assertEqual(compare.compare(drc("demo-led-A-drc"), bad)["reason"], "run_not_completed")
        self.assertEqual(compare.compare(drc("demo-led-A-drc"), erc("demo-led-A-erc"))["reason"], "check_type_differs")

    def test_ignored_check_in_b_counts_as_excluded(self):
        """Datos sintéticos: B declara ignorado el control que A reportó (mismas reglas forzadas)."""
        a, b = drc("demo-led-A-drc"), drc("demo-led-B-drc")
        b["coverage"] = dict(b["coverage"], ignoredChecks=b["coverage"]["ignoredChecks"] + ["track_width"])
        self.assertEqual(compare.compare(a, b)["counts"], {"excluded": 1})

    def test_erc_comparisons(self):
        self.assertEqual(compare.compare(erc("knowledge-erc-A"), erc("knowledge-erc-B"))["counts"], {"resolved": 1})
        self.assertEqual(compare.compare(erc("knowledge-erc-sin-cable"), erc("knowledge-erc-B"))["counts"], {"resolved": 3})
        self.assertEqual(compare.compare(erc("knowledge-erc-B"), erc("knowledge-erc-A"))["counts"], {"new": 1})

    def test_stored_comparisons_match(self):
        index = json.loads((EVID / "INDEX.json").read_text(encoding="utf-8"))
        self.assertEqual(index["comparisons"]["demo-led-A-drc__demo-led-B-drc"]["counts"], {"resolved": 1})
        self.assertEqual(index["comparisons"]["demo-led-A-drc__invalid-truncated-drc"]["reason"], "run_not_completed")
        self.assertEqual(len(index["cases"]), 23)


if __name__ == "__main__":
    unittest.main()
