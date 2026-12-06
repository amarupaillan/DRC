"""Contrasta los dos procesos con resultados manuales y evidencia publicada."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

BASE = Path(__file__).resolve().parent


class PruebaEncaje(unittest.TestCase):
    def ejecutar(self, nombre, argumentos, codigo):
        proceso = subprocess.run([sys.executable, "-B", str(BASE / "comprobar.py"), *argumentos],
                                 capture_output=True, text=True)
        self.assertEqual(proceso.returncode, codigo, proceso.stderr)
        observado = json.loads(proceso.stdout)
        publicado = json.loads((BASE / "evidencia" / (nombre + ".json")).read_text())
        self.assertEqual(observado, publicado)
        self.assertEqual(observado["codigo_salida"], codigo)
        return observado

    def test_positivo(self):
        reporte = self.ejecutar("positivo", [], 0)
        ajuste = reporte["MET-01"]
        self.assertEqual(ajuste["juego_nominal_um"], 40)
        self.assertEqual(ajuste["esquinas_um"], [40, 20, 60, 40])
        self.assertEqual(ajuste["extremos_um"], [20, 60])
        self.assertEqual(ajuste["sensibilidad_D_d"], [1, -1])
        self.assertTrue(ajuste["cumple_juego"])
        medida = reporte["MET-02"]
        self.assertEqual(medida["aceptacion_um"], [25, 55])
        self.assertEqual(medida["uc_para_r_menos1_0_mas1_um"], [7, 5, 1])
        self.assertEqual([(c["juego_um"], c["aceptado"]) for c in medida["observaciones"]],
                         [(40, True), (22, False), (25, True), (55, True), (56, False)])

    def test_mutacion(self):
        reporte = self.ejecutar("mutacion", ["--mutacion"], 1)
        ajuste = reporte["MET-01"]
        self.assertEqual(ajuste["juego_nominal_um"], 40)
        self.assertEqual(ajuste["extremos_um"], [-5, 60])
        self.assertFalse(ajuste["cumple_juego"])
        self.assertTrue(ajuste["cumple_sensibilidad"])
        self.assertTrue(reporte["MET-02"]["cumple_referencias"])


if __name__ == "__main__":
    unittest.main()
