"""ZIP seguro, validez contra el esquema JSON, determinismo y entradas inválidas."""
import io
import json
import os
import stat
import tempfile
import unittest
import zipfile
from pathlib import Path

from support import DEMO_A, EVID, FAB, FIX, SCHEMA, SKILL, SONDA, file_of, interp
from pcbfi import interpret as it
from pcbfi.jsonschema_lite import validate
from pcbfi.safezip import ZipLimits, read_zip


def make_zip(build, compression=zipfile.ZIP_DEFLATED) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression) as z:
        build(z)
    return buf.getvalue()


def demo_zip() -> bytes:
    def build(z):
        for p in sorted(DEMO_A.iterdir()):
            z.write(p, f"proyecto/{p.name}")
    return make_zip(build)


def strip_volatile(result: dict) -> dict:
    r = json.loads(json.dumps(result))
    for f in r["files"]:
        f.pop("parseMs", None)
    return r


class SafeZipTests(unittest.TestCase):
    def codes(self, data, limits=None):
        r = read_zip(data, limits)
        return [x["code"] for x in r.rejected], r

    def test_valid_zip_gives_the_same_project_as_the_folder(self):
        with tempfile.TemporaryDirectory() as d:
            zp = Path(d) / "entrega.zip"
            zp.write_bytes(demo_zip())
            res = interp(zp)
        (proj,) = res["projects"]
        (ref,) = interp(DEMO_A)["projects"]
        self.assertEqual(proj["rulesHash"], ref["rulesHash"])
        self.assertEqual(proj["hierarchy"]["sheetsMissing"], [])
        self.assertEqual(proj["container"], "entrega.zip!proyecto")
        self.assertEqual(res["summary"]["byStatus"], {"parsed": 4})
        opened = [p for p in res["inputProblems"] if p["code"] == "zip_opened"][0]
        self.assertEqual((opened["rejected"], opened["skipped"], opened["error"]), ([], [], None))
        self.assertTrue(all(f["name"].startswith("entrega.zip!proyecto/") for f in res["files"]))
        by_name = {f["name"].split("/")[-1]: f["sha256"] for f in res["files"]}
        for f in interp(DEMO_A)["files"]:
            self.assertEqual(by_name[f["name"].split("/")[-1]], f["sha256"])

    def test_path_traversal_absolute_and_drive_names_are_rejected(self):
        cases = {"../../escape.kicad_pcb": "path_traversal", "a/../../b.kicad_pcb": "path_traversal",
                 "/etc/x.kicad_pcb": "absolute_path", "C:/x.kicad_pcb": "absolute_path", "..\\..\\x.kicad_pcb": "path_traversal"}
        for name, code in cases.items():
            with self.subTest(name=name):
                codes, r = self.codes(make_zip(lambda z, n=name: z.writestr(n, "(kicad_pcb)")))
                self.assertEqual(codes, [code])
                self.assertEqual(r.members, {})

    def test_symlink_member_is_rejected(self):
        def build(z):
            info = zipfile.ZipInfo("enlace.kicad_pcb")
            info.external_attr = (stat.S_IFLNK | 0o777) << 16
            z.writestr(info, "/etc/passwd")
        codes, r = self.codes(make_zip(build))
        self.assertEqual(codes, ["symlink"])
        self.assertEqual(r.members, {})

    def test_duplicate_names_keep_only_the_first(self):
        import warnings

        def build(z):
            z.writestr("a.kicad_pcb", "(kicad_pcb (version 1))")
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                z.writestr("a.kicad_pcb", "(kicad_pcb (version 2))")
        codes, r = self.codes(make_zip(build))
        self.assertEqual(codes, ["duplicate_name"])
        self.assertEqual(r.members["a.kicad_pcb"], b"(kicad_pcb (version 1))")

    def test_size_and_count_limits(self):
        codes, _ = self.codes(make_zip(lambda z: z.writestr("grande.gbr", b"G04*\n" * 50000)), ZipLimits(max_member_bytes=1000))
        self.assertEqual(codes, ["member_too_large_declared"])
        r = read_zip(make_zip(lambda z: [z.writestr(f"f{i}.txt", "x") for i in range(30)]), ZipLimits(max_entries=10))
        self.assertEqual(r.error["code"], "too_many_entries")
        self.assertEqual(r.members, {})
        r = read_zip(make_zip(lambda z: [z.writestr(f"f{i}.gbr", b"G04*\n" * 400) for i in range(10)]),
                     ZipLimits(max_total_bytes=5000))
        self.assertEqual(r.error["code"], "total_too_large")

    def test_zip_bomb_is_rejected_by_ratio_and_never_fully_expanded(self):
        bomb = make_zip(lambda z: z.writestr("bomba.kicad_pcb", b"\0" * (8 * 1024 * 1024)))
        self.assertLess(len(bomb), 20000)
        codes, r = self.codes(bomb)
        self.assertEqual(codes, ["compression_ratio"])
        self.assertEqual(r.members, {})

    def test_header_lies_about_size_are_caught_while_reading(self):
        """El tamaño declarado se falsea a 10 bytes; el límite real se aplica al leer."""
        data = bytearray(make_zip(lambda z: z.writestr("m.gbr", b"G04 relleno*\n" * 4000), zipfile.ZIP_STORED))
        real = len(b"G04 relleno*\n" * 4000)
        needle = real.to_bytes(4, "little")
        patched = bytes(data).replace(needle + needle, needle + (10).to_bytes(4, "little"))
        r = read_zip(patched, ZipLimits(max_member_bytes=2000))
        self.assertEqual(r.members, {})
        self.assertTrue(r.rejected or r.error)

    def test_nested_archives_are_listed_but_not_opened(self):
        inner = demo_zip()
        r = read_zip(make_zip(lambda z: (z.writestr("dentro.zip", inner), z.writestr("ok.txt", "hola"))))
        self.assertEqual(r.skipped, [{"name": "dentro.zip", "code": "nested_archive_not_expanded"}])
        self.assertEqual(sorted(r.members), ["ok.txt"])

    def test_corrupt_zip(self):
        r = read_zip(b"PK\x03\x04" + b"basura" * 10)
        self.assertEqual(r.error["code"], "bad_zip")

    def test_nothing_is_written_to_disk_and_hostile_zip_is_reported(self):
        def build(z):
            z.writestr("../fuera.kicad_pcb", "(kicad_pcb)")
            z.writestr("ok/demo.kicad_pcb", (DEMO_A / "demo.kicad_pcb").read_bytes())
        with tempfile.TemporaryDirectory() as d:
            zp = Path(d) / "sub" / "hostil.zip"
            zp.parent.mkdir()
            zp.write_bytes(make_zip(build))
            before = sorted(str(p.relative_to(d)) for p in Path(d).rglob("*"))
            res = interp(zp)
            after = sorted(str(p.relative_to(d)) for p in Path(d).rglob("*"))
        self.assertEqual(before, after)
        opened = [p for p in res["inputProblems"] if p["code"] == "zip_opened"][0]
        self.assertEqual(opened["rejected"], [{"name": "../fuera.kicad_pcb", "code": "path_traversal"}])
        self.assertEqual([f["name"] for f in res["files"]], ["hostil.zip!ok/demo.kicad_pcb"])

    def test_symlinked_input_path_is_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            link = Path(d) / "enlace.kicad_pcb"
            os.symlink(DEMO_A / "demo.kicad_pcb", link)
            res = interp(link)
        self.assertEqual(res["files"], [])
        self.assertEqual(res["inputProblems"], [{"input": "enlace.kicad_pcb", "code": "symlink_rejected"}])


