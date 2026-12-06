"""Comprueba el DXF del fixture y la regla aplicada a observaciones sintéticas."""
import argparse
import json
from decimal import Decimal
from pathlib import Path

BASE = Path(__file__).resolve().parent


def diametros_um(unidad):
    # Lector del subconjunto del fixture: dos círculos XY sin transformaciones.
    lineas = (BASE / "seccion.dxf").read_text(encoding="ascii").splitlines()
    if unidad != "mm" or len(lineas) % 2:
        raise ValueError("Se requieren pares DXF completos y unidades externas en mm")
    pares = list(zip(lineas[::2], lineas[1::2]))
    inicio = pares.index(("2", "ENTITIES")) + 1
    fin = pares.index(("0", "ENDSEC"), inicio)
    entidades = pares[inicio:fin]
    diametros = {}
    while entidades:
        if entidades[0] != ("0", "CIRCLE"):
            raise ValueError("Se esperaba un círculo XY")
        siguiente = next((i for i in range(1, len(entidades)) if entidades[i][0] == "0"), len(entidades))
        campos = dict(entidades[1:siguiente])
        if set(campos) != {"8", "10", "20", "30", "40"} or siguiente != 6:
            raise ValueError("El perfil solo admite capa, centro y radio")
        capa = campos["8"]
        if capa in diametros or any(Decimal(campos[c]) != 0 for c in ("10", "20", "30")):
            raise ValueError("Se requieren capas distintas y círculos centrados en el origen")
        radio = Decimal(campos["40"])
        if not radio.is_finite() or radio <= 0:
            raise ValueError("Radio inválido")
        diametros[capa] = 2000 * radio
        entidades = entidades[siguiente:]
    if set(diametros) != {"AGUJERO", "EJE"}:
        raise ValueError("Faltan los dos perfiles de la sección")
    return diametros


def juego(agujero, eje):
    return agujero - eje


def encaje(fixture, mutar):
    diametros = diametros_um(fixture["unidad_dxf"])
    desviaciones = fixture["desviaciones_diametrales_um"]
    if mutar:
        desviaciones["EJE"][1] = fixture["mutacion_desviacion_superior_eje_um"]
    limites = {}
    for pieza, nominal in diametros.items():
        bajo, alto = (nominal + v for v in desviaciones[pieza])
        if not 0 < bajo <= alto:
            raise ValueError("Límites dimensionales inválidos")
        limites[pieza] = (bajo, alto)
    D, d = diametros["AGUJERO"], diametros["EJE"]
    esquinas = [juego(a, e) for a in limites["AGUJERO"] for e in limites["EJE"]]
    inferior, superior = min(esquinas), max(esquinas)
    h = fixture["paso_sensibilidad_um"]
    if h <= 0:
        raise ValueError("El paso debe ser positivo")
    nominal = juego(D, d)
    coeficientes = [(juego(D + h, d) - nominal) / h, (juego(D, d + h) - nominal) / h]
    L, H = fixture["requisito_juego_um"]
    if L > H:
        raise ValueError("Requisito de juego invertido")
    return {
        "limites_diametrales_um": limites, "juego_nominal_um": nominal,
        "esquinas_um": esquinas, "extremos_um": [inferior, superior],
        "sensibilidad_D_d": coeficientes, "requisito_um": [L, H],
        "cumple_juego": L <= inferior <= superior <= H,
        "cumple_sensibilidad": coeficientes == [1, -1]
    }


def incertidumbre_combinada(a, b, r):
    if min(a, b) < 0 or abs(r) > 1:
        raise ValueError("Incertidumbres o correlación fuera del dominio")
    return Decimal(a*a + b*b - 2*r*a*b).sqrt()


def decision(fixture):
    datos = fixture["metrologia_sintetica"]
    a, b = datos["u_agujero_um"], datos["u_eje_um"]
    uc = incertidumbre_combinada(a, b, datos["correlacion"])
    k = datos["factor_cobertura"]
    if k <= 0:
        raise ValueError("Factor de cobertura inválido")
    U = k * uc
    L, H = fixture["requisito_juego_um"]
    bajo, alto = L + U, H - U
    if bajo > alto:
        raise ValueError("La banda de guarda deja vacío el intervalo de aceptación")
    casos = []
    for fila in datos["observaciones"]:
        valor = juego(fila["D_um"], fila["d_um"])
        casos.append({"juego_um": valor, "intervalo_um": [valor-U, valor+U],
                      "aceptado": bajo <= valor <= alto, "esperado": fila["aceptar"]})
    correlaciones = [incertidumbre_combinada(a, b, r) for r in (-1, 0, 1)]
    return {"uc_um": uc, "U_um": U, "aceptacion_um": [bajo, alto], "observaciones": casos,
            "uc_para_r_menos1_0_mas1_um": correlaciones,
            "cumple_referencias": uc == 5 and U == 10 and correlaciones == [7, 5, 1]
            and all(c["aceptado"] == c["esperado"] for c in casos)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mutacion", action="store_true", help="amplía el límite superior del eje")
    args = parser.parse_args()
    fixture = json.loads((BASE / "fixture.json").read_text(), parse_float=Decimal)
    ajuste = encaje(fixture, args.mutacion)
    medida = decision(fixture)
    salida = 0 if ajuste["cumple_juego"] and ajuste["cumple_sensibilidad"] and medida["cumple_referencias"] else 1
    reporte = {"caso": "mutación" if args.mutacion else "positivo", "MET-01": ajuste,
               "MET-02": medida, "codigo_salida": salida}
    print(json.dumps(reporte, ensure_ascii=False, indent=2, default=float))
    return salida


if __name__ == "__main__":
    raise SystemExit(main())
