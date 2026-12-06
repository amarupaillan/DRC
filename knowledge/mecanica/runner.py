"""Comprobaciones sintéticas del voladizo. Ejecutar con Python 3 estándar."""

import argparse
import hashlib
import json
import math
import platform
import sys
from pathlib import Path


def integrar_flecha(longitud, rigidez, carga, tramos):
    paso = longitud / tramos
    giro = 0.0
    flecha = 0.0
    curvatura = -carga * longitud / rigidez
    for i in range(1, tramos + 1):
        siguiente_curvatura = -carga * (longitud - i * paso) / rigidez
        siguiente_giro = giro + paso * (curvatura + siguiente_curvatura) / 2
        flecha += paso * (giro + siguiente_giro) / 2
        curvatura, giro = siguiente_curvatura, siguiente_giro
    return flecha


def ejecutar(control):
    ruta = Path(__file__).resolve()
    datos = ruta.with_name("fixture.json").read_bytes()
    caso = json.loads(datos)
    p = caso["entradas"]
    longitud, ancho, alto = p["longitud_m"], p["ancho_m"], p["alto_m"]
    modulo, densidad = p["modulo_Pa"], p["densidad_kg_m3"]
    fuerza = p["carga_descendente_N"]
    minimo, maximo = p["extremos_ciclo_Pa"]
    if not all(math.isfinite(x) and x > 0 for x in (longitud, ancho, alto, modulo, densidad)):
        raise ValueError("Las dimensiones, el módulo y la densidad deben ser finitos y positivos.")
    if not all(math.isfinite(x) for x in (fuerza, minimo, maximo)) or minimo > maximo:
        raise ValueError("Revisar la carga y los extremos ordenados del ciclo.")
    area = ancho * alto
    inercia = ancho * alto**3 / 12
    rigidez = modulo * inercia
    momento = -fuerza * longitud
    tension = -momento * (alto / 2) / inercia
    flecha = -fuerza * longitud**3 / (3 * rigidez)
    resultados = {
        "area_m2": area,
        "inercia_m4": inercia,
        "reaccion_vertical_N": fuerza,
        "momento_interno_raiz_Nm": momento,
        "tension_superior_raiz_Pa": tension,
        "deformacion_superior_raiz": tension / modulo,
        "flecha_punta_m": flecha,
        "frecuencia_1_Hz": 1.875104**2 * math.sqrt(rigidez / (densidad * area)) / (2 * math.pi * longitud**2),
        "amplitud_Pa": (maximo - minimo) / 2,
        "tension_media_Pa": (maximo + minimo) / 2,
    }
    esperado = caso["esperado"]
    if resultados.keys() != esperado.keys():
        raise ValueError("Las magnitudes de referencia y de cálculo deben coincidir.")
    pruebas = {}
    for nombre, valor in resultados.items():
        tolerancia = 5e-5 if nombre == "frecuencia_1_Hz" else abs(esperado[nombre]) * 1e-12
        pruebas[nombre] = abs(valor - esperado[nombre]) <= tolerancia

    carga_integrada = -fuerza if control else fuerza
    mallas = [
        {"tramos": n, "flecha_m": integrar_flecha(longitud, rigidez, carga_integrada, n)}
        for n in (16, 32, 64)
    ]
    for malla in mallas:
        malla["error_absoluto_m"] = abs(malla["flecha_m"] - flecha)
    errores = [m["error_absoluto_m"] for m in mallas]
    pruebas["refinamiento_de_malla"] = errores[0] > errores[1] > errores[2]
    pruebas["acuerdo_flecha_64_tramos"] = errores[2] <= 2e-8
    aceptado = all(pruebas.values())
    return {
        "caso": caso["id"], "python": platform.python_version(),
        "sha256_runner": hashlib.sha256(ruta.read_bytes()).hexdigest(),
        "sha256_fixture": hashlib.sha256(datos).hexdigest(),
        "control_signo": control, "resultado": "aceptado" if aceptado else "rechazado",
        "calculado": resultados, "mallas": mallas, "comprobaciones": pruebas,
        "codigo_salida": 0 if aceptado else 1,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--control-signo", action="store_true", help="Invierte la carga solo en la integración.")
    informe = ejecutar(parser.parse_args().control_signo)
    print(json.dumps(informe, ensure_ascii=False, indent=2, allow_nan=False))
    sys.exit(informe["codigo_salida"])
