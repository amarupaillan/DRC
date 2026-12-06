"""Reconstrucción de incidencias pin–red y motivos eléctricos de dos terminales."""

from collections import defaultdict, Counter
from decimal import Decimal
import re
from senales import exigir


def arbol_cad(texto, raiz):
    # Formato KiCad s-expression. Las cadenas pueden contener texto con paréntesis.
    patron = re.compile(r'\s+|"(?:[^"\\]|\\.)*"|[()]|[^\s()"]+')
    stack = [[]]
    pos = 0
    for n, m in enumerate(patron.finditer(texto)):
        exigir(
            m.start() == pos and n < 2000000 and len(stack) < 192,
            "Estructura CAD excesiva o incompleta.",
        )
        pos = m.end()
        token = m[0]
        if token.isspace():
            continue
        if token == "(":
            hijo = []
            stack[-1].append(hijo)
            stack.append(hijo)
        elif token == ")":
            exigir(len(stack) > 1, "Cierre inesperado.")
            stack.pop()
        else:
            stack[-1].append(
                re.sub(r'\\(["\\])', r"\1", token[1:-1])
                if token.startswith('"')
                else token
            )
    exigir(
        pos == len(texto) and len(stack) == 1 and len(stack[0]) == 1, "PCB incompleta."
    )
    placa = stack[0][0]
    exigir(
        isinstance(placa, list) and placa and placa[0] == raiz,
        "Falta raíz " + raiz + ".",
    )
    return placa


def subhojas(texto):
    raiz = arbol_cad(texto, "kicad_sch")
    resultados = []
    for hoja in raiz:
        if not isinstance(hoja, list) or hoja[:1] != ["sheet"]:
            continue
        archivos = [
            p[2]
            for p in hoja
            if isinstance(p, list)
            and len(p) >= 3
            and p[0] == "property"
            and str(p[1]).lower() in ("sheetfile", "sheet file")
        ]
        exigir(
            len(archivos) == 1 and isinstance(archivos[0], str),
            "Subhoja sin archivo inequívoco.",
        )
        resultados.extend(archivos)
    return resultados


def inventario_placa(texto):
    placa = arbol_cad(texto, "kicad_pcb")

    def hijos(p, k):
        return [v for v in p if isinstance(v, list) and v and v[0] == k]

    nets = {e[1]: e[2] for e in hijos(placa, "net") if len(e) == 3}
    componentes, pines = {}, {}
    for pieza in hijos(placa, "footprint") + hijos(placa, "module"):
        campos = {e[1]: e[2] for e in hijos(pieza, "property") if len(e) >= 3}
        campos.update(
            {
                e[1].capitalize(): e[2]
                for e in hijos(pieza, "fp_text")
                if len(e) >= 3 and e[1] in {"reference", "value"}
            }
        )
        ref = campos.get("Reference")
        exigir(ref and ref not in componentes, "Huella sin referencia inequívoca.")
        attrs = [a for e in hijos(pieza, "attr") for a in e[1:]]
        componentes[ref] = {
            "valor": campos.get("Value", ""),
            "huella": pieza[1],
            "dnp": "dnp" in attrs,
            "excluir_bom": "exclude_from_bom" in attrs,
        }
        for pad in hijos(pieza, "pad"):
            red = hijos(pad, "net")
            if len(pad) < 2 or not pad[1] or not red:
                continue
            r = red[0]
            if len(r) > 2:
                nombre = r[2]
            elif r[1].isdigit():
                exigir(r[1] == "0" or r[1] in nets, "ID de red sin nombre.")
                nombre = nets.get(r[1], "")
            else:
                nombre = r[1]
            if not nombre:
                continue
            pin = ref + "." + pad[1]
            exigir(
                pin not in pines or pines[pin] == nombre,
                "Pad compartido en redes distintas.",
            )
            pines[pin] = nombre
    return {"componentes": componentes, "pines": pines}


def ohm(valor):
    s = str(valor).strip().replace("Ω", "")
    m = re.fullmatch(r"(\d+)([RrKkM])(\d+)", s)
    if m:
        s = m[1] + "." + m[3] + m[2]
    m = re.fullmatch(r"(\d+(?:\.\d+)?)([RrKkM]?)", s)
    if not m:
        return None
    r = (
        Decimal(m[1])
        * {"": 1, "R": 1, "r": 1, "K": 1000, "k": 1000, "M": 1000000}[m[2]]
    )
    return r if 0 < r <= Decimal("1e15") else None


