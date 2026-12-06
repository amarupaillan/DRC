from senales import exigir


def informe_kicad(j):
    esquema = j.get("$schema", "")
    if esquema == "https://schemas.kicad.org/drc.v1.json":
        secciones = ["violations", "unconnected_items", "schematic_parity"]
        exigir(
            all(isinstance(j.get(s), list) for s in secciones), "Reporte DRC truncado."
        )
        grupos = [(s, j[s]) for s in secciones]
    elif esquema == "https://schemas.kicad.org/erc.v1.json":
        hojas = j.get("sheets")
        exigir(
            isinstance(hojas, list) and any(h.get("path") == "/" for h in hojas),
            "Falta la hoja raíz del ERC.",
        )
        grupos = [
            ("sheets/" + str(i) + "/violations", h["violations"])
            for i, h in enumerate(hojas)
        ]
    else:
        raise ValueError("Esquema JSON KiCad desconocido.")
    for k in ("source", "kicad_version", "coordinate_units"):
        exigir(isinstance(j.get(k), str) and j[k], "Identidad del reporte incompleta.")
    exigir(
        isinstance(j.get("included_severities"), list)
        and j["included_severities"]
        and isinstance(j.get("ignored_checks"), list),
        "Cobertura del reporte ausente.",
    )
    marcas = []
    for sec, vs in grupos:
        exigir(isinstance(vs, list), "Sección de marcadores inválida.")
        for i, v in enumerate(vs):
            exigir(
                all(
                    isinstance(v.get(k), str)
                    for k in ("type", "severity", "description")
                ),
                "Marcador inválido.",
            )
            marcas.append(
                {
                    "puntero": "/" + sec + "/" + str(i),
                    "regla": v["type"],
                    "severidad": v["severity"],
                    "texto": v["description"],
                    "excluido": v.get("excluded", False),
                }
            )
    return {
        "marcas": marcas,
        "version": j["kicad_version"],
        "fuente_declarada": j["source"],
        "severidades": j["included_severities"],
        "omitidos": j["ignored_checks"],
        "alcance": "Informe importado. La paridad y las condiciones ejecutadas requieren los argumentos de la corrida.",
    }
