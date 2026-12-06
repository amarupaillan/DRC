"""Simulación con modelos explícitos (casos analíticos conocidos) y pruebas de estrés no destructivas."""
import copy
import json
import math
import tempfile
import unittest
from pathlib import Path

from support import CLI, DEMO_A, ENGINE_REASON, FIX, SCHEMA, cli
from pcbfi import simulate, stress
from pcbfi.jsonschema_lite import validate

SIM = FIX / "sim"


def model(name):
    return json.loads((SIM / f"{name}.model.json").read_text(encoding="utf-8"))


class AnalyticCasesTests(unittest.TestCase):
    """Cada número esperado está calculado a mano con la fórmula declarada."""

    def test_led_nominal_and_corners(self):
        r = simulate.run(model("led-r1-d1"))
        self.assertEqual(r["result"], "executed")
        self.assertAlmostEqual(r["nominal"]["I"], (3.3 - 2.0) / 100, places=12)        # 13 mA
        self.assertAlmostEqual(r["nominal"]["P_R"], 0.013 ** 2 * 100, places=12)        # 16,9 mW
        ex = r["corners"]["extremes"]["I"]
        r_cold = 99 * (1 + 100e-6 * (-10 - 25))     # R mínima a −10 °C con +100 ppm/°C
        r_hot = 101 * (1 + 100e-6 * (50 - 25))      # R máxima a 50 °C
        self.assertAlmostEqual(ex["max"], (3.3 * 1.05 - 1.8) / r_cold, places=12)
        self.assertAlmostEqual(ex["min"], (3.3 * 0.95 - 2.2) / r_hot, places=12)
        self.assertEqual(ex["maxAt"], {"Vs": "max", "R": "min", "Vf": "min", "T": -10.0})
        self.assertEqual(ex["minAt"], {"Vs": "min", "R": "max", "Vf": "max", "T": 50.0})
        self.assertEqual(r["corners"]["count"], 2 ** 3 * 2)

    def test_divider_worst_case_and_load_sweep(self):
        r = simulate.run(model("divider-load"))
        ex = r["corners"]["extremes"]["Vout"]
        self.assertAlmostEqual(ex["max"], 5 * 10100 / (9900 + 10100), places=12)   # 2,525 V
        self.assertAlmostEqual(ex["min"], 5 * 9900 / (10100 + 9900), places=12)    # 2,475 V
        rows = {x["value"]: x["Vout"] for x in r["sweep"]["rows"]}
        self.assertAlmostEqual(rows["open"], 2.5, places=12)
        self.assertAlmostEqual(rows[10000.0], 5 * 5000 / 15000, places=12)          # carga igual a R2
        self.assertAlmostEqual(rows[1000.0], 5 * (10000 * 1000 / 11000) / (10000 + 10000 * 1000 / 11000), places=12)
        self.assertTrue(all(a > b for a, b in zip(list(rows.values()), list(rows.values())[1:])))  # más carga, menos tensión

    def test_rc_cutoff_and_out_of_limit_corner(self):
        r = simulate.run(model("rc-lowpass"))
        self.assertAlmostEqual(r["nominal"]["fc"], 1 / (2 * math.pi * 10000 * 1e-7), places=9)   # 159,155 Hz
        self.assertAlmostEqual(r["nominal"]["tau"], 1e-3, places=15)
        (chk,) = r["specChecks"]
        self.assertEqual(chk["status"], "outside_limits_in_model")  # la esquina rápida supera 190 Hz
        self.assertLess(chk["marginMax"], 0)
        self.assertGreater(chk["marginMin"], 0)
        # 5000 muestras no alcanzan la esquina (R mín, C mín y frío a la vez): el resultado lo advierte.
        mc = r["monteCarlo"]
        self.assertEqual(mc["fractionWithinSpecsInModel"], 1.0)
        self.assertTrue(mc["cornerDisagreement"])
        self.assertIn("Manda el análisis de esquinas", mc["cornerDisagreementNote"])
        self.assertLess(mc["stats"]["fc"]["max"], r["corners"]["extremes"]["fc"]["max"])
        self.assertFalse(simulate.run(model("led-r1-d1"))["monteCarlo"]["cornerDisagreement"])

    def test_thermal_lumped_model_and_derating(self):
        r = simulate.run(model("led-r1-d1"))
        th = r["thermal"]
        p = r["corners"]["extremes"]["P_R"]["max"]
        self.assertAlmostEqual(th["tjWorstC"], 50 + p * 250, places=12)
        self.assertEqual(th["status"], "within_limit_in_model")
        self.assertEqual(th["derating"]["allowedPowerAtAmbientMaxW"], 0.1)   # 50 °C < 70 °C: sin reducción
        hot = model("led-r1-d1")
        hot["environment"]["tempMaxC"] = 150
        d = simulate.run(hot)["thermal"]["derating"]
        self.assertAlmostEqual(d["allowedPowerAtAmbientMaxW"], 0.1 * (155 - 150) / (155 - 70), places=12)
        self.assertEqual(d["status"], "outside_derating_in_model")

    def test_monte_carlo_is_seeded_and_bounded_by_the_corners(self):
        a, b = simulate.run(model("led-r1-d1")), simulate.run(model("led-r1-d1"))
        self.assertEqual(a["monteCarlo"], b["monteCarlo"])
        other = model("led-r1-d1")
        other["monteCarlo"]["seed"] += 1
        self.assertNotEqual(simulate.run(other)["monteCarlo"]["stats"], a["monteCarlo"]["stats"])
        st, ex = a["monteCarlo"]["stats"]["I"], a["corners"]["extremes"]["I"]
        self.assertGreaterEqual(st["min"], ex["min"])
        self.assertLessEqual(st["max"], ex["max"])
        self.assertAlmostEqual(st["mean"], a["nominal"]["I"], delta=0.0005)
        self.assertEqual(a["monteCarlo"]["samples"], 20000)


