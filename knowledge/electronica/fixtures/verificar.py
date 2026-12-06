"""Oráculo analítico y lectura de resultados escalares de libngspice."""
import argparse
import ctypes as ct
import hashlib
import json
import math
import re
from datetime import datetime, timezone
from pathlib import Path

KICAD_LIB = "/Applications/KiCad/KiCad.app/Contents/PlugIns/sim/libngspice.0.dylib"
NETLIST = Path(__file__).with_name("divisor_rc.cir")


def oraculo():
    # Especificación nominal independiente del fichero que recibe SPICE.
    fuente, serie, carga, capacidad = 4.0, 2000.0, 2000.0, 1e-6
    corriente = fuente / (serie + carga)
    final = corriente * carga
    tau = serie * carga / (serie + carga) * capacidad
    corte = 1 / (2 * math.pi * tau)
    fasor = (final / fuente) / (1 + 2j * math.pi * corte * tau)  # entrada AC de 1 V
    return {
        "salida_dc": (final, "V", 1e-8),
        "corriente_fuente": (-corriente, "A", 1e-10),
        "potencia_entregada": (fuente * corriente, "W", 1e-9),
        "frecuencia_ac": (corte, "Hz", 1e-8),
        "salida_ac_real": (fasor.real, "V", 1e-8),
        "salida_ac_imaginaria": (fasor.imag, "V", 1e-8),
        "salida_a_1ms": (final * -math.expm1(-0.001 / tau), "V", 2e-6),
    }


def simular(biblioteca, circuito):
    lib = ct.CDLL(str(biblioteca))
    registro = []

    @ct.CFUNCTYPE(ct.c_int, ct.c_char_p, ct.c_int, ct.c_void_p)
    def recibir(mensaje, identificador, contexto):
        registro.append(mensaje.decode("utf-8", errors="replace"))
        return 0

    def comprobar(codigo):
        if codigo or any(re.search(r"\b(error|fatal|aborted)\b", s, re.I) for s in registro):
            raise RuntimeError("\n".join(registro))

    def comando(texto):
        registro.append("> " + texto)
        comprobar(lib.ngSpice_Command(texto.encode("ascii")))

    def escalar(expresion):
        comando("print " + expresion)
        resultado = re.fullmatch(r"stdout .+?\s*=\s*(\S+)", registro[-1])
        if not resultado:
            raise ValueError(registro[-1])
        return float(resultado.group(1))

    comprobar(lib.ngSpice_Init(recibir, None, None, None, None, None, None))
    lineas = circuito.splitlines() + [None]
    comprobar(lib.ngSpice_Circ((ct.c_char_p * len(lineas))(*lineas)))
    comando("run")
    comando("set numdgt=15")
    comando("setplot op1")
    valores = {"salida_dc": escalar("v(out)"), "corriente_fuente": escalar("i(vbus)"),
               "potencia_entregada": escalar("-v(in)*i(vbus)")}
    comando("setplot ac1")
    valores.update(frecuencia_ac=escalar("real(frequency)"),
                   salida_ac_real=escalar("real(v(out))"),
                   salida_ac_imaginaria=escalar("imag(v(out))"))
    comando("setplot tran1")
    comando("meas tran muestra find v(out) at=1m")
    valores["salida_a_1ms"] = escalar("muestra")
    return valores, registro


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--oraculo", action="store_true", help="calcular sin cargar SPICE")
    parser.add_argument("--biblioteca", default=KICAD_LIB, help="ruta a libngspice")
    args = parser.parse_args()
    controles = {k: dict(esperado=v, unidad=u, tolerancia_absoluta=t)
                 for k, (v, u, t) in oraculo().items()}
    informe = {"modo": "cálculo" if args.oraculo else "simulación", "controles": controles}
    if not args.oraculo:
        circuito = NETLIST.read_bytes()
        valores, registro = simular(args.biblioteca, circuito)
        informe.update(fecha_utc=datetime.now(timezone.utc).isoformat(),
                       biblioteca=Path(args.biblioteca).name,
                       sha256_circuito=hashlib.sha256(circuito).hexdigest(),
                       sha256_verificador=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                       registro_motor=registro)
        for nombre, control in controles.items():
            error = abs(valores[nombre] - control["esperado"])
            control.update(observado=valores[nombre], error_absoluto=error,
                           cumple=error <= control["tolerancia_absoluta"])
        informe["cumple"] = all(c["cumple"] for c in controles.values())
    print(json.dumps(informe, ensure_ascii=False, indent=2, allow_nan=False))
    return 0 if informe.get("cumple", True) else 1


if __name__ == "__main__":
    raise SystemExit(main())
