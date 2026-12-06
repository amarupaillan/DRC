"""Resume un escenario de Monte Carlo de otro motor a partir de muestras por unidad."""
import argparse
import csv
import hashlib
import io
import json
import math
from collections import Counter
from pathlib import Path


def resumir(archivo, minimo, maximo):
    if not (math.isfinite(minimo) and math.isfinite(maximo) and minimo <= maximo):
        raise ValueError("Se requiere un intervalo de aceptación finito y ordenado.")
    datos = archivo.read_bytes()
    lector = csv.DictReader(io.StringIO(datos.decode("utf-8-sig"), newline=""), strict=True)
    campos = ["revision", "escenario", "metrica", "unidad", "muestra", "estado", "valor"]
    if sorted(lector.fieldnames or []) != sorted(campos):
        raise ValueError("Se esperan las columnas " + ",".join(campos))
    perfil = None
    ids = set()
    valores = []
    estados = Counter()
    for fila in lector:
        if None in fila or any(fila[k] is None for k in campos):
            raise ValueError(f"Fila {lector.line_num} irregular.")
        rev, escenario, metrica, unidad, muestra, estado, valor = (fila[k].strip() for k in campos)
        identidad = (rev, escenario, metrica, unidad)
        if not all(identidad) or not muestra or muestra in ids:
            raise ValueError(f"Identidad vacía o muestra repetida en la fila {lector.line_num}.")
        if perfil is not None and identidad != perfil:
            raise ValueError("Resume por separado cada revisión, escenario, métrica y unidad.")
        perfil = identidad
        ids.add(muestra)
        if estado == "completa":
            medida = float(valor)
            if not math.isfinite(medida):
                raise ValueError("Medida no finita.")
            valores.append(medida)
            estados["pasan" if minimo <= medida <= maximo else "fallan"] += 1
        elif estado in ("not_executed", "tool_error") and not valor:
            estados[estado] += 1
        else:
            raise ValueError(f"Estado o medida incompatible en la fila {lector.line_num}.")
    if not perfil:
        raise ValueError("No hay muestras.")
    total = len(ids)
    pasan = estados["pasan"]
    valores.sort()
    return {
        "origen": "simulacion", "datos_sha256": hashlib.sha256(datos).hexdigest(),
        **dict(zip(campos[:4], perfil)), "limites_inclusivos": [minimo, maximo],
        "previstas": total, "completas": len(valores),
        **{k: estados[k] for k in ("pasan", "fallan", "tool_error", "not_executed")},
        "fraccion_cumple_entre_completas": pasan / len(valores) if valores else None,
        "limites_fraccion_segun_indeterminadas": [pasan / total, 1 - estados["fallan"] / total],
        "percentiles_entre_completas": {
            k: valores[math.ceil(len(valores) * q) - 1] for k, q in (("p05", .05), ("p50", .5), ("p95", .95))
        } if valores else None,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archivo", type=Path)
    parser.add_argument("--min", type=float, required=True)
    parser.add_argument("--max", type=float, required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(resumir(args.archivo, args.min, args.max), indent=2, allow_nan=False))
    except (ValueError, OSError, csv.Error) as error:
        parser.exit(2, f"{error}\n")
