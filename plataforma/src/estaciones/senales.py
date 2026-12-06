"""Señales con magnitudes explícitas. Los estadísticos describen las muestras."""

import bisect
import csv
import io
import math
import re

ESCALAS = {
    "s": ("s", 1),
    "ms": ("s", 1e-3),
    "us": ("s", 1e-6),
    "ns": ("s", 1e-9),
    "ps": ("s", 1e-12),
    "fs": ("s", 1e-15),
    "Hz": ("Hz", 1),
    "kHz": ("Hz", 1e3),
    "MHz": ("Hz", 1e6),
    "GHz": ("Hz", 1e9),
    "V": ("V", 1),
    "mV": ("V", 1e-3),
    "uV": ("V", 1e-6),
    "A": ("A", 1),
    "mA": ("A", 1e-3),
    "uA": ("A", 1e-6),
    "W": ("W", 1),
    "mW": ("W", 1e-3),
    "ohm": ("ohm", 1),
    "kohm": ("ohm", 1e3),
    "m": ("m", 1),
    "mm": ("m", 0.001),
    "um": ("m", 1e-6),
    "Pa": ("Pa", 1),
    "MPa": ("Pa", 1e6),
    "K": ("K", 1),
    "°C": ("°C", 1),
    "dB": ("dB", 1),
    "1": ("1", 1),
    "muestra": ("muestra", 1),
    "grados": ("grados", 1),
    "N": ("N", 1),
    "Nm": ("Nm", 1),
    "m2": ("m2", 1),
    "m4": ("m4", 1),
}
MAX_PUNTOS = 250000


def exigir(condicion, mensaje):
    if not condicion:
        raise ValueError(mensaje)


def numero(v):
    exigir(not isinstance(v, bool), "Se esperaba una magnitud numérica.")
    n = float(v)
    exigir(math.isfinite(n), "Magnitud no finita.")
    return n


def escala(u):
    u = u.strip().replace("µ", "u").replace("μ", "u").replace("Ω", "ohm")
    exigir(u in ESCALAS, "Unidad sin conversión registrada: " + u)
    return ESCALAS[u]


def serie(x, y, ux, uy):
    exigir(0 < len(x) == len(y) <= MAX_PUNTOS, "Cantidad de muestras inválida.")
    eje, kx = escala(ux)
    unidad, ky = escala(uy)
    xs = [numero(numero(v) * kx) for v in x]
    ys = [numero(numero(v) * ky) for v in y]
    exigir(
        all(a < b for a, b in zip(xs, xs[1:])),
        "El eje debe ser estrictamente creciente.",
    )
    return {"eje": eje, "unidad": unidad, "x": xs, "y": ys}


def resumen(s):
    y = s["y"]
    return {
        "eje": s["eje"],
        "dominio": [s["x"][0], s["x"][-1]],
        "unidad": s["unidad"],
        "muestras": len(y),
        "min": min(y),
        "max": max(y),
        "ultimo": y[-1],
        "media_muestral": numero(math.fsum(v / len(y) for v in y)),
        "absmax": max(map(abs, y)),
    }


def tabular(texto, perfil=None):
    lineas = texto.lstrip("\ufeff").splitlines()
    exigir(lineas, "Tabla vacía.")
    sep = (
        perfil["separador"]
        if perfil
        else csv.Sniffer().sniff(lineas[0], delimiters=",;\t").delimiter
    )
    filas = csv.reader(lineas, delimiter=sep, strict=True)
    cab = [s.strip() for s in next(filas)]
    exigir(
        2 <= len(cab) <= 128 and len(set(cab)) == len(cab),
        "Cabecera ambigua o excesiva.",
    )
    if perfil:
        exigir(cab == perfil["cabecera"], "La cabecera difiere de la del perfil.")
        columnas = [(c["nombre"], c["unidad"]) for c in perfil["columnas"]]
    else:
        m = [re.fullmatch(r"(.+?)\s*\[([^\]]+)\]", c) for c in cab]
        exigir(
            all(m),
            "Se requieren unidades en cabecera, por ejemplo tiempo[ms],VOUT[mV], o un perfil.",
        )
        columnas = [(v[1].strip(), v[2]) for v in m]
    exigir(
        len(columnas) == len(cab) and len(set(k for k, _ in columnas)) == len(cab),
        "Columnas repetidas.",
    )
    datos = [[] for _ in cab]
    for i, fila in enumerate(filas, 2):
        if not fila:
            continue
        exigir(
            len(fila) == len(cab) and i * len(cab) <= MAX_PUNTOS,
            f"Fila {i} irregular o tabla excesiva.",
        )
        for col, v in zip(datos, fila):
            col.append(numero(v))
    return {
        key: serie(datos[0], datos[j], columnas[0][1], unidad)
        for j, (key, unidad) in enumerate(columnas)
        if j
    }


