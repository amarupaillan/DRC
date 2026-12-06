"""Regresiones de interpretación, trazabilidad y aprendizaje a través de la CLI pública."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
ESTACIONES_CLI = ROOT / "plataforma/src/estaciones/multiestacion.py"
PCB_CLI = ROOT / "plataforma/src/pcb/cli.ts"
sys.path.insert(0, str(ROOT / "plataforma/src/estaciones"))
from inversa import ficha_divisor, patrones, subhojas
from senales import touchstone, tabla_con_cobertura
from ondas import vcd
from motor_spice import preparar, biblioteca


class Estaciones(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.w = Path(t.name).resolve()
        self.env = {**os.environ, "DRC_STATE_DIR": str(self.w / "estado")}

    def cmd(self, rc, *args, env=None):
        if args[0] in {"multiestacion", "tareas", "aprender-perfil"}:
            command = [sys.executable, "-B", str(ESTACIONES_CLI)]
        else:
            command = ["node", str(PCB_CLI)]
        r = subprocess.run(
            [*command, *map(str, args)],
            env=env or self.env,
            capture_output=True,
            text=True,
            timeout=90,
        )
        self.assertEqual(rc, r.returncode, r.stdout[-1000:] + r.stderr)
        return json.loads(r.stdout if r.stdout else r.stderr)

    def guardar(self, p, j):
        p.write_text(json.dumps(j))
        return p

    def test_cruce_unidades_origen_y_umbral(self):
        src = self.w / "caso"
        src.mkdir()
        (src / "a.txt").write_text("t[ms],v[mV]\n0,3200\n2,3200\n")
        (src / "b.tsv").write_text("t[s]\ti[mA]\n0\t4\n0.001\t10\n0.002\t7\n")
        plan = {
            "version": 1,
            "condiciones": "Mismo reloj, fuente y carga",
            "combinar": [
                {
                    "nombre": "p",
                    "a": ["a.txt", "v"],
                    "b": ["b.tsv", "i"],
                    "operacion": "potencia",
                    "alineacion": "lineal",
                }
            ],
            "requisitos": [
                {
                    "id": "P",
                    "senal": ["@", "p"],
                    "metrica": "max",
                    "unidad": "mW",
                    "max": 31,
                    "origen": "control",
                }
            ],
        }
        p = self.guardar(self.w / "plan.json", plan)
        r = self.cmd(1, "multiestacion", src, self.w / "a", p)
        self.assertAlmostEqual(r["requisitos"][0]["observado"], 32)
        self.assertFalse(r["tareas"])
        plan["combinar"][0]["alineacion"] = "exacta"
        self.guardar(p, plan)
        r = self.cmd(3, "multiestacion", src, self.w / "b", p)
        self.assertEqual(r["requisitos"][0]["estado"], "pendiente")
        self.assertEqual(len(r["tareas"]), 2)

    def test_recuperar_columna_y_perfil_persistente(self):
        s, g = tabla_con_cobertura("t[s],a[V],b[?]\n0,1,4\n1,2,5\n")
        self.assertEqual(s["a"]["y"], [1, 2])
        self.assertTrue(g)
        archivo = self.w / "real.banco"
        archivo.write_text("T|ADC\n0|1200\n1|1500\n")
        otro = self.w / "mal.banco"
        otro.write_text("T|ADC\n0|1200\n1|1800\n")
        p = self.guardar(
            self.w / "p.json",
            {
                "extension": ".banco",
                "separador": "|",
                "cabecera": ["T", "ADC"],
                "columnas": [
                    {"nombre": "t", "unidad": "ms"},
                    {"nombre": "v", "unidad": "mV"},
                ],
                "control": {
                    "senal": "v",
                    "metrica": "ultimo",
                    "unidad": "V",
                    "esperado": 1.5,
                    "tolerancia": 0.001,
                },
            },
        )
        t = self.cmd(3, "multiestacion", archivo, self.w / "a")["tareas"][0]["id"]
        self.cmd(0, "tareas", "tomar", t, "evaluador")
        self.cmd(2, "tareas", "tomar", t, "otro")
        self.cmd(3, "multiestacion", archivo, self.w / "b")
        actual = self.cmd(0, "tareas", "ver", t)
        self.assertEqual(actual["ocurrencias"], 2)
        self.assertEqual(actual["responsable"], "evaluador")
        self.cmd(2, "aprender-perfil", p, archivo, archivo)
        self.cmd(0, "aprender-perfil", p, archivo, otro)
        r = self.cmd(0, "multiestacion", archivo, self.w / "c")
        self.assertEqual(r["tareas"][0]["estado"], "resuelta")
        self.assertEqual(r["tareas"][0]["id"], t)

    def test_recurso_ausente_y_archivo_declarado_malformado(self):
        f = self.w / "b.csv"
        t = self.cmd(3, "multiestacion", f, self.w / "a")["tareas"][0]["id"]
        f.write_text("t[s],x[V]\n0,3\n")
        self.cmd(0, "multiestacion", f, self.w / "b")
        self.assertEqual(self.cmd(0, "tareas", "ver", t)["estado"], "resuelta")
        src = self.w / "lote"
        src.mkdir()
        shutil.copyfile(f, src / "ok.csv")
        self.guardar(
            src / "mal.json",
            {"$schema": "https://schemas.kicad.org/erc.v1.json", "sheets": [7]},
        )
        r = self.cmd(3, "multiestacion", src, self.w / "c")
        docs = json.loads(Path(r["informe"]).read_text())["entradas"]
        self.assertEqual([d["estado"] for d in docs], ["pendiente", "interpretado"])

    def test_modelo_con_respaldo_y_hash(self):
        src = self.w / "lote"
        src.mkdir()
        (src / "m.cir").write_text(
            "Divisor\nV1 a 0 4\nR1 a b 1k\nR2 b 0 1k\n.op\n.end\n"
        )
        f = src / "rep.csv"
        f.write_text("t[muestra],out[V]\n0,2\n")
        import hashlib

        plan = {
            "version": 1,
            "alternativas": [
                {
                    "destino": ["m.cir", "op:v(b)"],
                    "fuente": ["rep.csv", "out"],
                    "sha256_fuente": hashlib.sha256(f.read_bytes()).hexdigest(),
                    "condicion": "Mismo circuito declarado para la prueba",
                }
            ],
            "requisitos": [
                {
                    "id": "dc",
                    "senal": ["m.cir", "op:v(b)"],
                    "metrica": "ultimo",
                    "unidad": "V",
                    "min": 1.99,
                    "max": 2.01,
                    "origen": "control",
                }
            ],
        }
        pp = self.guardar(self.w / "p.json", plan)
        env = {**self.env, "NGSPICE_LIBRARY": str(self.w / "no-existe")}
        r = self.cmd(3, "multiestacion", src, self.w / "a", pp, env=env)
        self.assertEqual(r["requisitos"][0]["estado"], "cumple")
        j = json.loads(Path(r["informe"]).read_text())
        self.assertEqual(
            j["alternativas"][0]["estado"], "sustituida_con_evidencia_importada"
        )
        f.write_text("t[muestra],out[V]\n0,3\n")
        r = self.cmd(3, "multiestacion", src, self.w / "b", pp, env=env)
        self.assertEqual(r["requisitos"][0]["estado"], "pendiente")

    def test_formatos_rf_y_digital(self):
        s, _ = touchstone("# MHz S DB R 50\n100 -9 0 -6 90 -20 0 -10 0", 2)
        self.assertAlmostEqual(s["S21"]["y"][0], 10 ** (-6 / 20))
        self.assertEqual(s["S21.fase"]["y"], [90])
        self.assertEqual(s["S21"]["x"], [1e8])
        tr = vcd(
            "$timescale 1 ns $end $scope module x $end $var wire 1 ! clk $end $upscope $end $enddefinitions $end #0 x! #4 1! #6 0! #8"
        )
        self.assertAlmostEqual(tr["variables"][0]["tiempo_indefinido_s"], 4e-9)
        self.assertEqual(tr["variables"][0]["eventos"], 2)
        with self.assertRaises(ValueError):
            touchstone("# GHz S RI R 50\n1 3 4 5", 2)
        with self.assertRaises(ValueError):
            preparar("Modelo\nV1 in 0 1\n.control\n.endc\n.end")

    def test_nodos_y_puertos_protegidos(self):
        c = lambda r: {
            "valor": r,
            "huella": "Resistor_SMD:R_0805",
            "dnp": False,
            "excluir_bom": False,
        }
        inv = {
            "componentes": {k: c("1k") for k in ("R1", "R2", "R3")},
            "pines": {
                "R1.1": "VIN",
                "R1.2": "T",
                "R2.1": "T",
                "R2.2": "OUT",
                "R3.1": "OUT",
                "R3.2": "GND",
            },
        }
        d = patrones(inv, ["T"])
        h = next(h for h in d["patrones"] if h["nodo_intermedio"] == "T")
        self.assertNotIn("propuesta", h)
        pet = {
            "puertos": {"entrada": "VIN", "salida": "OUT", "retorno": "GND"},
            "condiciones": {
                k: 0
                for k in (
                    "valores_permitidos_ohm",
                    "vin_V",
                    "carga_ohm",
                    "tolerancia_rel",
                    "salida_V",
                    "potencia_max_W",
                    "tension_max_resistor_V",
                )
            },
        }
        with self.assertRaisesRegex(ValueError, "protegido"):
            ficha_divisor(inv, pet, ["T"])
        inv["componentes"]["TP2"] = dict(c("TP"), excluir_bom=True)
        inv["pines"]["TP2.1"] = "T"
        with self.assertRaises(ValueError):
            ficha_divisor(inv, pet, [])
        self.assertFalse(
            any(h.get("nodo_intermedio") == "T" for h in patrones(inv)["patrones"])
        )
        inv["pines"] = {
            "R1.1": "VIN",
            "R1.2": "OUT",
            "R2.1": "OUT",
            "R2.2": "VIN",
            "R3.1": "OUT",
            "R3.2": "GND",
            "TP2.1": "OUT",
        }
        h = next(
            h for h in patrones(inv)["patrones"] if h["tipo"] == "resistores_paralelo"
        )
        self.assertEqual(h["propuesta"]["resistor_ohm"], 500)
        self.assertEqual(
            subhojas('(kicad_sch (sheet (property "Sheetfile" "sub.kicad_sch")))'),
            ["sub.kicad_sch"],
        )

    def test_spice_real_y_paridad_adversa(self):
        try:
            biblioteca(os.getenv("NGSPICE_LIBRARY"))
        except ValueError:
            self.skipTest("libngspice ausente")
        r = self.cmd(
            0,
            "multiestacion",
            ROOT / "knowledge/electronica/fixtures/divisor_rc.cir",
            self.w / "sp",
        )
        ss = json.loads(Path(r["informe"]).read_text())["entradas"][0]["senales"]
        self.assertAlmostEqual(ss["op:v(out)"]["ultimo"], 2)
        self.assertAlmostEqual(ss["ac:v(out).imag"]["ultimo"], -0.25)
        if not (
            shutil.which("kicad-cli")
            or Path("/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli").exists()
        ):
            self.skipTest("KiCad ausente")
        f = self.cmd(0, "ejemplo")
        self.cmd(0, "crear", self.guardar(self.w / "f.json", f), self.w / "rev")
        pcb = self.w / "rev/cad/board.kicad_pcb"
        plan = {
            "version": 1,
            "reconstruir_divisor": {
                "archivo": pcb.name,
                "puertos": {"entrada": "/VIN", "salida": "/VOUT", "retorno": "/GND"},
                "limite": 3,
                "condiciones": {
                    k: v
                    for k, v in f.items()
                    if k not in ("superiores_ohm", "inferior_ohm")
                },
            },
        }
        p = self.guardar(self.w / "plan.json", plan)
        original = pcb.read_text()
        self.assertIn('(property "Value" "1000"', original)
        pcb.write_text(
            original.replace('(property "Value" "1000"', '(property "Value" "1234"', 1)
        )
        r = self.cmd(1, "multiestacion", pcb, self.w / "bad", p)
        j = json.loads(Path(r["informe"]).read_text())
        self.assertEqual(j["reconstruccion"]["estado"], "pendiente")
        self.assertIn("conciliar_topologia", {t["alcance"] for t in j["tareas"]})
        self.assertFalse((self.w / "bad/variantes").exists())
        pcb.write_text(original)
        r = self.cmd(0, "multiestacion", pcb, self.w / "good", p)
        j = json.loads(Path(r["informe"]).read_text())
        self.assertEqual(j["reconstruccion"]["parada"], "minimo_de_la_familia")
        self.assertEqual(
            j["reconstruccion"]["inventario"]["origen"], "inventario_placa"
        )
        self.assertFalse(self.cmd(0, "tareas", "listar", "asignada"))


if __name__ == "__main__":
    unittest.main()
