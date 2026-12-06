"""Detección por contenido: la extensión se informa pero nunca decide."""
import unittest

from support import DEMO_A, EVID, FAB, FIX, SONDA
from pcbfi.detect import detect

EXPECTED = {
    DEMO_A / "demo.kicad_pcb": "kicad_pcb",
    DEMO_A / "demo.kicad_sch": "kicad_sch",
    DEMO_A / "led.kicad_sch": "kicad_sch",
    DEMO_A / "demo.kicad_pro": "kicad_pro",
    FIX / "kicad" / "legacy-v5" / "legacy.kicad_pcb": "kicad_pcb",
    FIX / "kicad" / "demo-led-v10" / "A" / "demo.kicad_pcb": "kicad_pcb",
    FIX / "rules" / "same-name" / "last-0.3" / "placa.kicad_dru": "kicad_dru",
    FIX / "kicad" / "knowledge-copy" / "erc" / "comun" / "Sonda.kicad_sym": "kicad_symbol_lib",
    FIX / "kicad" / "knowledge-copy" / "erc" / "comun" / "sym-lib-table": "lib_table",
    FAB / "board-F_Cu.gtl": "gerber",
    FAB / "board-Edge_Cuts.gm1": "gerber",
    FAB / "board-PTH-drl_map.gbr": "gerber",
    FAB / "board-PTH.drl": "excellon",
    FAB / "board-NPTH.drl": "excellon",
    FAB / "board-job.gbrjob": "gerber_job",
    FAB / "board.pos": "pos_kicad_ascii",
    FAB / "board-pos.csv": "pos_csv",
    FAB / "bom.csv": "bom_csv",
    FAB / "board.d356": "ipc_d_356",
    FAB / "netlist.net": "kicad_netlist",
    EVID / "demo-led-A-drc" / "report.json": "kicad_drc_report",
    EVID / "knowledge-erc-A" / "report.json": "kicad_erc_report",
    SONDA / "A" / "drc.json": "kicad_drc_report",
    SONDA / "invalido" / "placa.kicad_pcb": "unknown",
    FIX / "invalid" / "empty.kicad_pcb": "empty",
    FIX / "invalid" / "binary.bin": "binary_unknown",
    FIX / "invalid" / "bad-json.kicad_pro": "json_invalid",
    FIX / "invalid" / "gerber-as-board.kicad_pcb": "gerber",
    FIX / "invalid" / "gerber-no-fs.gbr": "gerber_incomplete",
    FIX / "invalid" / "bom-minimal.csv": "bom_csv",
    FIX / "invalid" / "unknown.txt": "unknown",
}


class DetectTests(unittest.TestCase):
    def test_every_fixture_is_detected_by_content(self):
        for path, fmt in EXPECTED.items():
            with self.subTest(path=path.name):
                self.assertTrue(path.exists(), path)
                self.assertEqual(detect(path.name, path.read_bytes())["format"], fmt)

    def test_extension_never_decides(self):
        board = (DEMO_A / "demo.kicad_pcb").read_bytes()
        for name in ("placa.gbr", "placa.txt", "placa", "placa.kicad_sch", "placa.zip"):
            with self.subTest(name=name):
                d = detect(name, board)
                self.assertEqual(d["format"], "kicad_pcb")
        self.assertFalse(detect("placa.gbr", board)["extensionMatches"])
        self.assertTrue(detect("placa.kicad_pcb", board)["extensionMatches"])

    def test_gerber_named_as_board_is_reported_as_mismatch(self):
        p = FIX / "invalid" / "gerber-as-board.kicad_pcb"
        d = detect(p.name, p.read_bytes())
        self.assertEqual((d["format"], d["extensionMatches"]), ("gerber", False))

    def test_zip_magic_and_prl(self):
        self.assertEqual(detect("x.kicad_pcb", b"PK\x03\x04resto")["format"], "zip")
        prl = b'{"board": {"visible_layers": "ffff"}, "meta": {"filename": "x.kicad_prl", "version": 3}}'
        self.assertEqual(detect("x.json", prl)["format"], "kicad_prl")

    def test_unknown_sexpr_and_json(self):
        self.assertEqual(detect("a.kicad_pcb", b"(otra_cosa (x 1))")["format"], "sexpr_unknown")
        self.assertEqual(detect("a.json", b'{"hola": 1}')["format"], "json_unknown")

    def test_evidence_is_given_for_every_decision(self):
        for path in EXPECTED:
            self.assertTrue(detect(path.name, path.read_bytes())["evidence"])


if __name__ == "__main__":
    unittest.main()
