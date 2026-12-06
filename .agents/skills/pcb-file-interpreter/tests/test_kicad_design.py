"""Diseño KiCad editable: placa, esquemático jerárquico y proyecto. Nada se infiere."""
import unittest

from support import DEMO_A, DEMO_B, FIX, SONDA, file_of, interp


class BoardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.res = interp(DEMO_A, detail="full")
        cls.board = file_of(cls.res, "demo.kicad_pcb")
        cls.d = cls.board["data"]

    def test_classified_as_editable_design(self):
        self.assertEqual(self.board["artifactClass"], "editable_design")
        self.assertEqual(self.board["status"], "parsed")
        self.assertEqual(self.board["supportStatus"], "supported")
        self.assertIn("mover huella (at)", self.board["capabilities"]["edit"])

    def test_version_and_units_are_reported_with_their_basis(self):
        self.assertEqual(self.d["version"], {"fileFormat": "20240108", "generator": "pcbfi-fixture",
                                             "generatorVersion": "8.0", "declaredBy": "generator"})
        self.assertEqual(self.d["units"]["value"], "mm")
        self.assertEqual(self.d["units"]["basis"], "format_spec")

    def test_stackup_is_read_as_declared(self):
        st = self.d["stackup"]
        self.assertEqual(len(st["layers"]), 9)
        core = [l for l in st["layers"] if l["type"] == "core"][0]
        self.assertEqual((core["thickness"], core["material"], core["epsilon_r"], core["loss_tangent"]),
                         (1.51, "FR4", 4.5, 0.02))
        self.assertEqual(st["sumOfDeclaredThicknesses"], 1.6)
        self.assertEqual(st["layersWithoutThickness"], ["F.SilkS", "F.Paste", "B.Paste", "B.SilkS"])
        self.assertEqual(st["copper_finish"], "None")
        self.assertIsNone(st["edge_plating"])  # no declarado: queda nulo
        self.assertEqual(self.d["boardThickness"], 1.6)
        self.assertEqual(self.d["copperLayerCount"], 2)

    def test_footprints_components_and_pads(self):
        fps = {f["reference"]: f for f in self.d["footprints"]}
        self.assertEqual(sorted(fps), ["D1", "H1", "J1", "R1"])
        self.assertEqual(fps["R1"]["value"], "100")
        self.assertEqual(fps["R1"]["libId"], "Fixture:R_0603")
        self.assertEqual(fps["R1"]["at"], {"x": 120.0, "y": 60.0})
        self.assertEqual([p["net"] for p in fps["R1"]["pads"]], ["/LED/VIN", "/LED/LED_A"])
        self.assertEqual(fps["J1"]["pads"][0]["drill"], {"shape": "round", "diameter": 1.0})
        self.assertIn("board_only", fps["H1"]["attributes"])
        self.assertIsNone(fps["H1"]["pads"][0]["net"])

    def test_nets_tracks_and_vias(self):
        self.assertEqual([n["name"] for n in self.d["nets"]], ["", "/LED/GND", "/LED/VIN", "/LED/LED_A"])
        self.assertEqual(self.d["netsSource"], "root_declarations")
        self.assertEqual(self.d["trackWidthHistogram"], {"B.Cu": {"0.25": 2}, "F.Cu": {"0.15": 1, "0.25": 3}})
        self.assertEqual(self.d["straightSegmentLengthByNet"]["/LED/LED_A"], 8.4)
        (via,) = self.d["vias"]
        self.assertEqual((via["size"], via["drill"], via["type"], via["net"]), (0.6, 0.3, "through", "/LED/GND"))

    def test_drills_separate_plated_and_non_plated(self):
        self.assertEqual(self.d["drills"], [
            {"diameter": 0.3, "source": "via", "plated": True, "shape": "round", "count": 1},
            {"diameter": 1.0, "source": "pad", "plated": True, "shape": "round", "count": 2},
            {"diameter": 3.2, "source": "pad", "plated": False, "shape": "round", "count": 1},
        ])
        self.assertEqual(self.d["counts"]["holes"], 4)

    def test_outline_bbox_is_marked_as_derived(self):
        bb = self.d["outline"]["bbox"]
        self.assertEqual((bb["width"], bb["height"]), (40.0, 30.0))
        self.assertIn("derived", bb)

    def test_complete_board_has_no_missing_fields(self):
        self.assertEqual(self.board["missing"], [])

    def test_summary_detail_drops_bulk_but_keeps_counts(self):
        b = file_of(interp(DEMO_A), "demo.kicad_pcb")["data"]
        self.assertNotIn("tracks", b)
        self.assertEqual(b["counts"]["segments"], 6)
        self.assertEqual(sorted(f["padCount"] for f in b["footprints"]), [1, 2, 2, 2])


