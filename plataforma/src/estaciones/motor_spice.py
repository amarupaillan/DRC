"""Simula una netlist del subconjunto admitido en un proceso separado, con salidas fijas."""

import ctypes as ct
import json
import math
import os
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pcb"))
from spice import biblioteca
from senales import exigir

N = r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:meg|[tgkmunpf])?"
NODE = r"[a-z0-9_][a-z0-9_]{0,62}"


def cantidad(s):
    m = re.fullmatch(
        r"([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(meg|[tgkmunpf])?", s, re.I
    )
    exigir(m, "Número SPICE inválido.")
    val = (
        float(m[1])
        * {
            "t": 1e12,
            "g": 1e9,
            "meg": 1e6,
            "k": 1e3,
            "m": 0.001,
            "u": 1e-6,
            "n": 1e-9,
            "p": 1e-12,
            "f": 1e-15,
            "": 1,
        }[(m[2] or "").lower()]
    )
    exigir(math.isfinite(val), "Número SPICE no finito.")
    return val


def preparar(texto):
    lineas = texto.strip().splitlines()
    exigir(2 < len(lineas) <= 512, "Tamaño de netlist SPICE fuera de alcance.")
    salida = ["DRC - modelo declarado"]
    analisis = []
    medidas = []
    fin = False
    nodos = set()
    refs = set()
    pasos = 0
    modelos = {}
    usos = []
    fuentes_dc = []
    for ln, linea in enumerate(lineas[1:], 2):
        s = linea.strip().lower()
        if not s or s.startswith("*"):
            continue
        exigir(not fin, "Contenido después de .end.")
        if s == ".end":
            fin = True
            continue
        palabras = s.split()
        nombre = palabras[0]
        if re.fullmatch(r"[rclvi][a-z0-9_]*", nombre):
            exigir(
                len(palabras) >= 4
                and nombre not in refs
                and all(re.fullmatch(NODE, w) for w in palabras[1:3]),
                f"Componente o nodos inválidos en línea {ln}.",
            )
            refs.add(nombre)
            nodos.update(palabras[1:3])
            params = " ".join(palabras[3:])
            if nombre[0] in "rcl":
                exigir(
                    re.fullmatch(
                        N + (r"(?: ic=" + N + ")?" if nombre[0] in "cl" else ""), params
                    )
                    and cantidad(palabras[3]) > 0,
                    "Valor R/L/C o condición inicial fuera de alcance.",
                )
            else:
                forma = rf"(?:(?:dc )?{N}(?: |$))?(?:ac {N}(?: {N})?(?: |$))?(?:pulse\(\s*{N}(?:\s+{N}){{6}}\s*\))?"
                exigir(re.fullmatch(forma, params) and params, "Fuente no soportada.")
        elif re.fullmatch(r"[dqmeg][a-z0-9_]*", nombre):
            tipo = nombre[0]
            n = {"d": 2, "q": 3, "m": 4, "e": 4, "g": 4}[tipo]
            exigir(
                len(palabras) >= n + 2
                and nombre not in refs
                and all(re.fullmatch(NODE, w) for w in palabras[1 : 1 + n]),
                "Elemento o nodos inválidos.",
            )
            refs.add(nombre)
            nodos.update(palabras[1 : 1 + n])
            args = palabras[1 + n :]
            if tipo in "eg":
                exigir(
                    len(args) == 1 and re.fullmatch(N, args[0]),
                    "Fuente controlada requiere una ganancia numérica.",
                )
            else:
                exigir(re.fullmatch(NODE, args[0]), "Identificador de modelo inválido.")
                usos.append((tipo, args[0]))
                if tipo == "m":
                    exigir(
                        len(args) == 3
                        and {v.split("=")[0] for v in args[1:]} == {"w", "l"}
                        and all(
                            re.fullmatch(r"[wl]=" + N, v) and cantidad(v[2:]) > 0
                            for v in args[1:]
                        ),
                        "MOSFET requiere W y L positivos.",
                    )
                else:
                    exigir(len(args) == 1, "Sintaxis de semiconductor no soportada.")
        elif nombre == ".model":
            m = re.fullmatch(
                rf"\.model ({NODE}) (d|npn|pnp|nmos|pmos)\s*\(([^()]*)\)", s
            )
            exigir(m and m[1] not in modelos, "Modelo local no soportado.")
            permitidos = {
                "d": {"is", "n", "rs", "cjo", "vj", "m", "tt", "bv", "ibv"},
                "npn": {"is", "bf", "br", "vaf", "cje", "cjc", "tf", "tr"},
                "pnp": {"is", "bf", "br", "vaf", "cje", "cjc", "tf", "tr"},
                "nmos": {"level", "vto", "kp", "lambda", "gamma", "phi"},
                "pmos": {"level", "vto", "kp", "lambda", "gamma", "phi"},
            }[m[2]]
            params = {}
            for arg in m[3].split():
                kv = arg.split("=")
                exigir(
                    len(kv) == 2 and kv[0] in permitidos and kv[0] not in params,
                    "Parámetro de modelo fuera de alcance.",
                )
                params[kv[0]] = cantidad(kv[1])
            exigir(
                m[2] not in ("nmos", "pmos") or params.get("level") == 1,
                "Solo se admite MOS nivel 1.",
            )
            modelos[m[1]] = m[2]
        elif nombre == ".dc" and len(palabras) == 5:
            fuente, a, b, paso = palabras[1:]
            lo, hi, delta = map(cantidad, (a, b, paso))
            exigir(
                re.fullmatch(r"[vi][a-z0-9_]*", fuente)
                and delta != 0
                and (hi - lo) / delta >= 0,
                "Barrido DC inválido.",
            )
            pasos += 1 + math.ceil((hi - lo) / delta)
            fuentes_dc.append(fuente)
            analisis.append("dc")
        elif nombre == ".op" and len(palabras) == 1:
            analisis.append("op")
        elif nombre == ".ac" and len(palabras) == 5:
            modo, cuenta, a, b = palabras[1:]
            lo, hi = cantidad(a), cantidad(b)
            exigir(
                modo in ("lin", "dec", "oct")
                and cuenta.isdigit()
                and 0 < int(cuenta) <= 20000
                and 0 < lo <= hi,
                "Barrido AC inválido.",
            )
            pasos += int(cuenta) * (
                1
                if modo == "lin"
                else 1
                + math.ceil(
                    (math.log(hi) - math.log(lo)) / math.log(10 if modo == "dec" else 2)
                )
            )
            analisis.append("ac")
        elif nombre == ".tran":
            args = palabras[1:-1] if palabras[-1] == "uic" else palabras[1:]
            exigir(2 <= len(args) <= 4, "Directiva TRAN inválida.")
            vals = list(map(cantidad, args))
            exigir(
                min(vals[:2]) > 0
                and (len(vals) < 3 or 0 <= vals[2] < vals[1])
                and (len(vals) < 4 or vals[3] > 0),
                "Intervalos TRAN inválidos.",
            )
            pasos += math.ceil(
                vals[1] / min(vals[0], vals[3] if len(vals) == 4 else vals[0])
            )
            analisis.append("tran")
        elif nombre == ".meas":
            m = re.fullmatch(rf"\.meas tran ({NODE}) find v\(({NODE})\) at=({N})", s)
            exigir(m, "Solo se admite .meas tran FIND v(nodo) AT=tiempo.")
            medidas.append(m[1])
        else:
            raise ValueError(f"Línea {ln}: sintaxis {nombre[:60]} sin adaptador.")
        salida.append(s)
    exigir(
        fin and analisis and "0" in nodos and refs,
        "Faltan .end, análisis, componentes o referencia 0.",
    )
    exigir(
        len(analisis) == len(set(analisis))
        and len(nodos) <= 64
        and max(1, pasos) * (len(refs) + len(nodos)) < 200000,
        "Análisis repetido o barrido excesivo.",
    )
    for tipo, modelo in usos:
        exigir(
            modelos.get(modelo)
            in {"d": {"d"}, "q": {"npn", "pnp"}, "m": {"nmos", "pmos"}}[tipo],
            "Modelo local ausente o incompatible: " + modelo,
        )
    exigir(all(v in refs for v in fuentes_dc), "Fuente del barrido DC ausente.")
    exigir(not medidas or "tran" in analisis, "Medición sin análisis transitorio.")
    return salida + [".end"], analisis, medidas


