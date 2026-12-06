"""Simulación eléctrica y térmica con modelos explícitos y límites declarados.

No es SPICE ni reemplaza una medición. Cada circuito es una fórmula cerrada de teoría de
circuitos (ley de Ohm, divisor, RC de primer orden) y cada parámetro debe declarar su
valor, su variación y su fuente. Sin un parámetro requerido el análisis queda
`not_executed`: no hay valores por defecto (RU-25).

Análisis: nominal, esquinas (todas las combinaciones de extremos × temperatura),
barrido de carga o de un parámetro, Monte Carlo con semilla, y térmico concentrado
(Tj = Ta + P·θJA) con θJA declarado. Siempre se devuelve lo que requiere banco.
"""
from __future__ import annotations

import itertools
import math
import platform
import random
import shutil
import statistics
from typing import Any, Callable, Dict, List, Optional, Tuple

SCHEMA = "pcbfi.simmodel.v1"
MAX_CORNER_PARAMS = 12
MAX_SAMPLES = 200_000
MAX_SWEEP = 10_000


# Niveles de confianza de docs/pcbqa/handoff/08-reglas-de-construccion.md §2.2, más `fixture`.
SOURCE_LEVELS = {
    "normativo": "norma citada",
    "fabricante": "hoja de datos o regla del fabricante, con página",
    "medido": "medición en el proyecto",
    "heuristica": "conocimiento general; debe confirmarse con medición",
    "fixture": "valor de ejemplo para ejercitar el modelo; no describe un producto",
}


class ModelError(ValueError):
    pass


# ------------------------------------------------------------------ circuitos
def _par(a: float, b: Optional[float]) -> float:
    if b is None or math.isinf(b):
        return a
    return a * b / (a + b)


def led_series_resistor(p: Dict[str, float]) -> Dict[str, float]:
    """LED con Vf constante (sin resistencia dinámica) en serie con R desde Vs."""
    i = max(0.0, (p["Vs"] - p["Vf"]) / p["R"])
    return {"I": i, "P_R": i * i * p["R"], "P_LED": i * p["Vf"], "V_R": i * p["R"]}


def voltage_divider(p: Dict[str, float]) -> Dict[str, float]:
    rl = p.get("RL")
    r2e = _par(p["R2"], rl)
    i = p["Vin"] / (p["R1"] + r2e)
    vout = i * r2e
    return {"Vout": vout, "I_in": i, "P_R1": i * i * p["R1"], "P_R2": vout * vout / p["R2"],
            "I_load": (vout / rl) if rl not in (None, float("inf")) else 0.0}


def rc_lowpass(p: Dict[str, float]) -> Dict[str, float]:
    tau = p["R"] * p["C"]
    return {"tau": tau, "fc": 1.0 / (2 * math.pi * tau)}


CIRCUITS: Dict[str, Tuple[Callable[[Dict[str, float]], Dict[str, float]], List[str], List[str], str]] = {
    "led_series_resistor": (led_series_resistor, ["Vs", "R", "Vf"], [],
                            "I = max(0, (Vs − Vf)/R); LED como fuente de tensión ideal Vf; sin resistencia dinámica ni "
                            "dependencia I–V real"),
    "voltage_divider": (voltage_divider, ["Vin", "R1", "R2"], ["RL"],
                        "Vout = Vin·(R2‖RL)/(R1 + R2‖RL); fuente ideal; RL opcional (abierto si falta)"),
    "rc_lowpass": (rc_lowpass, ["R", "C"], [], "τ = R·C; fc = 1/(2π·R·C); primer orden ideal, sin carga ni ESR"),
}


# ------------------------------------------------------------------ parámetros
def _bounds(name: str, spec: Dict[str, Any]) -> Tuple[float, float, float]:
    if not isinstance(spec, dict):
        raise ModelError(f"parámetro {name}: debe ser un objeto")
    if "source" not in spec or not str(spec["source"]).strip():
        raise ModelError(f"parámetro {name}: falta 'source' (de dónde sale el valor)")
    if spec.get("sourceLevel") not in SOURCE_LEVELS:
        raise ModelError(f"parámetro {name}: 'sourceLevel' debe ser uno de {sorted(SOURCE_LEVELS)}")
    if "nominal" in spec:
        nom = float(spec["nominal"])
        if "tolerance" in spec:
            t = float(spec["tolerance"])
            if not 0 <= t < 1:
                raise ModelError(f"parámetro {name}: tolerancia relativa fuera de [0, 1)")
            return nom, nom * (1 - t), nom * (1 + t)
        if "min" in spec and "max" in spec:
            return nom, float(spec["min"]), float(spec["max"])
        raise ModelError(f"parámetro {name}: con 'nominal' se requiere 'tolerance' o 'min'/'max' (0 debe declararse)")
    if "min" in spec and "max" in spec:
        lo, hi = float(spec["min"]), float(spec["max"])
        return (lo + hi) / 2, lo, hi
    raise ModelError(f"parámetro {name}: declarar 'nominal'+'tolerance' o 'min'/'max'")