class ExplicitModelTests(unittest.TestCase):
    def test_fixture_models_and_results_validate_against_schemas(self):
        ms = json.loads((SCHEMA / "sim-model.v1.schema.json").read_text(encoding="utf-8"))
        rs = json.loads((SCHEMA / "sim-result.v1.schema.json").read_text(encoding="utf-8"))
        for p in sorted(SIM.glob("*.model.json")):
            with self.subTest(model=p.name):
                m = json.loads(p.read_text(encoding="utf-8"))
                errs = validate(m, ms)
                if p.name in ("led-no-theta.model.json", "led-missing-vf.model.json"):
                    pass  # casos negativos: el esquema o el ejecutor deben rechazarlos
                else:
                    self.assertEqual(errs, [])
                self.assertEqual(validate(simulate.run(m), rs), [])

    def test_missing_parameter_is_not_executed_never_defaulted(self):
        r = simulate.run(model("led-missing-vf"))
        self.assertEqual(r["result"], "not_executed")
        self.assertIn("Vf", r["notExecutedReason"])
        self.assertNotIn("nominal", r)
        self.assertTrue(r["requiresBench"])

    def test_missing_theta_keeps_electrical_result_but_not_thermal(self):
        r = simulate.run(model("led-no-theta"))
        self.assertEqual(r["result"], "executed")
        self.assertEqual(r["thermal"]["result"], "not_executed")
        self.assertIn("no se usa un valor típico", r["thermal"]["notExecutedReason"])
        self.assertNotIn("tjWorstC", r["thermal"])

    def test_every_missing_declaration_blocks_execution(self):
        base = model("led-r1-d1")
        mutations = {
            "sin fuente": lambda m: m["parameters"]["R"].pop("source"),
            "sin nivel de fuente": lambda m: m["parameters"]["R"].pop("sourceLevel"),
            "nivel inventado": lambda m: m["parameters"]["R"].update(sourceLevel="seguro"),
            "sin tolerancia": lambda m: m["parameters"]["R"].pop("tolerance"),
            "sin temperatura": lambda m: m["environment"].pop("tempMaxC"),
            "sin fuente de ambiente": lambda m: m["environment"].pop("source"),
            "sin semilla": lambda m: m["monteCarlo"].pop("seed"),
            "demasiadas muestras": lambda m: m["monteCarlo"].update(samples=10 ** 7),
            "distribución desconocida": lambda m: m["monteCarlo"].update(distribution="gauss"),
            "circuito desconocido": lambda m: m.update(circuit="buck_converter"),
            "esquema desconocido": lambda m: m.update(schema="otro"),
            "barrido de parámetro inexistente": lambda m: m["sweep"].update(param="Rx"),
        }
        for label, mutate in mutations.items():
            with self.subTest(case=label):
                m = copy.deepcopy(base)
                mutate(m)
                r = simulate.run(m)
                self.assertEqual(r["result"], "not_executed", label)
                self.assertTrue(r["notExecutedReason"])

    def test_limit_without_source_is_not_checked(self):
        m = model("led-r1-d1")
        del m["specs"]["I"]["source"]
        m["specs"]["Vx"] = {"max": 1, "source": "x"}
        checks = {c["output"]: c for c in simulate.run(m)["specChecks"]}
        self.assertEqual(checks["I"]["status"], "not_executed")
        self.assertEqual(checks["Vx"]["status"], "not_executed")
        self.assertEqual(checks["P_R"]["status"], "within_limits_in_model")

    def test_results_never_claim_more_than_a_model(self):
        r = simulate.run(model("led-r1-d1"))
        self.assertEqual((r["level"], r["notAGuarantee"]), ("simulation_model", True))
        self.assertGreaterEqual(len(r["requiresBench"]), 4)
        self.assertIn("Curva I–V real del LED", r["requiresBench"][0])
        self.assertEqual(r["sourceLevels"], ["fixture"])
        self.assertIn("no respalda una decisión de diseño", r["sourceWarning"])
        self.assertEqual(r["ngspiceCrossCheck"]["result"], "not_executed")
        text = json.dumps(r, ensure_ascii=False).lower()
        for banned in ('"pass"', '"passed"', '"aprobado"', "garantiza", "certific"):
            self.assertNotIn(banned, text)
        statuses = {c["status"] for c in r["specChecks"]}
        self.assertTrue(statuses <= {"within_limits_in_model", "outside_limits_in_model", "not_executed"})

    def test_manufacturer_level_sources_remove_the_warning(self):
        m = model("divider-load")
        for p in m["parameters"].values():
            p["sourceLevel"] = "fabricante"
        self.assertIsNone(simulate.run(m)["sourceWarning"])

    def test_cli_exit_codes(self):
        code, out, _ = cli("simulate", str(SIM / "led-r1-d1.model.json"))
        self.assertEqual((code, json.loads(out)["result"]), (0, "executed"))
        code, out, _ = cli("simulate", str(SIM / "led-missing-vf.model.json"))
        self.assertEqual((code, json.loads(out)["result"]), (2, "not_executed"))


class StressTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fix_listing = sorted(str(p.relative_to(FIX)) for p in FIX.rglob("*") if p.is_file())
        cls.res = stress.run(DEMO_A, sizes=[10, 200, 2000], engine_sizes=[])

    def test_volume_parses_and_counts_match(self):
        rows = self.res["volume"]
        self.assertEqual([r["footprints"] for r in rows], [10, 200, 2000])
        for r in rows:
            with self.subTest(n=r["footprints"]):
                self.assertEqual((r["status"], r["countsOk"]), ("parsed", True))
                self.assertGreater(r["MBperS"], 0.5)   # holgado: mide que no hay regresión cuadrática
                self.assertLess(r["interpretS"], 20)
        self.assertGreater(rows[2]["bytes"], 1_000_000)

    def test_parse_time_grows_about_linearly(self):
        rows = self.res["volume"]
        per_byte_small = rows[1]["interpretS"] / rows[1]["bytes"]
        per_byte_big = rows[2]["interpretS"] / rows[2]["bytes"]
        self.assertLess(per_byte_big, per_byte_small * 5)

    def test_all_file_set_combinations_are_reported(self):
        combos = self.res["combinations"]
        self.assertEqual(len(combos), 14)  # 7 subconjuntos × {carpeta, ZIP}
        for c in combos:
            with self.subTest(files=c["files"], mode=c["mode"]):
                self.assertTrue(c["project"])
                self.assertEqual(c["rulesHash"], "pro" in c["files"])  # sin proyecto no hay rulesHash
                self.assertEqual("files.board" in c["missing"], "pcb" not in c["files"])
                self.assertIn("files.rules", c["missing"])
        by = {(tuple(c["files"]), c["mode"]): c for c in combos}
        for files in {tuple(c["files"]) for c in combos}:
            self.assertEqual(by[(files, "dir")]["missing"], by[(files, "zip")]["missing"])

    def test_hostile_inputs_are_all_rejected_with_stable_codes(self):
        self.assertTrue(self.res["hostileAllOk"], [h for h in self.res["hostile"] if not h["ok"]])
        self.assertEqual(len(self.res["hostile"]), 12)

    def test_limits_are_a_result_not_a_crash(self):
        from pcbfi import sexpr
        old = sexpr.LIMITS["max_nodes"]
        sexpr.LIMITS["max_nodes"] = 5000
        try:
            with tempfile.TemporaryDirectory() as d:
                rows = stress.volume([10, 500], Path(d))
        finally:
            sexpr.LIMITS["max_nodes"] = old
        self.assertEqual(rows[0]["status"], "parsed")
        self.assertEqual((rows[1]["status"], rows[1]["errorCode"], rows[1]["limitHit"]), ("invalid", "sexpr_too_many_nodes", "too_many_nodes"))

    def test_stress_is_non_destructive(self):
        self.assertEqual(sorted(str(p.relative_to(FIX)) for p in FIX.rglob("*") if p.is_file()), self.fix_listing)
        self.assertEqual(self.res["engineScaling"]["result"], "not_executed")
        self.assertIn("carpeta temporal", self.res["nonDestructive"])

    def test_synthetic_board_is_deterministic_and_benign(self):
        a, b = stress.synthetic_board(50, 50), stress.synthetic_board(50, 50)
        self.assertEqual(a, b)
        self.assertNotIn("kicad_jobset", a)

    @unittest.skipUnless(CLI, ENGINE_REASON)
    def test_engine_scaling_reports_time_and_truncation(self):
        with tempfile.TemporaryDirectory() as d:
            r = stress.engine_scaling([10, 250], Path(d), None)
        self.assertEqual(r["result"], "executed")
        small, big = r["rows"]
        self.assertEqual((small["result"], small["byRuleCode"]["track_dangling"], small["truncationSuspected"]), ("findings", 10, []))
        self.assertEqual(small["unconnected"], small["expectedByConstruction"]["unconnected_items"])
        self.assertLess(big["byRuleCode"]["track_dangling"], big["expectedByConstruction"]["track_dangling"])
        self.assertTrue(big["truncationSuspected"])
        self.assertGreater(big["durationMs"], 0)


if __name__ == "__main__":
    unittest.main()