def ejecutar(texto):
    deck, analisis, nombres = preparar(texto)
    lib = biblioteca(os.getenv("NGSPICE_LIBRARY"))
    mensajes = []

    @ct.CFUNCTYPE(ct.c_int, ct.c_char_p, ct.c_int, ct.c_void_p)
    def recibir(msg, _id, _ctx):
        if len(mensajes) < 2000:
            mensajes.append(msg.decode(errors="replace")[:2000])
        return 0

    def ok(rc):
        exigir(
            not rc
            and len(mensajes) < 2000
            and not any(
                re.search(r"\b(error|fatal|aborted|failed)\b", s, re.I)
                for s in mensajes
            ),
            "ngspice: " + " ".join(mensajes[-6:])[:800],
        )

    def cmd(s):
        mensajes.clear()
        ok(lib.ngSpice_Command(s.encode("ascii")))

    ok(lib.ngSpice_Init(recibir, None, None, None, None, None, None))
    cmd("version")
    version = next(s.strip() for s in mensajes if re.search(r"ngspice[- ]+\d", s, re.I))
    lineas = (ct.c_char_p * (len(deck) + 1))(*(s.encode("ascii") for s in deck), None)
    mensajes.clear()
    ok(lib.ngSpice_Circ(lineas))
    cmd("run")
    medidas = {}
    for n in nombres:
        m = next(
            (
                re.search(r"^stdout\s+" + re.escape(n) + r"\s*=\s*(\S+)", s, re.I)
                for s in mensajes
                if re.match(r"^stdout\s+" + re.escape(n) + r"\s*=", s, re.I)
            ),
            None,
        )
        exigir(m, "No se obtuvo la medición " + n)
        medidas[n] = cantidad(m[1])
    cmd("set filetype=ascii")
    for tipo in analisis:
        cmd("setplot " + tipo + "1")
        cmd("write " + tipo + ".raw all")
    return {"version": version, "analisis": analisis, "mediciones_tran_V": medidas}


if __name__ == "__main__":
    try:
        import resource

        resource.setrlimit(resource.RLIMIT_FSIZE, (32 * 1024 * 1024, 32 * 1024 * 1024))
        print(json.dumps(ejecutar(Path(sys.argv[1]).read_text()), allow_nan=False))
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(2)