def _at_temp(name: str, spec: Dict[str, Any], value: float, t: float, tref: float) -> float:
    if "tempcoPpmPerC" in spec:
        return value * (1 + float(spec["tempcoPpmPerC"]) * 1e-6 * (t - tref))
    if "tempcoAbsPerC" in spec:
        return value + float(spec["tempcoAbsPerC"]) * (t - tref)
    return value


def run(model: Dict[str, Any]) -> Dict[str, Any]:
    out: Dict[str, Any] = {"schema": "pcbfi.simresult.v1", "model": model.get("name"), "level": "simulation_model",
                           "notAGuarantee": True}
    try:
        return _run(model, out)
    except (ValueError, TypeError, KeyError, AttributeError, ArithmeticError) as e:
        out.update({"result": "not_executed", "notExecutedReason": str(e)})
        out["requiresBench"] = _bench(model)
        return out


def _run(model: Dict[str, Any], out: Dict[str, Any]) -> Dict[str, Any]:
    if model.get("schema") != SCHEMA:
        raise ModelError(f"schema debe ser {SCHEMA}")
    circ = model.get("circuit")
    if circ not in CIRCUITS:
        raise ModelError(f"circuito no soportado: {circ!r}; soportados: {sorted(CIRCUITS)}")
    fn, required, optional, formula = CIRCUITS[circ]
    params = model.get("parameters") or {}
    lacking = [r for r in required if r not in params]
    if lacking:
        raise ModelError(f"faltan parámetros requeridos sin valor por defecto: {lacking}")
    env = model.get("environment") or {}
    for k in ("tempMinC", "tempMaxC", "tempRefC", "source"):
        if k not in env:
            raise ModelError(f"environment.{k} no declarado")
    tmin, tmax, tref = float(env["tempMinC"]), float(env["tempMaxC"]), float(env["tempRefC"])
    names = [n for n in required + optional if n in params]
    bounds = {n: _bounds(n, params[n]) for n in names}
    if not all(map(math.isfinite, (tmin, tmax, tref))) or tmin > tmax:
        raise ModelError("rango de temperatura inválido")
    for n, (nom, lo, hi) in bounds.items():
        unit = "F" if n == "C" else "ohm" if n.startswith("R") else "V"
        if params[n].get("unit") != unit:
            raise ModelError(f"parámetro {n}: se requiere unidad explícita {unit}")
        if not all(map(math.isfinite, (nom, lo, hi))) or not lo <= nom <= hi:
            raise ModelError(f"parámetro {n}: rango inválido")
    out["formula"] = formula
    out["assumptions"] = [formula,
                          "Variaciones de parámetros independientes entre sí (sin correlación declarada).",
                          "Coeficientes de temperatura lineales si se declaran; si no, el parámetro no varía con T.",
                          f"Temperatura ambiente entre {tmin} y {tmax} °C (referencia {tref} °C)."]
    out["parameters"] = {n: {"nominal": b[0], "min": b[1], "max": b[2], "source": params[n]["source"],
                             "sourceLevel": params[n]["sourceLevel"]} for n, b in bounds.items()}
    levels = sorted({params[n]["sourceLevel"] for n in names})
    out["sourceLevels"] = levels
    weak = [l for l in levels if l in ("fixture", "heuristica")]
    out["sourceWarning"] = (
        "Hay parámetros de nivel " + ", ".join(weak) + ": el resultado ejercita el modelo y no respalda una "
        "decisión de diseño hasta tener dato de fabricante o medición.") if weak else None

    def evaluate(vals: Dict[str, float], t: float) -> Dict[str, float]:
        adjusted = {n: _at_temp(n, params.get(n, {}), v, t, tref) for n, v in vals.items()}
        if any(v <= 0 for n, v in adjusted.items() if n.startswith("R") or n == "C"):
            raise ModelError("las resistencias y capacitancias deben ser positivas")
        outputs = fn(adjusted)
        if not all(map(math.isfinite, outputs.values())):
            raise ModelError("salida no finita")
        return outputs

    nominal = evaluate({n: b[0] for n, b in bounds.items()}, tref)
    out["nominal"] = nominal
    varying = [n for n, b in bounds.items() if b[1] != b[2]]
    if len(varying) > MAX_CORNER_PARAMS:
        raise ModelError(f"más de {MAX_CORNER_PARAMS} parámetros variables: esquinas limitadas")
    corners = []
    for combo in itertools.product(*[(0, 1)] * len(varying)):
        for t in sorted({tmin, tmax}):
            vals = {n: b[0] for n, b in bounds.items()}
            for n, c in zip(varying, combo):
                vals[n] = bounds[n][1 + c]
            corners.append(({**{n: ("min" if c == 0 else "max") for n, c in zip(varying, combo)}, "T": t},
                            evaluate(vals, t)))
    extremes: Dict[str, Any] = {}
    for key in nominal:
        lo = min(corners, key=lambda c: c[1][key])
        hi = max(corners, key=lambda c: c[1][key])
        extremes[key] = {"min": lo[1][key], "minAt": lo[0], "max": hi[1][key], "maxAt": hi[0]}
    out["corners"] = {"count": len(corners), "variedParameters": varying, "extremes": extremes,
                      "method": "evaluación de todas las combinaciones de extremos × {Tmin, Tmax}"}

    specs = model.get("specs") or {}
    checks = []
    for key, s in specs.items():
        if key not in nominal:
            checks.append({"output": key, "status": "not_executed", "reason": "salida inexistente en el modelo"})
            continue
        if not s.get("source") or (s.get("min") is None and s.get("max") is None):
            checks.append({"output": key, "status": "not_executed", "reason": "límite sin fuente"})
            continue
        ex = extremes[key]
        ok_min = s.get("min") is None or ex["min"] >= float(s["min"])
        ok_max = s.get("max") is None or ex["max"] <= float(s["max"])
        checks.append({"output": key, "limitMin": s.get("min"), "limitMax": s.get("max"), "source": s["source"],
                       "worstMin": ex["min"], "worstMax": ex["max"],
                       "status": "within_limits_in_model" if ok_min and ok_max else "outside_limits_in_model",
                       "marginMin": None if s.get("min") is None else ex["min"] - float(s["min"]),
                       "marginMax": None if s.get("max") is None else float(s["max"]) - ex["max"]})
    out["specChecks"] = checks

    sweep = model.get("sweep")
    if sweep:
        p = sweep.get("param")
        values = sweep.get("values") or []
        if p not in names and p not in optional:
            raise ModelError(f"sweep.param {p!r} no es un parámetro del circuito")
        if len(values) > MAX_SWEEP:
            raise ModelError("barrido demasiado largo")
        rows = []
        for v in values:
            vv = float("inf") if v in (None, "open", "inf") else float(v)
            vals = {n: b[0] for n, b in bounds.items()}
            vals[p] = vv
            if math.isinf(vv) and p != "RL":
                raise ModelError("circuito abierto solo admitido para RL")
            res = evaluate(vals, tref)
            rows.append({"value": "open" if math.isinf(vv) else vv, **res})
        out["sweep"] = {"param": p, "rows": rows, "atTemperatureC": tref, "otherParams": "nominal"}

    mc = model.get("monteCarlo")
    if mc:
        n = int(mc.get("samples", 0))
        if not 1 <= n <= MAX_SAMPLES:
            raise ModelError(f"monteCarlo.samples fuera de [1, {MAX_SAMPLES}]")
        if "seed" not in mc:
            raise ModelError("monteCarlo.seed es obligatorio (reproducibilidad)")
        dist = mc.get("distribution")
        if dist not in ("uniform", "normal_3sigma_truncated"):
            raise ModelError("monteCarlo.distribution: 'uniform' o 'normal_3sigma_truncated'")
        rng = random.Random(int(mc["seed"]))
        samples: Dict[str, List[float]] = {k: [] for k in nominal}
        inside = 0
        for _ in range(n):
            vals = {}
            for name, (nom, lo, hi) in bounds.items():
                if dist == "uniform":
                    vals[name] = rng.uniform(lo, hi)
                else:
                    sig = (hi - lo) / 6 if hi > lo else 0
                    x = rng.gauss((lo + hi) / 2, sig) if sig else nom
                    while not lo <= x <= hi:
                        x = rng.gauss((lo + hi) / 2, sig)
                    vals[name] = x
            t = rng.uniform(tmin, tmax)
            r = evaluate(vals, t)
            ok = True
            for c in checks:
                if c.get("status") in ("within_limits_in_model", "outside_limits_in_model"):
                    s = specs[c["output"]]
                    if (s.get("min") is not None and r[c["output"]] < float(s["min"])) or \
                            (s.get("max") is not None and r[c["output"]] > float(s["max"])):
                        ok = False
            inside += ok
            for k, v in r.items():
                samples[k].append(v)
        stats = {}
        for k, arr in samples.items():
            arr.sort()
            stats[k] = {"mean": statistics.fmean(arr), "stdev": statistics.pstdev(arr), "min": arr[0], "max": arr[-1],
                        "p0_135": arr[int(0.00135 * (n - 1))], "p50": arr[int(0.5 * (n - 1))],
                        "p99_865": arr[int(0.99865 * (n - 1))]}
        frac = inside / n if checks and all(c["status"] != "not_executed" for c in checks) else None
        corner_out = any(c.get("status") == "outside_limits_in_model" for c in checks)
        out["monteCarlo"] = {"samples": n, "seed": int(mc["seed"]), "distribution": dist, "stats": stats,
                             "fractionWithinSpecsInModel": frac,
                             "temperature": "uniforme entre Tmin y Tmax",
                             "cornerDisagreement": bool(corner_out and frac == 1.0),
                             "note": "Fracción dentro de límites según el modelo, no rendimiento de producción."}
        if out["monteCarlo"]["cornerDisagreement"]:
            out["monteCarlo"]["cornerDisagreementNote"] = (
                "Ninguna muestra salió de límites, pero una esquina de peor caso sí: el muestreo no cubrió esa "
                "región. Manda el análisis de esquinas; un 100 % muestral no es una garantía.")

    th = model.get("thermal")
    if th:
        out["thermal"] = _thermal(th, extremes, tmax)
    out["result"] = "executed"
    out["requiresBench"] = _bench(model)
    out["ngspiceCrossCheck"] = ({"result": "not_executed", "notExecutedReason": "ngspice no está instalado"}
                                if shutil.which("ngspice") is None else
                                {"result": "not_executed", "notExecutedReason": "ngspice disponible; cruce no implementado"})
    out["environmentInfo"] = {"python": platform.python_version(), "platform": platform.platform()}
    return out


