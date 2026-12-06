"""Selección por generaciones en un modelo local, con validación Monte Carlo independiente."""
import argparse
import hashlib
import importlib.util
import json
import math
import random
import sys
from collections import Counter
from pathlib import Path


def serializar(valor):
    return json.dumps(valor, sort_keys=True, ensure_ascii=False, allow_nan=False)


def revision(variante):
    return hashlib.sha256(serializar(variante).encode()).hexdigest()


def medir(modelo, variante, escenarios, meta):
    controles = modelo.controles(variante)
    if not controles or not isinstance(controles, dict) or any(
        type(v) is not bool for v in controles.values()
    ):
        raise ValueError("Cada control obligatorio debe tener un resultado booleano.")
    objetivo = modelo.objetivo(variante)
    if type(objetivo) not in (int, float) or not math.isfinite(objetivo):
        raise ValueError("La métrica de minimización debe ser finita.")
    resultados = [modelo.cumple(variante, escenario) for escenario in escenarios]
    if any(type(v) is not bool for v in resultados):
        raise ValueError("Muestra incompleta. Revisa la cobertura del modelo.")
    n, s = len(resultados), sum(resultados)
    # Límite inferior Wilson del intervalo bilateral aproximado del 95 %.
    p, z = s / n, 1.959963984540054
    radio = z * math.sqrt(p * (1 - p) / n + z ** 2 / (4 * n ** 2))
    inferior = max(0, (p + z ** 2 / (2 * n) - radio) / (1 + z ** 2 / n))
    return dict(revision=revision(variante), variante=variante, objetivo=objetivo,
                controles=controles, pasan=s, muestras=n, wilson_inferior95=inferior,
                predictiva_modelo_beta_1_1=(s + 1) / (n + 2),
                admisible=all(controles.values()) and inferior >= meta)


def ejecutar(modelo, args):
    contrato = None

    def medir_grupo(variantes, etiqueta):
        nonlocal contrato
        rng = random.Random(args.semilla + "/" + etiqueta)
        escenarios = [modelo.escenario(rng) for _ in range(args.muestras)]
        mediciones = [medir(modelo, v, escenarios, args.meta) for v in variantes]
        for m in mediciones:
            if contrato is None:
                contrato = set(m["controles"])
            if set(m["controles"]) != contrato:
                raise ValueError(f"Controles incomparables en {etiqueta}, revisión {m['revision']}.")
        return mediciones

    def mejora(hija, actual):
        diferencia = actual["objetivo"] - hija["objetivo"]
        return hija["admisible"] and diferencia > 0 and diferencia >= args.mejora_minima

    padre = modelo.BASE
    base = medir_grupo([padre], "base")[0]
    vistos = {revision(padre)}
    intentos, avances = Counter(), Counter()
    contexto_markov = getattr(modelo, "estado_accion", None)
    historial = []
    parada = "presupuesto_de_generaciones"
    padre_estable = True
    for g in range(1, args.generaciones + 1):
        if not base["admisible"]:
            parada = "base_fuera_de_criterio"
            break
        nuevas = {}
        for hija in modelo.proponer(padre):
            clave = revision(hija)
            if clave not in vistos:
                nuevas.setdefault(clave, hija)
        decisiones = {}
        if contexto_markov:
            for clave, hija in nuevas.items():
                estado, accion = contexto_markov(padre, hija)
                par = (estado, accion)
                n, a = intentos[par], avances[par]
                total = sum(k for (e, _), k in intentos.items() if e == estado)
                probabilidad = (a + 1) / (n + 2)
                exploracion = 0.5 * math.sqrt(math.log1p(total) / (n + 1))
                decisiones[clave] = dict(estado=estado, accion=accion, ensayos=n, avances=a,
                                         probabilidad=probabilidad, prioridad=probabilidad + exploracion)
            claves = sorted(nuevas, key=lambda k: -decisiones[k]["prioridad"])[:10]
        else:
            claves = list(nuevas)[:10]
        hijas = [nuevas[k] for k in claves]
        vistos.update(claves)
        if not hijas:
            parada = "candidatas_agotadas"
            break
        actual, *pruebas = medir_grupo([padre] + hijas, f"{g}/seleccion")
        ronda = dict(generacion=g, padre=actual, candidatas=pruebas, elegida=None)
        historial.append(ronda)
        if not actual["admisible"]:
            parada = "padre_inestable_en_seleccion"
            padre_estable = False
            break
        for prueba in pruebas:
            if contexto_markov:
                decision = decisiones[prueba["revision"]]
                prueba["decision_markov"] = decision
                par = (decision["estado"], decision["accion"])
                intentos[par] += 1
                avances[par] += int(mejora(prueba, actual))
        viables = [h for h in pruebas if mejora(h, actual)]
        if not viables:
            parada = "sin_mejora_admisible"
            break
        mejor = min(viables, key=lambda h: (h["objetivo"], -h["wilson_inferior95"], h["revision"]))
        control, candidata = medir_grupo([padre, mejor["variante"]], f"{g}/confirmacion")
        ronda["confirmacion"] = [control, candidata]
        if not control["admisible"] or not mejora(candidata, control):
            padre_estable = control["admisible"]
            parada = "confirmacion_inconclusa"
            break
        padre = candidata["variante"]
        ronda["elegida"] = candidata["revision"]
    # Esta muestra queda reservada hasta terminar toda la búsqueda adaptativa.
    final = medir_grupo([padre], "reserva-final")[0]
    if not base["admisible"] or not padre_estable:
        decision = "base_o_padre_sin_sustento"
    elif not final["admisible"]:
        decision = "reserva_final_fuera_de_criterio"
    else:
        decision = "admisible_en_el_modelo"
    return dict(origen="simulacion", perfil=modelo.PERFIL, base=base, historial=historial,
                parada=parada, reserva_final=final, decision_final=decision,
                seleccion=final["revision"] if decision == "admisible_en_el_modelo" else None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("modelo", type=Path, help="Adaptador Python local inspeccionado")
    parser.add_argument("--semilla", required=True)
    parser.add_argument("--generaciones", type=int, required=True)
    parser.add_argument("--muestras", type=int, required=True)
    parser.add_argument("--meta", type=float, required=True, help="Mínimo para el límite inferior Wilson")
    parser.add_argument("--mejora-minima", type=float, default=0.0, help="Cambio mínimo resoluble del objetivo")
    args = parser.parse_args()
    if args.generaciones < 1 or args.muestras < 1 or not 0 < args.meta < 1:
        parser.error("Usa presupuestos positivos y una meta estrictamente entre 0 y 1.")
    if not math.isfinite(args.mejora_minima) or args.mejora_minima < 0:
        parser.error("La mejora mínima debe ser finita y no negativa.")
    spec = importlib.util.spec_from_file_location("modelo_ensayo", args.modelo)
    if not spec or not spec.loader:
        parser.error("Se requiere un adaptador Python.")
    modelo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modelo)
    salida = ejecutar(modelo, args)
    salida.update(python=sys.version.split()[0], semilla=args.semilla, meta=args.meta,
                  mejora_minima=args.mejora_minima, generaciones_max=args.generaciones,
                  muestras_por_revision=args.muestras, modelo_sha256=hashlib.sha256(args.modelo.read_bytes()).hexdigest(),
                  motor_sha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest())
    print(json.dumps(salida, ensure_ascii=False, allow_nan=False, indent=2))


if __name__ == "__main__":
    main()
