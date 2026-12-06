"""Predicción beta-binomial para placas distintas de una revisión y protocolo."""
import argparse
import csv
import hashlib
import io
import json
import math
from pathlib import Path

from scipy import __version__ as scipy_version
from scipy.stats import beta


def analizar(archivo, alfa, beta_previa, meta):
    if not all(math.isfinite(x) and x > 0 for x in (alfa, beta_previa)):
        raise ValueError("Los dos parámetros del prior deben ser positivos y finitos.")
    if meta is not None and not 0 < meta < 1:
        raise ValueError("La meta debe ser una probabilidad entre cero y uno.")

    datos = archivo.read_bytes()
    lector = csv.DictReader(io.StringIO(datos.decode("utf-8-sig"), newline=""), strict=True)
    campos = ["origen", "revision", "protocolo", "placa", "resultado"]
    if sorted(lector.fieldnames or []) != sorted(campos):
        raise ValueError("Se esperan las columnas " + ",".join(campos))
    cohorte = None
    placas = set()
    pasan = 0
    for fila in lector:
        if None in fila or any(not (fila[k] or "").strip() for k in campos):
            raise ValueError(f"Fila {lector.line_num} incompleta o irregular.")
        origen, revision, protocolo, placa, resultado = (fila[k].strip() for k in campos)
        if origen not in ("banco", "sintetico"):
            raise ValueError("Usa banco para mediciones físicas o sintetico para una demostración.")
        if cohorte is None:
            cohorte = (origen, revision, protocolo)
        if cohorte != (origen, revision, protocolo):
            raise ValueError("La actualización requiere el mismo origen, revisión y protocolo.")
        if placa in placas:
            raise ValueError(f"Unidad repetida en la fila {lector.line_num}.")
        if resultado not in ("pasa", "falla"):
            raise ValueError(f"Resultado sin resolver en la fila {lector.line_num}. Revisa su efecto antes de inferir.")
        placas.add(placa)
        pasan += resultado == "pasa"
    if not placas:
        raise ValueError("Sin placas observadas. Para planificación usa la distribución previa.")
    fallan = len(placas) - pasan
    a, b = alfa + pasan, beta_previa + fallan
    intervalo = beta.ppf([0.025, 0.975], a, b).tolist()
    informe = {
        "scipy": scipy_version, "origen": cohorte[0], "revision": cohorte[1], "protocolo": cohorte[2],
        "datos_sha256": hashlib.sha256(datos).hexdigest(),
        "pasan": pasan, "fallan": fallan, "previa_beta": [alfa, beta_previa],
        "posterior_beta": [a, b], "prob_pasa_proxima_placa": a / (a + b),
        "intervalo_creible_95_tasa_aprobacion": intervalo,
    }
    if meta is not None:
        informe["meta_tasa_aprobacion"] = meta
        informe["prob_posterior_tasa_supera_meta"] = float(beta.sf(meta, a, b))
    return informe


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archivo", type=Path)
    parser.add_argument("--alfa", type=float, required=True, help="Primer parámetro de la previa Beta para aprobación")
    parser.add_argument("--beta", type=float, required=True, help="Segundo parámetro de la previa Beta para aprobación")
    parser.add_argument("--meta", type=float, help="Tasa de aprobación objetivo, por ejemplo 0.95")
    args = parser.parse_args()
    try:
        print(json.dumps(analizar(args.archivo, args.alfa, args.beta, args.meta), indent=2, allow_nan=False))
    except (ValueError, OSError, csv.Error) as error:
        parser.exit(2, f"{error}\n")