def _thermal(th: Dict[str, Any], extremes: Dict[str, Any], tamb_max: float) -> Dict[str, Any]:
    out: Dict[str, Any] = {"model": "Tj = Ta + P·θJA (resistencia térmica concentrada, régimen permanente)"}
    pkey = th.get("powerOutput")
    if pkey not in extremes or not pkey.startswith("P_"):
        return {**out, "result": "not_executed", "notExecutedReason": f"powerOutput {pkey!r} no existe"}
    theta = th.get("thetaJA_CperW")
    if not isinstance(theta, dict) or "value" not in theta or not theta.get("source"):
        return {**out, "result": "not_executed",
                "notExecutedReason": "θJA no declarado con fuente (hoja de datos o medición); no se usa un valor típico"}
    pmax = extremes[pkey]["max"]
    tj = tamb_max + pmax * float(theta["value"])
    res = {**out, "result": "executed", "powerWorstW": pmax, "ambientMaxC": tamb_max, "thetaJA": theta,
           "tjWorstC": tj,
           "method": "potencia máxima entre esquinas evaluadas con temperatura ambiente máxima; puede haber un extremo interior"}
    lim = th.get("tjMaxC")
    if isinstance(lim, dict) and "value" in lim and lim.get("source"):
        res["tjLimit"] = lim
        res["status"] = "within_limit_in_model" if tj <= float(lim["value"]) else "outside_limit_in_model"
        res["marginC"] = float(lim["value"]) - tj
    der = th.get("derating")
    if isinstance(der, dict) and all(k in der for k in ("ratedPowerW", "fullPowerUpToC", "zeroPowerAtC", "source")):
        a, b, pr = float(der["fullPowerUpToC"]), float(der["zeroPowerAtC"]), float(der["ratedPowerW"])
        allowed = pr if tamb_max <= a else max(0.0, pr * (b - tamb_max) / (b - a))
        res["derating"] = {"allowedPowerAtAmbientMaxW": allowed, "source": der["source"],
                           "status": "within_derating_in_model" if pmax <= allowed else "outside_derating_in_model"}
    res["limits"] = ["sin conducción por cobre ni radiación modelada aparte de θJA",
                     "θJA depende del montaje real; la placa puede diferir de la condición de la hoja de datos"]
    return res


def _bench(model: Dict[str, Any]) -> List[str]:
    items = ["Medir las salidas en banco con instrumentos calibrados en las esquinas de temperatura declaradas.",
             "Verificar las distribuciones reales de los componentes del lote (las tolerancias de catálogo no son la distribución).",
             "Ensayo térmico (termopar o cámara) en el montaje real; θJA de hoja de datos no representa la placa.",
             "Envejecimiento, humedad, vibración y EMC: no modelados; requieren laboratorio."]
    if model.get("circuit") == "led_series_resistor":
        items.insert(0, "Curva I–V real del LED y su variación con temperatura (el modelo usa Vf constante).")
    return items
