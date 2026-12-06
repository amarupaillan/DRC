"""Contrasta los vectores con la tabla de sucesores. Solo modela estados por flanco."""
import json
from pathlib import Path
import sys

VECTORES = Path(__file__).with_name("vectores.txt")
SUCESOR = (1, 2, 3, 3)


def comprobar(filas, atascada):
    estado = None
    for ciclo, (rst, orden, esperado) in enumerate(filas, 1):
        if rst:
            estado = 0
        elif orden or atascada:
            estado = SUCESOR[estado]
        if estado != esperado:
            return {"ciclo": ciclo, "esperado": esperado, "observado": estado}
    return None


def main():
    filas = [tuple(map(int, linea.split())) for linea in VECTORES.read_text().splitlines()]
    if len(filas) != 13 or filas[0] != (1, 1, 0):
        raise ValueError("El juego debe comenzar con reset y contener 13 flancos")
    for rst, orden, esperado in filas:
        if rst not in (0, 1) or orden not in (0, 1) or not 0 <= esperado <= 3:
            raise ValueError("Vector fuera del dominio")
    nominal = comprobar(filas, False)
    negativo = comprobar(filas, True)
    aceptado = nominal is None and negativo == {"ciclo": 3, "esperado": 1, "observado": 2}
    print(json.dumps({
        "alcance": "modelo discreto de referencia en Python",
        "python": sys.version.split()[0],
        "flancos_nominales_del_modelo": len(filas),
        "primera_discrepancia_nominal": nominal,
        "primera_discrepancia_control_negativo": negativo,
        "aceptado": aceptado,
    }, ensure_ascii=False, indent=2))
    return 0 if aceptado else 1


if __name__ == "__main__":
    sys.exit(main())