def combinar(a, b, operacion, alineacion):
    exigir(a["eje"] == b["eje"], "Los ejes tienen magnitudes distintas.")
    if operacion == "diferencia":
        exigir(
            a["unidad"] == b["unidad"], "La diferencia requiere magnitudes compatibles."
        )
        unidad = "K" if a["unidad"] == "°C" else a["unidad"]
    elif operacion == "potencia":
        exigir({a["unidad"], b["unidad"]} == {"V", "A"}, "La potencia requiere V y A.")
        unidad = "W"
    else:
        raise ValueError("Operación desconocida.")
    xa, xb = a["x"], b["x"]
    if alineacion == "exacta":
        exigir(
            xa == xb,
            "Mallas distintas: declarar interpolación o aportar puntos coincidentes.",
        )
        xs = xa
    else:
        exigir(
            alineacion == "lineal" and xa[0] == xb[0] and xa[-1] == xb[-1],
            "Interpolación sin extrapolación: se exige el mismo dominio.",
        )
        exigir(a["eje"] != "muestra", "No se interpola un índice de muestra.")
        xs = sorted(set(xa).union(xb))
        exigir(len(xs) <= MAX_PUNTOS, "Malla combinada excesiva.")

    def valor(s, x):
        i = bisect.bisect_left(s["x"], x)
        if s["x"][i] == x:
            return s["y"][i]
        f = (x - s["x"][i - 1]) / (s["x"][i] - s["x"][i - 1])
        return s["y"][i - 1] * (1 - f) + s["y"][i] * f

    ys = []
    for x in xs:
        v, w = valor(a, x), valor(b, x)
        ys.append(v - w if operacion == "diferencia" else v * w)
    return serie(xs, ys, a["eje"], unidad)


def touchstone(texto, puertos):
    filas = []
    config = None
    for linea in texto.splitlines():
        linea = linea.partition("!")[0].strip()
        if not linea:
            continue
        if linea.startswith("#"):
            opts = linea[1:].lower().split()
            exigir(
                config is None
                and not filas
                and len(opts) == 5
                and opts[1] == "s"
                and opts[2] in {"ri", "ma", "db"}
                and opts[3] == "r",
                "Se requiere Touchstone 1.x con opciones S y referencia explícita.",
            )
            unidad = {"hz": "Hz", "khz": "kHz", "mhz": "MHz", "ghz": "GHz"}.get(opts[0])
            exigir(unidad and numero(opts[4]) > 0, "Frecuencia o referencia inválidas.")
            config = (unidad, opts[2], numero(opts[4]))
        else:
            exigir(
                config and len(filas) < MAX_PUNTOS // (2 * puertos**2 + 1),
                "Faltan opciones o se excedió el límite Touchstone.",
            )
            fila = [numero(v) for v in linea.split()]
            exigir(
                len(fila) == 1 + 2 * puertos**2 and fila[0] >= 0,
                "Fila Touchstone incompleta o bloque no soportado.",
            )
            filas.append(fila)
    exigir(filas, "Barrido vacío.")
    series = {}
    fases_indefinidas = {}
    for i, key in enumerate(["S11"] if puertos == 1 else ["S11", "S21", "S12", "S22"]):
        mag = []
        fase = []
        for fila in filas:
            a, b = fila[1 + 2 * i : 3 + 2 * i]
            val = (
                math.hypot(a, b)
                if config[1] == "ri"
                else (10 ** (a / 20) if config[1] == "db" else a)
            )
            exigir(val >= 0, "Magnitud negativa.")
            mag.append(val)
            fase.append(math.degrees(math.atan2(b, a)) if config[1] == "ri" else b)
        series[key] = serie([r[0] for r in filas], mag, config[0], "1")
        if all(mag):
            series[key + ".fase"] = serie(
                [r[0] for r in filas], fase, config[0], "grados"
            )
        else:
            fases_indefinidas[key] = [i for i, m in enumerate(mag) if m == 0]
    return series, {
        "indices_fase_indefinida": fases_indefinidas,
        "puertos": puertos,
        "referencia_ohm": config[2],
        "representacion": "módulo lineal y fase en grados; fase indefinida si el módulo es cero",
    }


def tabla_con_cobertura(texto):
    """Recupera columnas independientes solo si las filas y el eje son íntegros."""
    try:
        return tabular(texto), {}
    except (ValueError, csv.Error) as original:
        lineas = texto.lstrip("\ufeff").splitlines()
        if not lineas:
            raise original
        sep = csv.Sniffer().sniff(lineas[0], delimiters=",;\t").delimiter
        filas = list(csv.reader(lineas, delimiter=sep, strict=True))
        cab = filas[0]
        if not (
            2 < len(cab) <= 128
            and len(set(cab)) == len(cab)
            and len(filas) * len(cab) <= MAX_PUNTOS
            and all(len(f) == len(cab) for f in filas)
        ):
            raise original
        buenas = {}
        vacios = {}
        for i, header in enumerate(cab[1:], 1):
            buffer = io.StringIO()
            csv.writer(buffer).writerows((f[0], f[i]) for f in filas)
            try:
                ss = tabular(buffer.getvalue())
            except (ValueError, csv.Error) as e:
                vacios["columna:" + header] = str(e)
                continue
            exigir(not buenas.keys() & ss.keys(), "Identidades de columnas ambiguas.")
            buenas.update(ss)
        if not buenas:
            raise original
        return buenas, vacios