class SchemaAndDeterminismTests(unittest.TestCase):
    INPUTS = [FIX / "kicad", FIX / "fab", FIX / "invalid", FIX / "rules", EVID / "demo-led-A-drc", SONDA]

    @classmethod
    def setUpClass(cls):
        cls.schema = json.loads((SCHEMA / "pcb-interpretation.v1.schema.json").read_text(encoding="utf-8"))
        cls.res = interp(*cls.INPUTS)

    def test_output_over_every_fixture_validates_against_the_schema(self):
        self.assertEqual(validate(self.res, self.schema), [])
        self.assertGreater(len(self.res["files"]), 60)
        try:
            import jsonschema  # segunda opinión si está instalado
        except ImportError:
            return
        jsonschema.validate(self.res, self.schema)

    def test_full_detail_also_validates(self):
        self.assertEqual(validate(interp(DEMO_A, FAB, detail="full"), self.schema), [])

    def test_schema_rejects_malformed_documents(self):
        bad = json.loads(json.dumps(self.res))
        del bad["disclaimer"]
        bad["files"][0]["status"] = "approved"
        bad["files"][0]["sha256"] = "xyz"
        bad["extra"] = 1
        errs = validate(bad, self.schema)
        self.assertTrue(any("falta 'disclaimer'" in e for e in errs))
        self.assertTrue(any("'approved'" in e for e in errs))
        self.assertTrue(any("sha256" in e for e in errs))
        self.assertTrue(any("propiedad no permitida 'extra'" in e for e in errs))

    def test_there_is_no_status_that_means_approved(self):
        statuses = self.schema["$defs"]["file"]["properties"]["status"]["enum"]
        self.assertEqual(sorted(statuses), ["invalid", "parsed", "recognized_not_parsed", "unsupported"])
        text = json.dumps(self.res, ensure_ascii=False).lower()
        for word in ('"approved"', '"passed"', '"aprobado"', '"ok"'):
            self.assertNotIn(word, text)

    def test_output_is_deterministic(self):
        again = interp(*self.INPUTS)
        self.assertEqual(json.dumps(strip_volatile(self.res), sort_keys=True), json.dumps(strip_volatile(again), sort_keys=True))
        self.assertNotIn("generatedAt", self.res)

    def test_output_has_no_absolute_paths(self):
        text = json.dumps(self.res, ensure_ascii=False)
        for needle in (str(SKILL), "/Users/", "/private/", "/var/folders"):
            self.assertNotIn(needle, text)

    def test_every_file_reports_units_basis_or_absence(self):
        for f in self.res["files"]:
            if f["status"] != "parsed":
                self.assertIsNone(f["data"], f["name"])
                continue
            with self.subTest(file=f["name"]):
                u = f["data"]["units"]
                self.assertIn(u["basis"], ("declared_in_file", "format_spec", "per_value", None))
                if u["value"] is None and f["detected"]["format"] in ("gerber", "excellon", "pos_csv"):
                    self.assertIn("units", [m["field"] for m in f["missing"]])

    def test_disclaimer_and_not_checked_are_always_present(self):
        self.assertIn("No es validación funcional", self.res["disclaimer"])
        self.assertIn("La ausencia de hallazgos no es aprobación", self.res["disclaimer"])
        self.assertTrue(any("no ejecuta el motor" in x for x in self.res["notChecked"]))
        empty = interp(FIX / "invalid" / "unknown.txt")
        self.assertTrue(empty["notChecked"])
        self.assertTrue(empty["disclaimer"])


