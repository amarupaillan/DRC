"""Ensaya tres puntos DC sobre los pines y valores que KiCad realmente exportó."""
import ctypes as ct
from ctypes.util import find_library
import json
import math
from pathlib import Path
import re
import sys


def biblioteca(indicada):
    rutas = [indicada] if indicada else [
        "/Applications/KiCad/KiCad.app/Contents/PlugIns/sim/libngspice.0.dylib",
        find_library("ngspice"),
    ]
    for ruta in filter(None, rutas):
        try:
            return ct.CDLL(ruta)
        except OSError:
            continue
    raise ValueError("Falta libngspice. Indica NGSPICE_LIBRARY con su ruta.")


def simular(lib, inventario, ficha):
    mensajes = []

    @ct.CFUNCTYPE(ct.c_int, ct.c_char_p, ct.c_int, ct.c_void_p)
    def recibir(texto, _id, _ctx):
        mensajes.append(texto.decode("utf-8", errors="replace"))
        return 0

    def comprobar(codigo):
        if codigo or any(re.search(r"\b(error|fatal|aborted)\b", s, re.I) for s in mensajes):
            raise ValueError("\n".join(mensajes[-8:]))

    def comando(texto):
        mensajes.clear()
        comprobar(lib.ngSpice_Command(texto.encode("ascii")))

    comprobar(lib.ngSpice_Init(recibir, None, None, None, None, None, None))
    comando("version")
    version = next((m for m in mensajes if re.search(r"ngspice[- ]+\d", m, re.I)), None)
    if not version:
        raise ValueError("libngspice no identificó su versión.")

    pines = inventario["pines"]
    redes = {pines["TP3.1"]: "0", pines["TP1.1"]: "entrada", pines["TP2.1"]: "salida"}
    for red in sorted(set(pines.values()) - redes.keys()):
        redes[red] = "n" + str(len(redes))
    t = ficha["tolerancia_rel"]
    v0, v1 = ficha["vin_V"]
    r0, r1 = ficha["carga_ohm"]
    casos = [("mínimo", v0, r0, 1+t, 1-t), ("nominal", (v0+v1)/2, (r0+r1)/2, 1, 1),
             ("máximo", v1, r1, 1-t, 1+t)]
    medidas = []
    for caso, vin, carga, superior, inferior in casos:
        lineas = ["Divisor DC desde la netlist KiCad", f"Vbus entrada 0 DC {vin}", f"Rcarga salida 0 {carga}"]
        for ref, parte in inventario["componentes"].items():
            if re.fullmatch(r"R[1-9]\d*", ref):
                r = float(parte["valor"]) * (inferior if ref == "R9" else superior)
                lineas.append(f"{ref} {redes[pines[ref+'.1']]} {redes[pines[ref+'.2']]} {r}")
        lineas.append(".end")
        circuito = (ct.c_char_p * (len(lineas)+1))(*(s.encode("ascii") for s in lineas), None)
        mensajes.clear()
        comprobar(lib.ngSpice_Circ(circuito))
        comando("op")
        comando("set numdgt=15")
        comando("print v(salida)")
        match = re.search(r"=\s*(\S+)\s*$", mensajes[-1])
        valor = float(match.group(1)) if match else math.nan
        if not math.isfinite(valor):
            raise ValueError("SPICE no produjo una tensión finita")
        medidas.append({"caso": caso, "salida_V": valor, "netlist_spice": lineas})
    return {"motor":version.strip(), "medidas":medidas}


if __name__ == "__main__":
    def leer(nombre):
        return json.loads(Path(nombre).read_text())
    print(json.dumps(simular(biblioteca(sys.argv[3] if len(sys.argv)>3 else None), leer(sys.argv[1]), leer(sys.argv[2]))))
