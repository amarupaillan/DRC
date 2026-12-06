"""Artefactos de fabricación reales (exportados por kicad-cli 10.0.8 desde demo-led A)."""
import hashlib
import json
import unittest

from support import DEMO_A, FAB, FIX, file_of, interp


class FabricationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.res = interp(FAB)
        cls.design = file_of(interp(DEMO_A, detail="full"), "demo.kicad_pcb")["data"]

    def data(self, suffix):
        f = file_of(self.res, suffix)
        self.assertEqual(f["status"], "parsed", f["error"])
        return f

    def test_fixtures_were_exported_from_the_current_design_fixture(self):
        rec = json.loads((FAB / "EXPORT.json").read_text(encoding="utf-8"))
        self.assertEqual(rec["board"]["engine"], {"name": "kicad-cli", "version": "10.0.8"})
        declared = {i["name"]: i["sha256"] for i in rec["board"]["inputs"]}
        self.assertEqual(declared["board.kicad_pcb"], hashlib.sha256((DEMO_A / "demo.kicad_pcb").read_bytes()).hexdigest())
        for f in rec["board"]["files"] + rec["schematic"]["files"]:
            with self.subTest(file=f["name"]):
                self.assertEqual(hashlib.sha256((FAB / f["name"]).read_bytes()).hexdigest(), f["sha256"])
        self.assertTrue(all(r["exitCode"] == 0 for r in rec["board"]["runs"] + rec["schematic"]["runs"]))

    def test_all_are_classified_as_outputs_not_editable(self):
        for f in self.res["files"]:
            if f["name"].endswith("EXPORT.json"):
                continue
            with self.subTest(file=f["name"]):
                self.assertIn(f["artifactClass"], ("fabrication_output", "assembly_data"))
                self.assertEqual(f["capabilities"]["edit"], [])
                self.assertEqual(f["status"], "parsed")

    def test_gerber_copper_layer(self):
        f = self.data("board-F_Cu.gtl")
        d = f["data"]
        self.assertEqual(d["formatSpecification"], {"zeroOmission": "leading", "notation": "absolute", "x": [4, 6], "y": [4, 6]})
        self.assertEqual((d["units"]["value"], d["units"]["basis"]), ("mm", "declared_in_file"))
        self.assertEqual(d["fileFunction"], ["Copper", "L1", "Top"])
        self.assertEqual(d["generationSoftware"], ["KiCad", "Pcbnew", "10.0.8"])
        self.assertEqual(d["operations"], {"D01_interpolate": 4, "D02_move": 4, "D03_flash": 7})
        self.assertEqual(d["apertureFunctions"], {"ComponentPad": 2, "Conductor": 2, "SMDPad": 1, "ViaPad": 1})
        self.assertIn({"d": 15, "template": "C", "params": "0.150000"}, d["apertures"])  # la pista de 0,15 mm de A
        self.assertTrue(d["endOfFile"])
        self.assertEqual(f["missing"], [])
        self.assertIn("reglas de diseño", f["capabilities"]["notRecoverable"])

    def test_gerber_net_attributes_match_the_design(self):
        d = self.data("board-F_Cu.gtl")["data"]["netAttributes"]
        design_nets = sorted(n["name"] for n in self.design["nets"] if n["name"])
        self.assertEqual(d["nets"], design_nets)
        self.assertEqual(d["components"], ["D1", "J1", "R1"])
        self.assertEqual(d["pinCount"], 6)
        self.assertEqual(self.data("board-B_Cu.gbl")["data"]["netAttributes"]["nets"], ["/LED/GND", "/LED/VIN"])

    def test_gerber_extent_matches_board_outline(self):
        ext = self.data("board-Edge_Cuts.gm1")["data"]["extentMm"]
        bb = self.design["outline"]["bbox"]
        self.assertEqual((ext["minX"], ext["maxX"]), (bb["minX"], bb["maxX"]))
        self.assertEqual((-ext["maxY"], -ext["minY"]), (bb["minY"], bb["maxY"]))  # Gerber usa Y hacia arriba
        self.assertEqual(self.data("board-Edge_Cuts.gm1")["data"]["fileFunction"], ["Profile", "NP"])

    def test_non_copper_gerber_cannot_recover_nets(self):
        f = self.data("board-Edge_Cuts.gm1")
        self.assertEqual(f["data"]["netAttributes"]["nets"], [])
        self.assertIn("netAttributes.nets", [m["field"] for m in f["missing"]])

    def test_excellon_matches_design_drills(self):
        pth, npth = self.data("board-PTH.drl")["data"], self.data("board-NPTH.drl")["data"]
        self.assertEqual((pth["units"]["value"], pth["plated"], pth["totalHits"], pth["endOfProgram"]), ("mm", True, 3, True))
        self.assertEqual((npth["plated"], npth["totalHits"]), (False, 1))
        exported = sorted([(t["diameter"], True, t["hits"]) for t in pth["tools"]] +
                          [(t["diameter"], False, t["hits"]) for t in npth["tools"]])
        designed = sorted((d["diameter"], d["plated"], d["count"]) for d in self.design["drills"])
        self.assertEqual(exported, designed)
        self.assertEqual(pth["tools"][0]["function"], ["Plated", "PTH", "ViaDrill"])

    def test_positions_ascii_and_csv(self):
        a = self.data("board.pos")["data"]
        self.assertEqual((a["units"]["value"], a["angleUnits"], a["generatorVersion"], a["count"]), ("mm", "deg", "10.0.8", 3))
        self.assertEqual({c["ref"]: (c["x"], c["y"], c["side"]) for c in a["components"]},
                         {"D1": (130.0, -60.0, "top"), "J1": (105.0, -65.0, "top"), "R1": (120.0, -60.0, "top")})
        c = self.data("board-pos.csv")
        self.assertIsNone(c["data"]["units"]["value"])  # el CSV no declara unidades: no se copian del ASCII
        self.assertIn("units", [m["field"] for m in c["missing"]])
        self.assertEqual(c["data"]["count"], 3)
        # H1 está excluida de posiciones en el diseño (exclude_from_pos_files): no aparece.
        self.assertNotIn("H1", [x["ref"] for x in a["components"]])

    def test_bom(self):
        f = self.data("bom.csv")
        self.assertEqual(f["data"]["columns"], ["Refs", "Value", "Footprint", "Qty", "DNP"])
        self.assertEqual([(l["refs"], l["value"], l["qty"]) for l in f["data"]["lines"]],
                         [(["D1"], "LED_rojo", 1.0), (["J1"], "VIN_3V3", 1.0), (["R1"], "100", 1.0)])
        self.assertEqual(sorted(m["field"] for m in f["missing"]), ["columns.manufacturer", "columns.mpn"])
        self.assertIsNone(f["data"]["lines"][0]["mpn"])

    def test_ipc_d_356_and_netlist_agree_on_nets(self):
        ipc = self.data("board.d356")["data"]
        self.assertEqual(ipc["units"]["value"], "in (0.0001)")
        self.assertEqual(ipc["netCount"], 3)
        self.assertEqual(ipc["unparsedLines"], 0)
        net = self.data("netlist.net")["data"]
        self.assertEqual(net["version"], {"netlistFormat": "E", "tool": "Eeschema 10.0.8"})
        from_netlist = {n["name"]: sorted((x["ref"], x["pin"]) for x in n["nodes"]) for n in net["nets"]}
        from_ipc = {k: sorted((x["ref"], x["pin"]) for x in v if x["ref"] != "VIA") for k, v in ipc["nets"].items() if k != "N/C"}
        self.assertEqual(from_netlist, from_ipc)
        self.assertEqual(net["nets"][0]["nodes"][0]["pinType"], "passive")
        self.assertNotIn("/Users/", (FAB / "netlist.net").read_text(encoding="utf-8"))  # ruta redactada

    def test_gerber_job(self):
        d = self.data("board-job.gbrjob")["data"]
        self.assertEqual((d["layerNumber"], d["boardThickness"], d["finish"]), (2, 1.6, "None"))
        self.assertEqual(d["designRules"][0]["MinLineWidth"], 0.15)
        self.assertEqual(len(d["files"]), 9)
        self.assertEqual([m["Thickness"] for m in d["materialStackup"] if m["Type"] == "Dielectric"], [1.51])

    def test_fabrication_set_cross_checks(self):
        (s,) = self.res["fabrication"]
        self.assertEqual(len(s["gerberLayers"]), 11)
        self.assertEqual(len(s["drillFiles"]), 2)
        self.assertEqual(s["crossChecks"]["jobFilesNotPresent"], [])
        self.assertEqual(s["crossChecks"]["referenceSets"]["differences"], [])
        self.assertEqual(s["missing"], [])
        self.assertIn("no se puede editar", s["note"])

    def test_fabrication_set_detects_missing_drill_and_job_files(self):
        res = interp(FAB / "board-F_Cu.gtl", FAB / "board-job.gbrjob", FAB / "board.pos", FIX / "invalid" / "bom-minimal.csv")
        (s,) = res["fabrication"]
        self.assertEqual(sorted(m["field"] for m in s["missing"]), ["drill", "profile"])
        self.assertIn("board-B_Cu.gbl", s["crossChecks"]["jobFilesNotPresent"])
        (diff,) = s["crossChecks"]["referenceSets"]["differences"]
        self.assertEqual(diff["onlyInA"], ["C1", "C2", "R2", "R3"])  # la BOM mínima trae otras referencias


