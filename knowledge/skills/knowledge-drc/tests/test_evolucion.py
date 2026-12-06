"""Pruebas del contrato común y la filiación entre generaciones."""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import evolucion
import modelo_encaje as modelo


class EvolucionTest(unittest.TestCase):
    def setUp(self):
        self.args = SimpleNamespace(semilla="met01", muestras=500, meta=0.99,
                                    generaciones=3, mejora_minima=200)

    def test_misma_prueba_en_todas_las_revisiones(self):
        def controles(variante):
            return {"arranque": True, "temperatura": True} if variante == modelo.BASE else {"arranque": True}
        with patch.object(modelo, "controles", controles), self.assertRaisesRegex(ValueError, "incomparables"):
            evolucion.ejecutar(modelo, self.args)

    def test_filiacion_y_reserva(self):
        corrida = evolucion.ejecutar(modelo, self.args)
        anterior = corrida["base"]["revision"]
        vistos = {anterior}
        for ronda in corrida["historial"]:
            self.assertEqual(ronda["padre"]["revision"], anterior)
            hijas = {x["revision"] for x in ronda["candidatas"]}
            self.assertEqual(len(hijas), 10)
            self.assertTrue(vistos.isdisjoint(hijas))
            vistos.update(hijas)
            self.assertIn(ronda["elegida"], hijas)
            self.assertTrue(all(x["admisible"] for x in ronda["confirmacion"]))
            anterior = ronda["elegida"]
        self.assertEqual(len(vistos), 31)
        self.assertEqual(corrida["seleccion"], anterior)
        self.assertEqual(corrida["reserva_final"]["objetivo"], 10015000)
        self.assertTrue(any(not x["admisible"] for x in corrida["historial"][-1]["candidatas"]))

    def test_mejora_inferior_a_resolucion(self):
        self.args.mejora_minima = 2500
        corrida = evolucion.ejecutar(modelo, self.args)
        self.assertEqual(corrida["seleccion"], corrida["base"]["revision"])
        self.assertEqual(corrida["parada"], "sin_mejora_admisible")

    def test_reserva_adversa_retira_seleccion(self):
        # La primera realización de cada lote identifica la reserva de la prueba.
        import random
        token = random.Random(self.args.semilla + "/reserva-final").random()
        self.args.muestras = 10
        self.args.meta = 0.6
        with patch.object(modelo, "escenario", lambda rng: rng.random()), \
             patch.object(modelo, "controles", lambda v: {"control": True}), \
             patch.object(modelo, "cumple", lambda v, x: x != token):
            corrida = evolucion.ejecutar(modelo, self.args)
        self.assertTrue(corrida["historial"][-1]["elegida"])
        self.assertFalse(corrida["reserva_final"]["admisible"])
        self.assertIsNone(corrida["seleccion"])


if __name__ == "__main__":
    unittest.main()