class AbsentFieldTests(unittest.TestCase):
    """Lo que el archivo no declara se lista en `missing` y queda nulo."""

    def test_sonda_board_has_no_stackup_and_it_is_not_invented(self):
        f = file_of(interp(SONDA / "A" / "placa.kicad_pcb"), "placa.kicad_pcb")
        self.assertIsNone(f["data"]["stackup"])
        self.assertIn("stackup", [m["field"] for m in f["missing"]])
        self.assertEqual(f["data"]["boardThickness"], 1.6)  # sí está declarado en (general …)
        self.assertEqual(f["data"]["drills"], [])
        self.assertEqual(f["data"]["footprints"], [])

    def test_footprint_without_reference(self):
        f = file_of(interp(FIX / "kicad" / "knowledge-copy" / "pcb" / "A"), "placa.kicad_pcb")
        self.assertIn("footprints[0].reference", [m["field"] for m in f["missing"]])
        self.assertIsNone(f["data"]["footprints"][0]["reference"])

    def test_board_without_outline_or_thickness(self):
        from pcbfi import kicad_pcb
        from pcbfi.common import Missing
        m = Missing()
        d = kicad_pcb.interpret('(kicad_pcb (version 20240108) (generator "x") (layers (0 "F.Cu" signal)))', m)
        fields = [x["field"] for x in m.to_list()]
        for expected in ("version.generatorVersion", "boardThickness", "stackup", "boardSetup", "nets", "outline"):
            self.assertIn(expected, fields)
        self.assertIsNone(d["boardThickness"])
        self.assertIsNone(d["outline"]["bbox"])
        self.assertEqual(d["nets"], [])


class FormatVersionTests(unittest.TestCase):
    def test_kicad5_module_syntax(self):
        f = file_of(interp(FIX / "kicad" / "legacy-v5", detail="full"), "legacy.kicad_pcb")
        d = f["data"]
        self.assertEqual(d["version"], {"fileFormat": "20171130", "generator": "pcbnew", "generatorVersion": "5.1.12",
                                        "declaredBy": "host"})
        (fp,) = d["footprints"]
        self.assertTrue(fp["legacyModuleSyntax"])
        self.assertEqual((fp["reference"], fp["value"], fp["libId"]), ("R1", "1k", "Legacy:R_0603"))
        self.assertEqual([p["net"] for p in fp["pads"]], ["SIG_A", "SIG_B"])
        self.assertEqual(d["legacyNetClasses"][0]["clearance"], 0.2)
        self.assertEqual(d["legacyNetClasses"][0]["nets"], ["SIG_A", "SIG_B"])
        self.assertEqual(d["boardSetup"]["trace_min"], 0.2)
        self.assertNotIn("pcbplotparams", d["boardSetup"])
        self.assertEqual(d["outline"]["bbox"]["width"], 30.0)
        self.assertEqual(d["tracks"][0]["net"], "SIG_B")  # (net 2) resuelto con la tabla de la raíz

    def test_kicad10_format_without_net_codes(self):
        """`kicad-cli pcb upgrade` (10.0.8) reescribe la placa sin códigos de red ni tabla en la raíz."""
        f = file_of(interp(FIX / "kicad" / "demo-led-v10" / "A", detail="full"), "demo.kicad_pcb")
        d = f["data"]
        self.assertEqual(d["version"]["fileFormat"], "20260206")
        self.assertEqual(d["version"]["generatorVersion"], "10.0")
        self.assertEqual(d["netsSource"], "item_references")
        self.assertEqual([n["name"] for n in d["nets"]], ["/LED/GND", "/LED/LED_A", "/LED/VIN"])
        self.assertTrue(all(n["code"] is None for n in d["nets"]))
        old = file_of(interp(DEMO_A, detail="full"), "demo.kicad_pcb")["data"]
        for key in ("drills", "trackWidthHistogram", "straightSegmentLengthByNet", "boardThickness", "copperLayerCount"):
            self.assertEqual(d[key], old[key], key)
        self.assertEqual(sorted(x["reference"] for x in d["footprints"]), ["D1", "H1", "J1", "R1"])
        self.assertEqual(d["stackup"]["sumOfDeclaredThicknesses"], 1.6)


class SchematicTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.res = interp(DEMO_A)
        cls.root = file_of(cls.res, "demo.kicad_sch")["data"]
        cls.child = file_of(cls.res, "led.kicad_sch")["data"]

    def test_root_sheet_lists_child_sheet_with_pins(self):
        (sheet,) = self.root["childSheets"]
        self.assertEqual((sheet["name"], sheet["file"]), ("LED", "led.kicad_sch"))
        self.assertEqual(sheet["pins"], [{"name": "VIN", "type": "passive"}, {"name": "GND", "type": "passive"}])
        self.assertEqual([s["reference"] for s in self.root["symbols"]], ["J1"])

    def test_child_sheet_symbols_fields_and_labels(self):
        syms = {s["reference"]: s for s in self.child["symbols"]}
        self.assertEqual(sorted(syms), ["D1", "R1"])
        self.assertEqual((syms["R1"]["value"], syms["R1"]["footprint"]), ("100", "Fixture:R_0603"))
        self.assertTrue(syms["R1"]["onBoard"] and syms["R1"]["inBom"])
        self.assertIsNone(syms["R1"]["dnp"])  # no declarado: nulo, no «false»
        self.assertEqual([l["text"] for l in self.child["labels"]["hierarchical"]], ["VIN", "GND"])
        self.assertEqual([l["text"] for l in self.child["labels"]["local"]], ["LED_A"])
        self.assertEqual(self.child["counts"]["wires"], 5)
        pins = {l["id"]: [p["type"] for p in l["pins"]] for l in self.child["libSymbols"]}
        self.assertEqual(pins, {"Fixture:R": ["passive", "passive"], "Fixture:LED": ["passive", "passive"]})

    def test_connectivity_is_not_derived_statically(self):
        for name in ("demo.kicad_sch", "led.kicad_sch"):
            f = file_of(self.res, name)
            self.assertIsNone(f["data"]["nets"])
            self.assertIn("nets", [m["field"] for m in f["missing"]])
            self.assertEqual(f["capabilities"]["edit"], [])

    def test_project_resolves_hierarchy_and_static_cross_check(self):
        (proj,) = self.res["projects"]
        self.assertEqual(proj["stem"], "demo")
        self.assertEqual([s.split("/")[-1] for s in proj["hierarchy"]["sheetsResolved"]], ["demo.kicad_sch", "led.kicad_sch"])
        self.assertEqual(proj["hierarchy"]["sheetsMissing"], [])
        cc = proj["staticReferenceCrossCheck"]
        self.assertEqual((cc["onlyInSchematic"], cc["onlyInBoard"]), ([], []))
        self.assertIn("No reemplaza la paridad del motor", cc["note"])
        self.assertEqual([m["field"] for m in proj["missing"]], ["files.rules"])

    def test_missing_child_sheet_is_reported(self):
        res = interp(DEMO_A / "demo.kicad_sch", DEMO_A / "demo.kicad_pcb")
        (proj,) = res["projects"]
        self.assertEqual(proj["hierarchy"]["sheetsMissing"][0]["file"], "led.kicad_sch")
        self.assertIn("hierarchy.led.kicad_sch", [m["field"] for m in proj["missing"]])
        # Sin la hoja hija, R1 y D1 solo se ven en la placa.
        self.assertEqual(proj["staticReferenceCrossCheck"]["onlyInBoard"], ["D1", "R1"])

    def test_schematic_only_input_still_forms_a_project(self):
        res = interp(DEMO_A / "demo.kicad_sch", DEMO_A / "led.kicad_sch")
        (proj,) = res["projects"]
        self.assertIsNone(proj["files"]["board"])
        self.assertIsNone(proj["rulesHash"])
        self.assertEqual(len(proj["hierarchy"]["sheetsResolved"]), 2)

    def test_child_sheet_path_outside_container_is_not_followed(self):
        from pcbfi import interpret as it
        text = (DEMO_A / "demo.kicad_sch").read_text(encoding="utf-8").replace('"led.kicad_sch"', '"../../etc/led.kicad_sch"')
        src = [it.Source("demo.kicad_sch", ".", text.encode()), it.Source("demo.kicad_pcb", ".", (DEMO_A / "demo.kicad_pcb").read_bytes())]
        files = [it.interpret_source(s) for s in src]
        (proj,) = it.assemble_projects(files, src)
        self.assertIn("no se sigue fuera del contenedor", proj["hierarchy"]["sheetsMissing"][0]["reason"])

    def test_a_and_b_differ_only_in_the_board(self):
        for name in ("demo.kicad_pro", "demo.kicad_sch", "led.kicad_sch"):
            self.assertEqual((DEMO_A / name).read_bytes(), (DEMO_B / name).read_bytes(), name)
        self.assertNotEqual((DEMO_A / "demo.kicad_pcb").read_bytes(), (DEMO_B / "demo.kicad_pcb").read_bytes())


if __name__ == "__main__":
    unittest.main()