def patrones(inv, protegidas=()):
    comp, pines = inv["componentes"], inv["pines"]
    exigir(isinstance(comp, dict) and isinstance(pines, dict), "Inventario inválido.")
    nodos = defaultdict(list)
    por_ref = defaultdict(list)
    for pin, red in pines.items():
        ref, sep, num = pin.rpartition(".")
        exigir(
            sep and num and ref in comp and isinstance(red, str) and red,
            "Pin o red desconocidos.",
        )
        nodos[red].append(pin)
        por_ref[ref].append((num, red))
    tipos = {}
    valores = {}
    extremos = {}
    for ref, c in comp.items():
        exigir(
            isinstance(c, dict)
            and isinstance(c.get("valor"), str)
            and isinstance(c.get("huella"), str)
            and type(c.get("dnp")) is bool
            and type(c.get("excluir_bom")) is bool,
            "Se requieren valor, huella y atributos de montaje.",
        )
        terminales = por_ref[ref]
        if (
            c["dnp"]
            or c["excluir_bom"]
            or len(terminales) != 2
            or terminales[0][1] == terminales[1][1]
        ):
            continue
        m = re.fullmatch(r"([RC])\d+", ref, re.I)
        if c.get("primitivo") in ("R", "C"):
            tipo = c["primitivo"]
        elif m:
            tipo = m[1].upper()
        else:
            continue
        tipos[ref] = tipo
        extremos[ref] = sorted(v for _, v in terminales)
        if tipo == "R":
            valores[ref] = ohm(c["valor"])
    puertos = defaultdict(list)
    for ref, redes in extremos.items():
        if tipos[ref] == "R":
            puertos[tuple(redes)].append(ref)
    lista = []

    def crear(tipo, refs, redes, eq=None):
        lista.append(
            {
                "tipo": tipo,
                "referencias": sorted(refs),
                "redes": list(redes),
                "pines": {ref: {n: r for n, r in por_ref[ref]} for ref in sorted(refs)},
                "equivalente_ohm": float(eq) if eq is not None else None,
                "decision": "hipotesis",
                "ensayos": [
                    "confirmar rol y puertos en el esquema",
                    "comparar respuesta de los puertos bajo carga y tolerancia",
                    "comprobar disipación y tensión por pieza",
                ],
            }
        )

    for redes, refs in puertos.items():
        if len(refs) > 1:
            eq = (
                1 / sum(1 / valores[r] for r in refs)
                if all(valores[r] for r in refs)
                else None
            )
            crear("resistores_paralelo", refs, redes, eq)
    for red, pins in sorted(nodos.items()):
        refs = sorted({p.rsplit(".", 1)[0] for p in pins})
        if len(refs) != 2 or len(pins) != 2 or not all(r in tipos for r in refs):
            continue
        a, b = refs
        exteriores = [r for ref in refs for r in extremos[ref] if r != red]
        if exteriores[0] == exteriores[1]:
            continue
        if tipos[a] == tipos[b] == "R":
            protegida = (
                red == "0"
                or red in protegidas
                or bool(
                    re.search(
                        r"(?:^|[/_])(GND|AGND|DGND|VCC|VDD|VSS|VIN|VOUT|VBAT)(?:$|[_0-9])",
                        red,
                        re.I,
                    )
                )
            )
            crear(
                "resistores_serie",
                refs,
                [exteriores[0], red, exteriores[1]],
                valores[a] + valores[b] if valores[a] and valores[b] else None,
            )
            lista[-1].update(
                nodo_intermedio=red,
                retencion="conservar puerto"
                if protegida
                else "confirmar que el nodo es privado y no se usa para medida, ajuste o equilibrado",
            )
        elif tipos[a] != tipos[b]:
            crear("union_RC", refs, [exteriores[0], red, exteriores[1]])
            lista[-1]["ensayos"] = [
                "identificar entrada, salida, referencia e impedancia de carga",
                "contrastar ganancia, fase y transitorio",
            ]
    for h in lista:
        if (
            h["tipo"].startswith("resistores")
            and h["equivalente_ohm"] is not None
            and h.get("retencion") != "conservar puerto"
        ):
            h["propuesta"] = {
                "operacion": "sustituir_en_una_copia",
                "retirar": h["referencias"],
                "resistor_ohm": h["equivalente_ohm"],
                "entre": [h["redes"][0], h["redes"][-1]],
                "supuestos": [
                    "resistores lineales ideales",
                    "preservar potencia, tolerancia, tensión y todas las funciones del nodo",
                ],
            }
    # Vecindarios con el mismo multiconjunto de pasivos y el mismo número
    # de terminales externos señalan posibles celdas repetidas.
    firmas = defaultdict(list)
    for red, pins in sorted(nodos.items()):
        refs = sorted({p.rsplit(".", 1)[0] for p in pins})
        if 2 <= len(refs) <= 8:
            miembros = tuple(
                sorted(
                    (tipos[r], comp[r]["valor"], comp[r]["huella"])
                    for r in refs
                    if r in tipos
                )
            )
            if len(miembros) >= 2:
                firmas[(miembros, len(refs) - len(miembros))].append(
                    {"red": red, "referencias": refs}
                )
    vecindarios = [
        {
            "pasivos": [{"tipo": t, "valor": v, "huella": h} for t, v, h in firma],
            "otras_referencias": otras,
            "apariciones": apariciones,
        }
        for (firma, otras), apariciones in firmas.items()
        if len(apariciones) > 1
    ]
    counts = Counter(c["tipo"] for c in lista)
    return {
        "componentes": len(comp),
        "redes": len(nodos),
        "pines_con_red": len(pines),
        "patrones": lista,
        "vecindarios_repetidos": vecindarios,
        "repeticiones": {k: v for k, v in counts.items() if v > 1},
        "limites": [
            "Tipo de pasivo inferido de la referencia y dos terminales. Confirmar símbolo y MPN.",
            "La red describe conectividad declarada. Función, carga, accesos externos y potencia requieren evidencia.",
            "Los patrones pueden compartir piezas. Ensayar una hipótesis por revisión.",
        ],
    }