class IncompleteFabricationTests(unittest.TestCase):
    def test_gerber_without_units_is_not_assumed_mm(self):
        f = file_of(interp(FIX / "invalid" / "gerber-no-units.gbr"), "gerber-no-units.gbr")
        self.assertEqual(f["status"], "parsed")
        self.assertIsNone(f["data"]["units"]["value"])
        self.assertIsNone(f["data"]["units"]["basis"])
        self.assertIsNone(f["data"]["extentMm"])  # sin unidades no hay extensión en mm
        self.assertIn("units", [m["field"] for m in f["missing"]])

    def test_gerber_without_format_statement_is_invalid(self):
        f = file_of(interp(FIX / "invalid" / "gerber-no-fs.gbr"), "gerber-no-fs.gbr")
        self.assertEqual((f["status"], f["error"]["code"]), ("invalid", "gerber_incomplete"))

    def test_gerber_without_x2_attributes(self):
        from pcbfi import fab
        from pcbfi.common import Missing
        text = "\n".join(l for l in (FAB / "board-F_Cu.gtl").read_text(encoding="utf-8").splitlines()
                         if not l.startswith(("%TF", "%TO", "%TA", "%TD")))
        m = Missing()
        d = fab.interpret_gerber(text, m)
        self.assertFalse(d["x2"]["present"])
        self.assertIsNone(d["fileFunction"])  # no se deduce del nombre del archivo
        self.assertEqual(d["netAttributes"]["nets"], [])
        self.assertEqual(sorted(x["field"] for x in m.to_list()), ["fileFunction", "netAttributes.nets"])
        self.assertEqual(d["operations"], {"D01_interpolate": 4, "D02_move": 4, "D03_flash": 7})

    def test_truncated_gerber_and_drill_are_flagged(self):
        from pcbfi import fab
        from pcbfi.common import Missing
        g = (FAB / "board-F_Cu.gtl").read_text(encoding="utf-8")
        m = Missing()
        self.assertFalse(fab.interpret_gerber(g[: len(g) // 2], m)["endOfFile"])
        self.assertIn("M02", [x["field"] for x in m.to_list()])
        d = (FAB / "board-PTH.drl").read_text(encoding="utf-8")
        m = Missing()
        self.assertFalse(fab.interpret_excellon(d.replace("M30\n", ""), m)["endOfProgram"])
        self.assertIn("M30", [x["field"] for x in m.to_list()])

    def test_drill_without_units_or_plating(self):
        f = file_of(interp(FIX / "invalid" / "drill-no-units.drl"), "drill-no-units.drl")
        self.assertIsNone(f["data"]["units"]["value"])
        self.assertIn("units", [m["field"] for m in f["missing"]])
        from pcbfi import fab
        from pcbfi.common import Missing
        m = Missing()
        d = fab.interpret_excellon("M48\nINCH,TZ\nT1C0.0320\n%\nT1\nX0100Y0200\nM30\n", m)
        self.assertEqual((d["units"]["value"], d["zeroFormat"], d["plated"]), ("in", "TZ", None))
        self.assertIn("plated", [x["field"] for x in m.to_list()])
        self.assertEqual(d["tools"][0]["hits"], 1)

    def test_minimal_bom_ranges_duplicates_and_missing_columns(self):
        f = file_of(interp(FIX / "invalid" / "bom-minimal.csv"), "bom-minimal.csv")
        d = f["data"]
        self.assertEqual(d["delimiter"], ";")
        self.assertEqual(d["lines"][0]["refs"], ["R1", "R2", "R3"])
        self.assertEqual(d["lines"][1]["refs"], ["C1", "C2"])
        self.assertEqual(d["duplicateReferences"], ["R3"])
        self.assertEqual(sorted(m["field"] for m in f["missing"]),
                         ["columns.footprint", "columns.manufacturer", "columns.mpn", "columns.qty"])
        self.assertIsNone(d["lines"][0]["footprint"])

    def test_bom_quantity_mismatch_is_an_issue(self):
        from pcbfi import fab
        from pcbfi.common import Missing
        d = fab.interpret_bom("Reference,Value,Qty\nR1 R2,10k,3\nU?,x,1\n", Missing())
        self.assertEqual(len(d["issues"]), 2)
        self.assertIn("Qty=3 no coincide con 2 referencias", d["issues"][0]["issue"])
        self.assertIn("no interpretables", d["issues"][1]["issue"])


if __name__ == "__main__":
    unittest.main()
