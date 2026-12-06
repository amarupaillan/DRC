"""Ejecuta la netlist con la biblioteca ngspice incluida en KiCad para macOS."""
import ctypes
import math
import sys
from pathlib import Path

biblioteca = "/Applications/KiCad/KiCad.app/Contents/Frameworks/libngspice.0.dylib"
sim = ctypes.CDLL(biblioteca)
tipo_salida = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_void_p)
lineas = []


@tipo_salida
def recibir(mensaje, identificador, contexto):
    linea = mensaje.decode("utf-8", errors="replace")
    lineas.append(linea)
    print(linea)
    return 0


sim.ngSpice_Init.argtypes = [tipo_salida] + [ctypes.c_void_p] * 6
sim.ngSpice_Circ.argtypes = [ctypes.POINTER(ctypes.c_char_p)]
sim.ngSpice_Command.argtypes = [ctypes.c_char_p]
netlist = Path(__file__).with_name("desacoplo-ab.cir").read_bytes().splitlines()
circuito = (ctypes.c_char_p * (len(netlist) + 1))(*netlist, None)
if sim.ngSpice_Init(recibir, None, None, None, None, None, None):
    sys.exit("Falló la inicialización de ngspice.")
if sim.ngSpice_Circ(circuito) or sim.ngSpice_Command(b"run"):
    sys.exit("Falló el análisis transitorio.")
# Referencias redondeadas al milivoltio para reproducir este modelo.
referencias = {"reposo_a": 3.290, "reposo_b": 3.290, "fin_a": 3.190, "fin_b": 3.280}
for medida, referencia in referencias.items():
    for linea in lineas:
        nombre, _, valor = linea.partition("=")
        if nombre.strip() == "stdout " + medida:
            if not math.isclose(float(valor), referencia, abs_tol=0.001, rel_tol=0):
                sys.exit("Medida fuera de tolerancia de reproducción: " + medida)
            break
    else:
        sys.exit("Falta la medida " + medida)