def ficha_divisor(inv, peticion, protegidas):
    """Sigue la cadena desde los puertos reales. Rechaza ramificaciones y piezas fuera de esta familia."""
    puertos = peticion["puertos"]
    exigir(
        isinstance(puertos, dict)
        and set(puertos) == {"entrada", "salida", "retorno"}
        and all(isinstance(v, str) and v for v in puertos.values())
        and len(set(puertos.values())) == 3,
        "Tres puertos distintos con nombres de red exactos.",
    )
    comp, pines = inv["componentes"], inv["pines"]
    extremos = defaultdict(list)
    por_red = defaultdict(list)
    for pin, red in pines.items():
        ref, _, n = pin.rpartition(".")
        extremos[ref].append(red)
    montados = set()
    for ref, c in comp.items():
        exigir(not c["dnp"], "La familia no representa alternativas DNP.")
        conexiones = extremos[ref]
        if (
            re.fullmatch(r"TP\d+", ref)
            and len(conexiones) == 1
            and conexiones[0] in puertos.values()
        ):
            continue
        exigir(
            re.fullmatch(r"R\d+", ref)
            and len(conexiones) == 2
            and len(set(conexiones)) == 2
            and not c["excluir_bom"]
            and ohm(c["valor"]) is not None,
            "La familia no conserva el componente " + ref + ".",
        )
        montados.add(ref)
        for red in conexiones:
            por_red[red].append(ref)
    lista = []
    visitas = set()
    redes = []
    nodo = puertos["entrada"]
    while nodo != puertos["retorno"]:
        exigir(nodo not in redes, "Ciclo en el camino resistivo.")
        redes.append(nodo)
        sig = [r for r in por_red[nodo] if r not in visitas]
        exigir(len(sig) == 1, "Camino interrumpido o con derivaciones en " + nodo)
        ref = sig[0]
        visitas.add(ref)
        lista.append(ref)
        nodo = next(v for v in extremos[ref] if v != nodo)
    exigir(
        visitas == montados
        and redes[-1:] == [puertos["salida"]]
        and 2 <= len(lista) <= 7,
        "Se requieren 1–6 resistores superiores, uno inferior y ninguna rama adicional.",
    )
    exigir(not set(redes[1:-1]) & set(protegidas), "Un nodo intermedio está protegido.")
    condiciones = peticion["condiciones"]
    campos = {
        "valores_permitidos_ohm",
        "vin_V",
        "carga_ohm",
        "tolerancia_rel",
        "salida_V",
        "potencia_max_W",
        "tension_max_resistor_V",
    }
    exigir(
        isinstance(condiciones, dict) and set(condiciones) == campos,
        "Faltan condiciones del producto o hay campos desconocidos.",
    )
    rs = [float(ohm(comp[r]["valor"])) for r in lista]
    return {**condiciones, "superiores_ohm": rs[:-1], "inferior_ohm": rs[-1]}, {
        "camino": lista,
        "redes": redes + [nodo],
        "puertos": puertos,
        "alcance": "Hipótesis de familia de divisor en DC. La geometría nueva, tecnología y MPN requieren revisión.",
    }