class InvalidInputTests(unittest.TestCase):
    EXPECT = {
        "truncated.kicad_pcb": ("invalid", "sexpr_unbalanced"),
        "extra-paren.kicad_pcb": ("invalid", "sexpr_unbalanced"),
        "empty.kicad_pcb": ("invalid", "empty"),
        "bad-json.kicad_pro": ("invalid", "json_invalid"),
        "gerber-no-fs.gbr": ("invalid", "gerber_incomplete"),
        "binary.bin": ("invalid", "binary_unknown"),
        "unknown.txt": ("unsupported", None),
        "gerber-as-board.kicad_pcb": ("parsed", None),
        "gerber-no-units.gbr": ("parsed", None),
        "drill-no-units.drl": ("parsed", None),
        "bom-minimal.csv": ("parsed", None),
    }

    def test_each_invalid_fixture_fails_with_its_stable_code(self):
        res = interp(FIX / "invalid")
        for name, (status, code) in self.EXPECT.items():
            with self.subTest(name=name):
                f = file_of(res, "/" + name)
                self.assertEqual(f["status"], status)
                self.assertEqual((f["error"] or {}).get("code"), code)
                if status != "parsed":
                    self.assertIsNone(f["data"])

    def test_readme_of_invalid_fixtures_lists_every_file(self):
        readme = (FIX / "invalid" / "README.md").read_text(encoding="utf-8")
        for name in self.EXPECT:
            self.assertIn(name, readme)

    def test_board_extension_with_foreign_content_is_a_content_mismatch(self):
        f = file_of(interp(SONDA / "invalido"), "placa.kicad_pcb")
        self.assertEqual((f["status"], f["error"]["code"]), ("invalid", "content_mismatch"))

    def test_wrong_root_tag_inside_board_extension(self):
        f = it.interpret_source(it.Source("x.kicad_pcb", ".", b"(kicad_sch (version 20250114))"))
        self.assertEqual(f["detected"]["format"], "kicad_sch")  # manda el contenido
        self.assertFalse(f["detected"]["extensionMatches"])
        self.assertEqual(f["status"], "parsed")

    def test_oversized_file_and_missing_path_are_input_problems(self):
        old = it.MAX_FILE_BYTES
        it.MAX_FILE_BYTES = 100
        try:
            res = interp(DEMO_A / "demo.kicad_pcb", DEMO_A / "no-existe.kicad_pcb")
        finally:
            it.MAX_FILE_BYTES = old
        self.assertEqual(res["files"], [])
        self.assertEqual(sorted(p["code"] for p in res["inputProblems"]), ["file_too_large", "not_found"])

    def test_node_limit_gives_stable_error(self):
        from pcbfi import sexpr
        old = sexpr.LIMITS["max_nodes"]
        sexpr.LIMITS["max_nodes"] = 50
        try:
            f = file_of(interp(DEMO_A / "demo.kicad_pcb"), "demo.kicad_pcb")
        finally:
            sexpr.LIMITS["max_nodes"] = old
        self.assertEqual((f["status"], f["error"]["code"]), ("invalid", "sexpr_too_many_nodes"))


if __name__ == "__main__":
    unittest.main()
