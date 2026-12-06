"""Ejemplo sintético MET-01. Minimiza el diámetro del agujero respetando el juego."""
import hashlib
import json
import math
import sys
from pathlib import Path

METROLOGIA = Path(__file__).resolve().parents[3] / "metrologia"
sys.path.insert(0, str(METROLOGIA))
from comprobar import diametros_um, juego

ficha = json.loads((METROLOGIA / "fixture.json").read_text())
diametros = diametros_um(ficha["unidad_dxf"])
BASE = {"diametro_nm": int(1000 * diametros["AGUJERO"])}
EJE = float(diametros["EJE"])
DESV = ficha["desviaciones_diametrales_um"]
MINIMO, MAXIMO = ficha["requisito_juego_um"]
PERFIL = {"fuente": "knowledge/metrologia/",
          "sha256": {f: hashlib.sha256((METROLOGIA / f).read_bytes()).hexdigest()
                     for f in ("fixture.json", "seccion.dxf", "comprobar.py")},
          "objetivo": "minimizar diámetro nominal del agujero (nm)",
          "supuestos": "Sección XY ideal. Desviaciones uniformes independientes (exploratorias).",
          "nivel": "simulación dimensional sobre fixture sintético"}


def proponer(padre):
    for paso in range(1, 11):
        yield {"diametro_nm": padre["diametro_nm"] - 200 * paso}


def objetivo(variante):
    return variante["diametro_nm"]


def estado_accion(padre, hija):
    # Estado discreto por margen de peor caso; acción por tamaño de reducción.
    margen = objetivo(padre) / 1000 + min(DESV["AGUJERO"]) - EJE - max(DESV["EJE"]) - MINIMO
    return f"margen_banda_5um_{math.floor(margen / 5)}", f"reducir_{objetivo(padre) - objetivo(hija)}nm"


def escenario(rng):
    return rng.uniform(*DESV["AGUJERO"]), rng.uniform(*DESV["EJE"])


def cumple(variante, desvios):
    agujero, eje = desvios
    valor = juego(objetivo(variante) / 1000 + agujero, EJE + eje)
    return MINIMO <= valor <= MAXIMO


def controles(variante):
    return {"cuatro_esquinas_MET_01": all(cumple(variante, (a, e))
            for a in DESV["AGUJERO"] for e in DESV["EJE"])}
