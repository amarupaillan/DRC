"""Comprueba expansión lineal libre con referencias en unidades SI."""
import argparse
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--control-eje", action="store_true",
                        help="aplica el coeficiente X al espesor del laminado")
    argumentos = parser.parse_args()
    ruta = Path(__file__).resolve().parent / "fixtures" / "expansion.json"
    fixture = json.loads(ruta.read_text(encoding="utf-8"))
    control = fixture["control_negativo"]
    tolerancia = fixture["tolerancia_absoluta_m"]
    resultados = []
    for caso in fixture["casos"]:
        coeficiente = caso["coeficiente_por_K"]
        if argumentos.control_eje and caso["id"] == control["caso"]:
            coeficiente = control["coeficiente_sustituto_por_K"]
        calculado = coeficiente * caso["longitud_inicial_m"] * caso["incremento_temperatura_K"]
        error = abs(calculado - caso["esperado_m"])
        resultados.append({
            "caso": caso["id"],
            "coeficiente_usado_por_K": coeficiente,
            "observado_m": calculado,
            "esperado_m": caso["esperado_m"],
            "error_absoluto_m": error,
            "cumple": error <= tolerancia,
        })
    cumple = all(resultado["cumple"] for resultado in resultados)
    print(json.dumps({
        "id": "MAT-01",
        "modo": "control_eje" if argumentos.control_eje else "nominal",
        "tolerancia_absoluta_m": tolerancia,
        "resultados": resultados,
        "cumple": cumple,
    }, ensure_ascii=False, indent=2, allow_nan=False))
    return 0 if cumple else 1


if __name__ == "__main__":
    raise SystemExit(main())
