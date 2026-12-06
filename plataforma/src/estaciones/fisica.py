"""Adaptadores de resultados de knowledge y del modelo de dilatación libre."""

from senales import exigir, numero, serie


def escalar(v, u):
    return serie([0], [v], "muestra", u)


def interpretar(j):
    if j.get("id") == "MAT-01" or ("casos" in j and "tolerancia_absoluta_m" in j):
        previo = j.get("id") == "MAT-01"
        tol = numero(j["tolerancia_absoluta_m"])
        exigir(tol >= 0, "Tolerancia negativa.")
        ss = {}
        controles = []
        for c in j["resultados" if previo else "casos"]:
            nombre = c["caso" if previo else "id"]
            exigir(
                isinstance(nombre, str) and nombre and nombre not in ss,
                "ID de caso ambiguo.",
            )
            if previo:
                y = numero(c["observado_m"])
            else:
                l = numero(c["longitud_inicial_m"])
                exigir(l > 0, "Longitud inicial inválida.")
                y = numero(
                    l
                    * numero(c["coeficiente_por_K"])
                    * numero(c["incremento_temperatura_K"])
                )
            ref = numero(c["esperado_m"])
            ss[nombre] = escalar(y, "m")
            controles.append(
                {
                    "caso": nombre,
                    "calculado_m": y,
                    "referencia_m": ref,
                    "cumple": abs(y - ref) <= tol,
                }
            )
        exigir(ss, "Faltan los casos de expansión.")
        return (
            "expansion-importada" if previo else "expansion-lineal",
            ss,
            {
                "controles": controles,
                "tolerancia_m": tol,
                "alcance": "Dilatación libre en el eje y régimen térmico de la ficha.",
            },
            any(not c["cumple"] for c in controles),
        )
    if "sha256_runner" in j and "calculado" in j and "mallas" in j:
        units = {
            "area_m2": "m2",
            "inercia_m4": "m4",
            "reaccion_vertical_N": "N",
            "momento_interno_raiz_Nm": "Nm",
            "tension_superior_raiz_Pa": "Pa",
            "deformacion_superior_raiz": "1",
            "flecha_punta_m": "m",
            "frecuencia_1_Hz": "Hz",
            "amplitud_Pa": "Pa",
            "tension_media_Pa": "Pa",
        }
        exigir(
            set(j["calculado"]) == set(units)
            and isinstance(j["comprobaciones"], dict)
            and set(units) <= set(j["comprobaciones"])
            and all(type(v) is bool for v in j["comprobaciones"].values()),
            "Informe de voladizo incompleto.",
        )
        ss = {k: escalar(j["calculado"][k], u) for k, u in units.items()}
        return (
            "mecanica-importada",
            ss,
            {
                "comprobaciones_declaradas": j["comprobaciones"],
                "mallas": j["mallas"],
                "fuente_declarada": j["sha256_runner"],
            },
            not all(j["comprobaciones"].values()),
        )
    if "MET-01" in j and "MET-02" in j:
        a, b = j["MET-01"], j["MET-02"]
        lo, hi = map(numero, a["requisito_um"])
        x = [numero(v) for v in a["esquinas_um"]]
        exigir(lo <= hi and len(x) == 4, "Faltan esquinas de tolerancia.")
        l, h = map(numero, b["aceptacion_um"])
        exigir(l <= h, "Banda de aceptación vacía.")
        y = [numero(v["juego_um"]) for v in b["observaciones"]]
        exigir(y, "Faltan las observaciones.")
        ss = {
            "juego_calculado": serie(range(4), x, "muestra", "um"),
            "juego_observado": serie(range(len(y)), y, "muestra", "um"),
            "incertidumbre_expandida": escalar(b["U_um"], "um"),
        }
        fuera = [i for i, v in enumerate(y) if not l <= v <= h]
        return (
            "metrologia-importada",
            ss,
            {
                "banda_aceptacion_um": [l, h],
                "indices_fuera_de_banda": fuera,
                "alcance": "Decisión por observación contra la banda guardada. Las fixtures pueden contener controles adversos deliberados.",
            },
            bool(fuera) or min(x) < lo or max(x) > hi,
        )
    return None
