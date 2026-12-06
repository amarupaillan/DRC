"""Lectura de trazas digitales VCD y RAW ASCII de ngspice."""

import re
from senales import exigir, numero, serie, MAX_PUNTOS


def raw(texto):
    cab, sep, cuerpo = re.split(r"(?im)^(Values|Binary):[ \t]*\r?$", texto, maxsplit=1)
    exigir(
        sep.lower() == "values",
        "RAW binario: exportar RAW ASCII o una tabla con unidades.",
    )
    head, variables = re.split(r"(?im)^Variables:\s*$", cab, maxsplit=1)
    meta = {
        k.strip().lower(): v.strip()
        for k, v in (s.split(":", 1) for s in head.splitlines() if ":" in s)
    }
    n = int(meta["no. variables"])
    puntos = int(meta["no. points"])
    exigir(
        0 < n <= 128 and 0 < puntos and n * puntos <= MAX_PUNTOS,
        "Tamaño RAW fuera de límites.",
    )
    flags = meta["flags"].lower().split()
    exigir(flags in (["real"], ["complex"]), "Flags RAW no admitidos.")
    vars = [s.split() for s in variables.splitlines() if s.strip()]
    exigir(
        len(vars) == n
        and all(len(v) >= 3 and v[0] == str(j) for j, v in enumerate(vars)),
        "Variables RAW incoherentes.",
    )
    tok = cuerpo.split()
    exigir(len(tok) == puntos * (n + 1), "RAW truncado o con más de un plot.")
    columnas = [[] for _ in vars]
    for i in range(puntos):
        off = i * (n + 1)
        exigir(tok[off] == str(i), "Índice RAW discontinuo.")
        for j, c in enumerate(columnas):
            pareja = tok[off + 1 + j].split(",")
            exigir(
                len(pareja) == (2 if "complex" in flags else 1), "Tipo RAW incoherente."
            )
            c.append(complex(*map(numero, pareja)))
    unidades = {
        "time": "s",
        "frequency": "Hz",
        "voltage": "V",
        "current": "A",
        "power": "W",
        "resistance": "ohm",
        "temperature": "°C",
    }
    op = meta["plotname"].lower() == "operating point"
    exigir(not op or puntos == 1, "Punto de operación con múltiples filas.")
    tipo = vars[0][2].lower()
    ux = "muestra" if op else unidades.get(tipo)
    exigir(ux is not None, "Eje RAW sin unidad interpretable.")
    x = [0] if op else [v.real for v in columnas[0]]
    decrece = len(x) > 1 and all(a > b for a, b in zip(x, x[1:]))
    if decrece:
        x.reverse()
        for c in columnas:
            c.reverse()
    out = {}
    for j, (_, nombre, tipo, *_) in enumerate(vars):
        if j == 0 and not op:
            continue
        uy = unidades.get(tipo.lower())
        exigir(uy is not None, "Variable RAW desconocida: " + tipo)
        for suf, fn in (
            [
                (".magnitud", abs),
                (".real", lambda z: z.real),
                (".imag", lambda z: z.imag),
            ]
            if "complex" in flags
            else [("", lambda z: z.real)]
        ):
            key = nombre + suf
            exigir(key not in out, "Vector RAW duplicado.")
            out[key] = serie(x, [fn(v) for v in columnas[j]], ux, uy)
    exigir(out, "RAW sin señales.")
    return out, {"analisis": meta["plotname"], "eje_original_decreciente": decrece}


def vcd(texto):
    tok = iter(texto.split())
    ambito = []
    variables = {}
    escala = None

    def bloque():
        vals = []
        for t in tok:
            if t == "$end":
                return vals
            vals.append(t)
        raise ValueError("Bloque VCD truncado.")

    for t in tok:
        vals = bloque()
        if t == "$enddefinitions":
            break
        if t == "$timescale":
            m = re.fullmatch(r"(1|10|100)(s|ms|us|ns|ps|fs)", "".join(vals))
            exigir(m and escala is None, "Timescale VCD inválido.")
            escala = (
                int(m[1])
                * {
                    "s": 1,
                    "ms": 1e-3,
                    "us": 1e-6,
                    "ns": 1e-9,
                    "ps": 1e-12,
                    "fs": 1e-15,
                }[m[2]]
            )
        elif t == "$scope":
            ambito.append(vals[1])
        elif t == "$upscope":
            ambito.pop()
        elif t == "$var":
            ancho = int(vals[1])
            codigo = vals[2]
            nombre = ".".join(ambito + vals[3:])
            exigir(
                0 < ancho <= 1024
                and vals[0] in ("wire", "reg", "logic", "tri", "integer", "parameter"),
                "Clase de variable VCD pendiente.",
            )
            d = variables.setdefault(
                codigo,
                {
                    "nombres": [],
                    "ancho": ancho,
                    "eventos": 0,
                    "ticks_indefinidos": 0,
                    "ultimo": None,
                    "desde": 0,
                },
            )
            exigir(d["ancho"] == ancho, "Ancho incompatible de alias.")
            d["nombres"].append(nombre)
        else:
            exigir(t in ("$date", "$comment", "$version"), "Directiva VCD desconocida.")
    else:
        raise ValueError("Faltan definiciones VCD.")
    exigir(escala and variables and not ambito, "Cabecera VCD incompleta.")
    tiempo = 0
    for t in tok:
        if t.startswith("#"):
            nuevo = int(t[1:])
            exigir(nuevo >= tiempo, "Tiempo VCD regresivo.")
            tiempo = nuevo
        elif t in ("$dumpvars", "$dumpon", "$dumpoff", "$dumpall", "$end"):
            continue
        elif t == "$comment":
            bloque()
        else:
            if t[:1].lower() == "b":
                valor = t[1:].lower()
                codigo = next(tok, "")
            else:
                valor = t[:1].lower()
                codigo = t[1:]
            exigir(
                codigo in variables and re.fullmatch("[01xz]+", valor),
                "Cambio VCD desconocido.",
            )
            d = variables[codigo]
            exigir(
                len(valor) <= d["ancho"] and (t[:1].lower() == "b" or d["ancho"] == 1),
                "Valor VCD incompatible.",
            )
            valor = valor.rjust(d["ancho"], valor[0] if valor[0] in "xz" else "0")
            ant = d["ultimo"]
            if ant is None or "x" in ant or "z" in ant:
                d["ticks_indefinidos"] += tiempo - d["desde"]
            if ant is not None and ant != valor:
                d["eventos"] += 1
            d.update(ultimo=valor, desde=tiempo)
    for d in variables.values():
        ant = d["ultimo"]
        if ant is None or "x" in ant or "z" in ant:
            d["ticks_indefinidos"] += tiempo - d["desde"]
        d["tiempo_indefinido_s"] = d.pop("ticks_indefinidos") * escala
        d.pop("desde")
    return {
        "duracion_s": tiempo * escala,
        "tick_s": escala,
        "variables": list(variables.values()),
        "alcance": "Eventos observados y duración sin valor completamente definido, desde tick 0.",
    }
