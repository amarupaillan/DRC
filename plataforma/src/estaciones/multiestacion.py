"""Estaciones locales de ingeniería. Ningún comando se toma de los archivos analizados."""

import csv
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import xml.etree.ElementTree as ET

from cad import informe_kicad
from cola import almacen, actualizar, registrar_perfil, sha, tareas
from fisica import interpretar as interpretar_fisica
from inversa import ficha_divisor, inventario_placa, patrones, subhojas
from ondas import raw, vcd
from senales import (
    combinar,
    escala,
    exigir,
    numero,
    resumen,
    serie,
    tabular,
    tabla_con_cobertura,
    touchstone,
)

AQUI = Path(__file__).resolve().parent
REPO = AQUI.parents[2]
sys.path.insert(0, str(AQUI.parent / "pcb"))
from netlist import inventario

MAX_BYTES = 16 * 1024 * 1024
CAD = {".kicad_pro", ".kicad_sch", ".kicad_pcb"}
AUX = {".kicad_sym", ".kicad_mod", ".kicad_dru", ".kicad_wks", ".kicad_prl"}
CRITERIO = "Reprocesar la entrada original, contrastar el resultado con una referencia conocida y un control adverso."
PROBLEMAS = (
    AttributeError,
    ValueError,
    OSError,
    KeyError,
    IndexError,
    TypeError,
    OverflowError,
    ArithmeticError,
    csv.Error,
    ET.ParseError,
    StopIteration,
    RecursionError,
    subprocess.SubprocessError,
)


def guardar(p, valor):
    tmp = p.with_name("." + p.name + ".tmp")
    tmp.write_text(
        json.dumps(valor, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    )
    tmp.replace(p)


def comando(args, cwd, timeout):
    env = {
        k: os.environ[k]
        for k in (
            "HOME",
            "PATH",
            "TMPDIR",
            "KICAD_CLI",
            "KICAD10_SYMBOL_DIR",
            "KICAD10_FOOTPRINT_DIR",
            "NGSPICE_LIBRARY",
        )
        if k in os.environ
    }
    env.update(PYTHONDONTWRITEBYTECODE="1", LC_ALL="C")
    try:
        res = subprocess.run(
            args,
            cwd=cwd,
            env=env,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired as e:
        raise ValueError("Se agotó el tiempo del motor.") from e
    return res


def json_seguro(texto):
    def objeto(pares):
        d = {}
        for k, v in pares:
            exigir(k not in d, "Clave JSON duplicada: " + k)
            d[k] = v
        return d

    return json.loads(
        texto, object_pairs_hook=objeto, parse_constant=lambda s: numero(s)
    )


def analizar_json(j, protegidas):
    exigir(
        isinstance(j, dict),
        "Se requiere un objeto JSON con esquema o claves reconocibles.",
    )
    fisica = interpretar_fisica(j)
    if fisica:
        return fisica
    if j.get("$schema", "") in (
        "https://schemas.kicad.org/drc.v1.json",
        "https://schemas.kicad.org/erc.v1.json",
    ):
        d = informe_kicad(j)
        return "reporte-kicad", {}, d, bool(d["marcas"])
    if "componentes" in j and "pines" in j:
        return "ingenieria-inversa", {}, patrones(j, protegidas), False
    if j.get("formato") == "drc.senales.v1":
        ss = j["senales"]
        exigir(isinstance(ss, dict) and ss, "Faltan señales.")
        return (
            "senales-json",
            {k: serie(v["x"], v["y"], v["eje"], v["unidad"]) for k, v in ss.items()},
            {},
            False,
        )
    if "controles" in j and j.get("modo") == "simulación":
        ss = {}
        controles = []
        exigir(isinstance(j["controles"], dict) and j["controles"], "Faltan controles.")
        for k, v in j["controles"].items():
            esperado, observado, tol = (
                numero(v[x]) for x in ("esperado", "observado", "tolerancia_absoluta")
            )
            exigir(tol >= 0, "Tolerancia negativa.")
            ss[k] = serie([0], [observado], "muestra", v["unidad"])
            controles.append(
                {
                    "senal": k,
                    "esperado": esperado,
                    "observado": observado,
                    "unidad": v["unidad"],
                    "tolerancia": tol,
                    "cumple": abs(observado - esperado) <= tol,
                }
            )
        return (
            "controles-importados",
            ss,
            {"controles": controles},
            any(not c["cumple"] for c in controles),
        )
    if "medidas" in j and "motor" in j and "ngspice" in str(j["motor"]).lower():
        ss = {}
        for m in j["medidas"]:
            k = m["caso"]
            exigir(k not in ss, "Caso SPICE repetido.")
            ss[k] = serie([0], [m["salida_V"]], "muestra", "V")
        exigir(ss, "Resultado SPICE vacío.")
        return "esquinas-importadas", ss, {"motor_declarado": j["motor"]}, False
    if j.get("contractVersion") == "pcbqa.v1":
        estado = j["result"]
        marcas = j["findings"]
        exigir(
            estado in ("findings", "no_findings", "not_executed", "tool_error")
            and isinstance(marcas, list),
            "Resultado PCBQA inválido.",
        )
        exigir(estado != "findings" or marcas, "Estado findings sin marcadores.")
        exigir(
            estado != "no_findings" or not marcas,
            "Hallazgos incompatibles con el resultado.",
        )
        exigir(
            estado not in ("not_executed", "tool_error"),
            "El informe importado declara "
            + estado
            + ": "
            + str(
                j.get("notExecutedReason") or j.get("toolError") or "revisar corrida"
            ),
        )
        return (
            "informe-pcbqa",
            {},
            {
                "estado_declarado": estado,
                "motor": j["engine"],
                "revision": j["revisionId"],
                "marcas": marcas,
            },
            bool(marcas),
        )
    raise ValueError("JSON legible con esquema aún sin adaptador.")


def archivos(src):
    if src.is_file():
        return [src]
    exigir(src.is_dir(), "La entrada debe ser un archivo o directorio.")
    paths = []
    for base, dirs, files in os.walk(src, followlinks=False):
        for d in dirs:
            if (Path(base) / d).is_symlink():
                paths.append(Path(base) / d)
        estado = Path(os.getenv("DRC_STATE_DIR", REPO / "plataforma/.estado")).resolve()
        dirs[:] = sorted(
            d
            for d in dirs
            if d not in {".git", "node_modules", "__pycache__", ".estado"}
            and not (Path(base) / d).is_symlink()
            and (Path(base) / d).resolve() != estado
        )
        for f in sorted(files):
            p = Path(base) / f
            paths.append(p)
            exigir(
                len(paths) <= 512,
                "Más de 512 archivos. Selecciona un proyecto o lote menor.",
            )
    return paths


def ruta_hoja(sheet, nombre, proyecto):
    return (sheet.parent / nombre.replace("${KIPRJMOD}", str(proyecto))).resolve()


def referenciadas(paths):
    fichas = set()
    for p in paths:
        if (
            p.suffix == ".kicad_sch"
            and not p.is_symlink()
            and p.is_file()
            and p.stat().st_size <= MAX_BYTES
        ):
            try:
                for h in subhojas(p.read_text()):
                    fichas.add(ruta_hoja(p, h, p.parent))
            except PROBLEMAS:
                continue  # la lectura completa informará el fallo de esta raíz
    return fichas


def faltantes_esquema(root):
    pendientes = [root]
    vistas = set()
    faltantes = []
    while pendientes:
        p = pendientes.pop()
        if p in vistas:
            continue
        vistas.add(p)
        exigir(len(vistas) <= 512, "Jerarquía de esquema excesiva.")
        for nombre in subhojas(p.read_text()):
            h = ruta_hoja(p, nombre, root.parent)
            if root.parent not in h.parents or not h.is_file():
                faltantes.append(nombre)
            else:
                pendientes.append(h)
    return faltantes


def es_aux(p, paths):
    if p.suffix.lower() in CAD:
        for ext in [".kicad_pro", ".kicad_pcb", ".kicad_sch"]:
            par = p.with_suffix(ext)
            if par in paths:
                return p != par
    return (
        p.suffix.lower() in AUX or p.name in ("sym-lib-table", "fp-lib-table")
    ) and any(q.suffix in CAD and q.parent in (p.parent, *p.parents) for q in paths)


def simular(texto, out, protegidas):
    from motor_spice import preparar, cantidad

    deck, _, _ = preparar(texto)
    comp = {}
    pins = {}
    puertos = list(protegidas)
    for ln in deck[1:-1]:
        w = ln.split()
        pref = w[0][0].upper()
        if w[0] == ".meas":
            puertos.append(w[4][2:-1])
            continue
        if pref == ".":
            continue
        n = {"M": 4, "Q": 3, "E": 4, "G": 4}.get(pref, 2)
        valor = str(cantidad(w[3])) if pref in ("R", "C", "L") else " ".join(w[1 + n :])
        comp[w[0]] = {
            "primitivo": pref,
            "valor": valor,
            "huella": "",
            "dnp": False,
            "excluir_bom": False,
        }
        for i, nodo in enumerate(w[1 : 1 + n], 1):
            pins[w[0] + "." + str(i)] = nodo
    invent = {"componentes": comp, "pines": pins}
    guardar(out / "inventario.json", invent)
    topologia = {"inversa": patrones(invent, puertos), "inventario": "inventario.json"}
    f = out / "modelo.cir"
    f.write_text(texto)
    res = comando([sys.executable, "-B", str(AQUI / "motor_spice.py"), str(f)], out, 25)
    if res.returncode != 0:
        return (
            "modelo-spice",
            {},
            {
                **topologia,
                "vacios_estacion": {
                    "simular": res.stderr.decode(errors="replace")[-800:].strip()
                    or "Falló libngspice."
                },
            },
            False,
        )
    d = json.loads(res.stdout)
    ss = {}
    informes = {}
    for tipo in d["analisis"]:
        p = out / (tipo + ".raw")
        exigir(p.stat().st_size <= MAX_BYTES, "RAW excede el límite de lectura.")
        b = p.read_bytes()
        ondas, _ = raw(b.decode())
        informes[p.name] = sha(b)
        ss.update({tipo + ":" + k: v for k, v in ondas.items()})
    for k, y in d["mediciones_tran_V"].items():
        ss["meas:" + k] = serie([0], [y], "muestra", "V")
    return (
        "simulacion-ngspice",
        ss,
        {**topologia, **d, "reportes_sha256": informes},
        False,
    )


def lector(p, b, db, out, protegidas):
    ext = p.suffix.lower()
    texto = b.decode("utf-8-sig")
    t = texto.lstrip()
    if t.startswith("(kicad_pcb"):
        inv = inventario_placa(texto)
        guardar(out / "inventario.json", inv)
        return (
            "ingenieria-inversa-pcb",
            {},
            {**patrones(inv, protegidas), "inventario": "inventario.json"},
            False,
        )
    if t.startswith(("{", "[")):
        j = json_seguro(texto)
        if isinstance(j, dict) and "superiores_ohm" in j and "inferior_ohm" in j:
            f = out / "ficha.json"
            f.write_bytes(b)
            r = comando([str(REPO / "pcbqa/pcb"), "calcular-divisor", str(f)], out, 15)
            exigir(
                r.returncode in (0, 1),
                r.stderr.decode(errors="replace")[-500:]
                or "Ficha de divisor inválida.",
            )
            d = json.loads(r.stdout)
            ss = {
                k: serie([0], [v], "muestra", "V")
                for k, v in zip(("VOUT_min", "VOUT_max"), d["salida_V"])
            }
            return "ficha-divisor", ss, d, not d["dentro"]
        return analizar_json(j, protegidas)
    if t.startswith("<"):
        exigir(
            "<!DOCTYPE" not in texto.upper() and "<!ENTITY" not in texto.upper(),
            "XML con declaraciones externas sin adaptador.",
        )
        inv = inventario(ET.fromstring(texto))
        guardar(out / "inventario.json", inv)
        return (
            "ingenieria-inversa-xml",
            {},
            {**patrones(inv, protegidas), "inventario": "inventario.json"},
            False,
        )
    if re.search(r"(?im)^Plotname:", texto) and re.search(
        r"(?im)^No\. Variables:", texto
    ):
        ss, d = raw(texto)
        return "raw-ascii", ss, d, False
    if ext == ".vcd" or "$enddefinitions" in texto[:65536]:
        return "digital-vcd", {}, vcd(texto), False
    if ext in (".s1p", ".s2p"):
        ss, d = touchstone(texto, int(ext[2]))
        return "touchstone", ss, d, False
    if ext in (".cir", ".sp", ".spice", ".ckt") or re.search(r"(?im)^\.end\s*$", texto):
        return simular(texto, out, protegidas)
    primera = texto.splitlines()[0] if texto.splitlines() else ""
    for row in db.execute("SELECT id,cuerpo FROM perfiles WHERE extension=?", (ext,)):
        perfil = json.loads(row["cuerpo"])
        cab = next(csv.reader([primera], delimiter=perfil["separador"]))
        if [c.strip() for c in cab] == perfil["cabecera"]:
            return "tabla-perfil", tabular(texto, perfil), {"perfil": row["id"]}, False
    if ext in (".csv", ".tsv") or ("[" in primera and "]" in primera):
        ss, vacios = tabla_con_cobertura(texto)
        return (
            "tabla-unidades",
            ss,
            {"deteccion": "cabecera con unidades", "vacios_estacion": vacios},
            False,
        )
    raise ValueError("Formato sin lector acreditado: " + (ext or "sin extensión"))


def medir_cad(p, huella, out, protegidas):
    copia = out / "kicad"
    r = comando([str(REPO / "pcbqa/pcb"), "verificar", str(p), str(copia)], out, 210)
    f = copia / "verificacion.json"
    exigir(
        f.is_file(),
        "KiCad: " + (r.stderr.decode(errors="replace")[-500:] or "sin registro"),
    )
    j = json.loads(f.read_text())
    exigir(
        j["entradas"].get(p.name) == huella,
        "Cambió el archivo durante la verificación.",
    )
    d = {
        "version": j["version"],
        "corrida": "kicad/verificacion.json",
        "motores": j["resultados"],
        "limites": j["sinComprobar"],
    }
    vacios = {}
    hallazgo = False
    sch = copia / "proyecto" / p.with_suffix(".kicad_sch").name
    if sch.exists():
        try:
            faltantes = faltantes_esquema(sch)
            if faltantes:
                vacios["jerarquia"] = "Faltan subhojas en la copia: " + ", ".join(
                    faltantes
                )
            d["subhojas_faltantes"] = faltantes
        except PROBLEMAS as e:
            vacios["jerarquia"] = str(e)
    for nombre, m in j["resultados"].items():
        if m["estado"] in ("tool_error", "not_executed"):
            vacios[nombre] = m.get("motivo") or m["estado"]
        if m["estado"] == "findings":
            hallazgo = True
    esquema = None
    fisico = None
    if j["resultados"]["netlist"]["estado"] == "exportado":
        esquema = json.loads((copia / "conexiones.json").read_text())
        d["inversa_esquema"] = patrones(esquema, protegidas)
        d["inventario_esquema"] = "kicad/conexiones.json"
    placa = copia / "proyecto" / p.with_suffix(".kicad_pcb").name
    if placa.is_file():
        try:
            fisico = inventario_placa(placa.read_text())
            guardar(out / "inventario_placa.json", fisico)
            d["inventario_placa"] = "inventario_placa.json"
            d["inversa_placa"] = patrones(fisico, protegidas)
        except PROBLEMAS as e:
            vacios["inversa_placa"] = str(e)
    if esquema is not None and fisico is not None:
        diferencias = {}
        for k in ("componentes", "pines"):
            ambas = esquema[k].keys() | fisico[k].keys()
            diferencias[k] = [
                {
                    "clave": ref,
                    "esquema": esquema[k].get(ref),
                    "placa": fisico[k].get(ref),
                }
                for ref in sorted(ambas)
                if esquema[k].get(ref) != fisico[k].get(ref)
            ]
        d["discrepancias"] = diferencias
        if any(diferencias.values()):
            vacios["conciliar_topologia"] = (
                "Los inventarios de esquema y PCB discrepan. Identificar la revisión autorizada antes de reconstruir."
            )
            hallazgo = True
    return d, vacios, hallazgo


def validar_plan(p):
    exigir(
        isinstance(p, dict)
        and p.get("version") == 1
        and set(p)
        <= {
            "version",
            "condiciones",
            "combinar",
            "requisitos",
            "puertos_protegidos",
            "reconstruir_divisor",
            "alternativas",
        },
        "Plan versión 1 inválido.",
    )
    for k in ("combinar", "requisitos", "puertos_protegidos"):
        exigir(
            isinstance(p.get(k, []), list) and len(p.get(k, [])) <= 256,
            "Lista de plan inválida: " + k,
        )
    exigir(
        all(isinstance(s, str) and s for s in p.get("puertos_protegidos", [])),
        "Puerto protegido inválido.",
    )
    if "reconstruir_divisor" in p:
        pet = p["reconstruir_divisor"]
        exigir(
            isinstance(pet, dict)
            and set(pet) == {"archivo", "puertos", "condiciones", "limite"}
            and type(pet["limite"]) is int
            and 1 <= pet["limite"] <= 32
            and isinstance(pet["archivo"], str),
            "Petición de reconstrucción inválida.",
        )

    def ref(v):
        return (
            isinstance(v, list)
            and len(v) == 2
            and all(isinstance(s, str) and s for s in v)
        )

    alternativas = p.get("alternativas", [])
    exigir(
        isinstance(alternativas, list) and len(alternativas) <= 128,
        "Demasiadas alternativas.",
    )
    for a in alternativas:
        exigir(
            set(a) == {"destino", "fuente", "sha256_fuente", "condicion"}
            and ref(a["destino"])
            and ref(a["fuente"])
            and re.fullmatch(r"[a-f0-9]{64}", a["sha256_fuente"])
            and isinstance(a["condicion"], str)
            and a["condicion"].strip(),
            "Alternativa sin procedencia o condición.",
        )
    for k, campos in (
        ("combinar", {"nombre", "a", "b", "operacion", "alineacion"}),
        ("requisitos", {"id", "senal", "metrica", "unidad", "min", "max", "origen"}),
    ):
        ids = set()
        for v in p.get(k, []):
            exigir(
                isinstance(v, dict) and set(v) <= campos, "Campos de plan desconocidos."
            )
            nombre = v["nombre" if k == "combinar" else "id"]
            exigir(
                isinstance(nombre, str) and nombre and nombre not in ids,
                "ID vacío o repetido.",
            )
            ids.add(nombre)
            if k == "combinar":
                exigir(
                    ref(v["a"])
                    and ref(v["b"])
                    and v["operacion"] in ("potencia", "diferencia")
                    and v.get("alineacion", "exacta") in ("lineal", "exacta"),
                    "Combinación inválida.",
                )
                exigir(
                    isinstance(p.get("condiciones"), str) and p["condiciones"].strip(),
                    "Declara la revisión, condiciones y referencia común.",
                )
            else:
                exigir(
                    ref(v["senal"])
                    and v["metrica"]
                    in ("min", "max", "absmax", "ultimo", "media_muestral")
                    and isinstance(v["origen"], str)
                    and v["origen"].strip(),
                    "Requisito sin magnitud u origen.",
                )
                escala(v["unidad"])
                exigir("min" in v or "max" in v, "Requisito sin límite.")
                lo = numero(v["min"]) if "min" in v else -math.inf
                hi = numero(v["max"]) if "max" in v else math.inf
                exigir(lo <= hi, "Límites invertidos.")


def multi(src, out, planpath, db):
    src = src.absolute()
    out = out.resolve()
    exigir(not src.is_symlink(), "Selecciona el archivo o directorio real.")
    src = src.resolve()
    if src.is_dir() or src.suffix.lower() in CAD:
        raiz = src if src.is_dir() else src.parent
        exigir(
            raiz != out and raiz not in out.parents,
            "Guarda la salida fuera del proyecto de entrada.",
        )
    paths = archivos(src) if src.exists() else [src]
    pathset = set(paths)
    dependientes = referenciadas(paths) if src.is_dir() else set()
    plan = {"version": 1}
    problema_plan = None
    huella_plan = None
    if planpath:
        planpath = planpath.resolve()
        try:
            exigir(planpath.is_file(), "Falta el archivo de plan solicitado.")
            exigir(planpath.stat().st_size <= 1024 * 1024, "Plan demasiado grande.")
            datos = planpath.read_bytes()
            huella_plan = sha(datos)
            candidato = json_seguro(datos.decode())
            validar_plan(candidato)
            plan = candidato
        except PROBLEMAS as e:
            problema_plan = str(e)
    objetivo_cad = plan.get("reconstruir_divisor", {}).get("archivo")
    proyecto = str(src if src.is_dir() else src.parent)
    out.mkdir(mode=0o700)
    guardar(out / "plan.json", plan)
    registros = []
    signals = {}
    tareas_run = []
    eventos = []
    fallos = False

    def evento(rel, scope, digest, falta=None):
        if rel == "@plan":
            rel = "@plan:" + str(planpath)
        eventos.append((rel, scope, digest, falta))

    if planpath:
        evento(
            "@plan",
            "cargar_plan",
            huella_plan,
            (
                "agente-integracion",
                problema_plan,
                "Cargar y validar el plan solicitado y repetir sus requisitos.",
            )
            if problema_plan
            else None,
        )
    globales = 0
    for i, p in enumerate(paths):
        if p == planpath:
            continue
        rel = str(p.relative_to(src)) if src.is_dir() else p.name
        d = out / ("estacion-" + str(i + 1))
        r = {"archivo": rel, "estacion": None, "estado": "pendiente", "sha256": None}
        registros.append(r)
        detalle = {}
        ss = {}
        gaps = {}
        hay = False
        try:
            exigir(
                not p.is_symlink() and p.is_file(), "Se requiere archivo regular local."
            )
            tam = p.stat().st_size
            exigir(
                tam <= MAX_BYTES,
                "Entrada mayor de 16 MiB; aportar un recorte representativo.",
            )
            globales += tam
            exigir(
                globales <= 128 * 1024 * 1024,
                "Lote mayor de 128 MiB; dividir las entradas.",
            )
            b = p.read_bytes()
            exigir(len(b) == tam, "Entrada modificada durante la lectura.")
            r["sha256"] = sha(b)
            if (es_aux(p, pathset) or p in dependientes) and rel != objetivo_cad:
                r.update(estacion="dependencia-cad", estado="contexto")
                continue
            d.mkdir()
            if p.suffix.lower() in CAD:
                r["estacion"] = "kicad"
                detalle, gaps, hay = medir_cad(
                    p, r["sha256"], d, plan.get("puertos_protegidos", [])
                )
                for motor in (
                    set(detalle["motores"])
                    | set(gaps)
                    | ({"jerarquia"} if "subhojas_faltantes" in detalle else set())
                    | ({"conciliar_topologia"} if "discrepancias" in detalle else set())
                    | ({"inversa_placa"} if "inversa_placa" in detalle else set())
                ):
                    motivo = gaps.get(motor)
                    evento(
                        rel,
                        motor,
                        r["sha256"],
                        (
                            "agente-cad",
                            motivo,
                            "Repetir "
                            + motor
                            + " sobre esta revisión y obtener evidencia completa.",
                        )
                        if motivo
                        else None,
                    )
            else:
                r["estacion"], ss, detalle, hay = lector(
                    p, b, db, d, plan.get("puertos_protegidos", [])
                )
                gaps = detalle.get("vacios_estacion", {})
                if r["estacion"] in ("modelo-spice", "simulacion-ngspice"):
                    error = gaps.get("simular")
                    evento(
                        rel,
                        "simular",
                        r["sha256"],
                        ("agente-simulacion", error, CRITERIO) if error else None,
                    )
                if r["estacion"] in ("tabla-unidades", "tabla-perfil"):
                    for scope, motivo in gaps.items():
                        evento(
                            rel,
                            scope,
                            r["sha256"],
                            (
                                "agente-formatos",
                                motivo,
                                "Decodificar esta columna con la unidad y los controles documentados.",
                            ),
                        )
                    if not gaps:
                        for row in db.execute(
                            "SELECT alcance FROM tareas WHERE proyecto=? AND archivo=? AND alcance LIKE 'columna:%' AND estado!='resuelta'",
                            (proyecto, rel),
                        ):
                            evento(rel, row["alcance"], r["sha256"])
            metricas = {k: resumen(v) for k, v in ss.items()}
            exigir(
                sum(len(v["y"]) for v in ss.values())
                + sum(len(v["y"]) for v in signals.values())
                <= 750000,
                "Presupuesto de muestras del lote excedido.",
            )
            guardar(
                d / "lectura.json", {"detalle": detalle, "resumen_senales": metricas}
            )
            if ss:
                guardar(d / "senales.json", ss)
            signals.update({(rel, k): v for k, v in ss.items()})
            r.update(
                estado="parcial" if gaps else ("hallazgos" if hay else "interpretado"),
                hallazgos=hay,
                vacios=gaps,
                evidencia=str((d / "lectura.json").relative_to(out)),
                senales=metricas,
            )
            fallos |= hay
            evento(rel, "interpretar", r["sha256"])
        except PROBLEMAS as e:
            motivo = str(e)[:1000] or type(e).__name__
            if isinstance(e, UnicodeDecodeError):
                motivo = "Entrada binaria o codificación sin lector acreditado."
            r.update(estado="pendiente", motivo=motivo)
            rol, criterio = "agente-formatos", CRITERIO
            ext = p.suffix.lower()
            if ext in {".v", ".sv", ".svh", ".vhd", ".vhdl"}:
                rol = "agente-digital"
                criterio = "Vincular el módulo, el testbench y los estímulos de esta revisión. Obtener una traza VCD y reproducir el caso nominal y un control negativo con versión del simulador."
            elif ext in {".jpg", ".jpeg", ".png", ".pdf", ".gbr", ".gbl", ".gtl"}:
                rol = "agente-ingenieria-inversa"
                criterio = "Extraer evidencia por cara, capa o página. Contrastar identidad de componentes, pines y redes con continuidad, BOM o esquema antes de proponer una sustitución."
            elif ext in {".dxf", ".stp", ".step"}:
                rol = "agente-mecanica"
                criterio = "Obtener unidades, piezas y datums, reproducir una dimensión conocida y detectar un cambio fuera de tolerancia."
            elif ext in {".cir", ".sp", ".spice", ".ckt"}:
                rol = "agente-simulacion"
                criterio = "Identificar el modelo o directiva pendiente y comparar sus resultados con una exportación de referencia y un control adverso."
            elif ext in CAD:
                rol = "agente-cad"
            evento(rel, "interpretar", r["sha256"], (rol, motivo, criterio))
    alternativas = []
    fuentes = {k: k for k in signals}
    hashes = {r["archivo"]: r["sha256"] for r in registros}
    for a in plan.get("alternativas", []):
        destino, fuente = tuple(a["destino"]), tuple(a["fuente"])
        exigir(
            destino[0] != "@" and fuente[0] != "@" and destino != fuente,
            "Reserva @ para señales calculadas.",
        )
        item = dict(a)
        motivo = None
        if destino in signals:
            item["estado"] = "preferida_disponible"
        elif fuente in signals and hashes.get(fuente[0]) == a["sha256_fuente"]:
            signals[destino] = signals[fuente]
            fuentes[destino] = fuentes[fuente]
            item["estado"] = "sustituida_con_evidencia_importada"
        else:
            motivo = "Falta la señal alternativa o cambió el hash de su archivo."
            item.update(estado="pendiente", motivo=motivo)
        alternativas.append(item)
        evento(
            "@plan",
            "alternativa:" + repr(destino),
            sha(json.dumps(a, sort_keys=True).encode()),
            (
                "agente-integracion",
                motivo,
                "Reproducir con el artefacto identificado y condiciones equivalentes.",
            )
            if motivo
            else None,
        )
    reconstruccion = None
    pet = plan.get("reconstruir_divisor")
    if pet:
        rel = pet["archivo"]
        huella = hashes.get(rel)
        try:
            exigir(huella, "Archivo de origen del divisor ausente.")
            registro = next(r for r in registros if r["archivo"] == rel)
            original = src / rel if src.is_dir() else src
            if registro["estacion"] == "kicad":
                carpeta = (out / registro["evidencia"]).parent
                lectura = json.loads((carpeta / "lectura.json").read_text())["detalle"]
                exigir(
                    "jerarquia" not in registro.get("vacios", {}),
                    "Resolver la jerarquía del esquema antes de simplificar.",
                )
                exigir(
                    not any(lectura.get("discrepancias", {}).values()),
                    "Discrepancia entre esquema y PCB: revisar los dos inventarios y la paridad.",
                )
                fuente_inv = (
                    "inventario_placa"
                    if original.suffix == ".kicad_pcb"
                    else "inventario_esquema"
                    if original.suffix == ".kicad_sch"
                    or "inventario_esquema" in lectura
                    else "inventario_placa"
                )
                exigir(
                    fuente_inv in lectura,
                    "No se obtuvo el inventario de la entrada seleccionada.",
                )
                for m in lectura["motores"].values():
                    exigir(
                        m["estado"] not in ("findings", "tool_error"),
                        "La base CAD tiene hallazgos o un motor fallido. Revisar antes de simplificar.",
                    )
                base = carpeta / lectura[fuente_inv]
                inv = json.loads(base.read_text())
                evidencia_inv = {
                    "archivo": str(base.relative_to(out)),
                    "sha256": sha(base.read_bytes()),
                    "origen": fuente_inv,
                }
            else:
                b = original.read_bytes()
                exigir(sha(b) == huella, "Fuente modificada.")
                evidencia_inv = {
                    "archivo": rel,
                    "sha256": huella,
                    "origen": registro["estacion"],
                }
                if registro["estacion"] == "ingenieria-inversa-xml":
                    inv = inventario(ET.fromstring(b))
                elif registro["estacion"] == "ingenieria-inversa-pcb":
                    inv = inventario_placa(b.decode())
                elif registro["estacion"] == "ingenieria-inversa":
                    inv = json_seguro(b.decode())
                else:
                    raise ValueError("Se requiere una topología KiCad legible.")
            ficha, camino = ficha_divisor(inv, pet, plan.get("puertos_protegidos", []))
            guardar(out / "ficha-reconstruida.json", ficha)
            rr = comando(
                [
                    str(REPO / "pcbqa/pcb"),
                    "optimizar",
                    str(out / "ficha-reconstruida.json"),
                    str(out / "variantes"),
                    str(pet["limite"]),
                ],
                out,
                240,
            )
            log = out / "variantes/optimizacion.json"
            exigir(
                log.is_file() and rr.returncode in (0, 1),
                "Optimizador incompleto: " + rr.stderr.decode(errors="replace")[-500:],
            )
            ciclo = json.loads(log.read_text())
            reconstruccion = {
                **camino,
                "inventario": evidencia_inv,
                "fuente": rel,
                "sha256": huella,
                "historial": "variantes/optimizacion.json",
                "recomendada": ciclo["revisionRecomendada"],
                "parada": ciclo["parada"],
            }
            fallos |= rr.returncode == 1
            motivo = None
        except PROBLEMAS as e:
            motivo = str(e)
            reconstruccion = {"fuente": rel, "estado": "pendiente", "motivo": motivo}
        evento(
            rel,
            "reconstruir_divisor",
            sha(json.dumps([huella, pet], sort_keys=True).encode()),
            (
                "agente-modelos-pcb",
                motivo,
                "Derivar una ficha verificable o un operador adecuado y repetir con la misma topología.",
            )
            if motivo
            else None,
        )
    comparaciones = []
    requisitos = []

    def buscar(ref):
        k = tuple(ref)
        exigir(k in signals, "Señal ausente: " + repr(ref))
        return signals[k]

    for c in plan.get("combinar", []):
        item = {
            "nombre": c["nombre"],
            "entradas": [c["a"], c["b"]],
            "operacion": c["operacion"],
        }
        try:
            a, b = tuple(c["a"]), tuple(c["b"])
            exigir(
                fuentes.get(a, a) != fuentes.get(b, b),
                "Las dos señales proceden del mismo vector.",
            )
            s = combinar(
                buscar(c["a"]),
                buscar(c["b"]),
                c["operacion"],
                c.get("alineacion", "exacta"),
            )
            exigir(
                sum(len(v["y"]) for v in signals.values()) + len(s["y"]) <= 750000,
                "Presupuesto de muestras del lote excedido.",
            )
            signals[("@", c["nombre"])] = s
            item.update(estado="calculado", resumen=resumen(s))
            motivo = None
        except PROBLEMAS as e:
            motivo = str(e)
            item.update(estado="pendiente", motivo=motivo)
        comparaciones.append(item)
        evento(
            "@plan",
            "combinar:" + c["nombre"],
            sha(json.dumps([plan.get("condiciones"), c], sort_keys=True).encode()),
            (
                "agente-integracion",
                motivo,
                "Repetir la combinación con ambas señales, unidades y dominio compatibles.",
            )
            if motivo
            else None,
        )
    for req in plan.get("requisitos", []):
        item = dict(req)
        try:
            s = buscar(req["senal"])
            unidad, k = escala(req["unidad"])
            exigir(
                s["unidad"] == unidad,
                "La unidad del requisito no corresponde a la señal.",
            )
            observado = numero(resumen(s)[req["metrica"]] / k)
            cumple = ("min" not in req or observado >= req["min"]) and (
                "max" not in req or observado <= req["max"]
            )
            item.update(observado=observado, estado="cumple" if cumple else "incumple")
            fallos |= not cumple
            motivo = None
        except PROBLEMAS as e:
            motivo = str(e)
            item.update(estado="pendiente", motivo=motivo)
        requisitos.append(item)
        evento(
            "@plan",
            "evaluar:" + req["id"],
            sha(json.dumps([plan.get("condiciones"), req], sort_keys=True).encode()),
            (
                "agente-validacion",
                motivo,
                "Obtener una medición compatible para este requisito.",
            )
            if motivo
            else None,
        )
    if not any(r["estado"] != "contexto" for r in registros):
        evento(
            "@entrada",
            "seleccion",
            None,
            (
                "agente-integracion",
                "Lote sin entradas evaluables.",
                "Seleccionar un proyecto o al menos una señal.",
            ),
        )
    elif any(r["estado"] in ("interpretado", "hallazgos") for r in registros):
        evento("@entrada", "seleccion", None)
    derivadas = {k[1]: v for k, v in signals.items() if k[0] == "@"}
    if derivadas:
        guardar(out / "derivadas.json", derivadas)
    pendientes = any(e[3] for e in eventos)
    estado = "hallazgos" if fallos else "incompleto" if pendientes else "interpretado"
    resultado = {
        "formato": "drc.multiestacion.v1",
        "estado": estado,
        "cobertura_incompleta": pendientes,
        "proyecto": proyecto,
        "condiciones_declaradas": plan.get("condiciones"),
        "plan_pendiente": problema_plan,
        "entradas": registros,
        "combinaciones": comparaciones,
        "requisitos": requisitos,
        "alternativas": alternativas,
        "reconstruccion": reconstruccion,
        "tareas": tareas_run,
        "limites": [
            "Las métricas de trazas describen las muestras suministradas.",
            "Las condiciones de distintas fuentes proceden del plan.",
            "Una hipótesis topológica requiere ensayos funcionales y físicos apropiados.",
        ],
    }
    guardar(out / "informe.json", resultado)
    for rel, scope, h, falta in eventos:
        t = actualizar(db, proyecto, rel, scope, h, str(out / "informe.json"), falta)
        if t:
            tareas_run.append({**t, "archivo": rel, "alcance": scope})
    guardar(out / "informe.json", resultado)
    return {
        "estado": estado,
        "cobertura_incompleta": pendientes,
        "archivos": len(registros),
        "requisitos": requisitos,
        "tareas": tareas_run,
        "informe": str(out / "informe.json"),
    }, 1 if fallos else 3 if pendientes else 0


def main(args):
    db = almacen()
    try:
        if args[0] == "tareas":
            return tareas(db, args[1:]), 0
        if args[0] == "aprender-perfil" and len(args) == 4:
            return registrar_perfil(db, *args[1:]), 0
        exigir(
            args[0] == "multiestacion" and len(args) in (3, 4),
            "Uso: multiestacion ENTRADA SALIDA [PLAN.json] | tareas listar/ver/tomar | aprender-perfil PERFIL POSITIVO NEGATIVO",
        )
        return multi(
            Path(args[1]), Path(args[2]), Path(args[3]) if len(args) == 4 else None, db
        )
    finally:
        db.close()


if __name__ == "__main__":
    try:
        resultado, rc = main(sys.argv[1:])
        print(json.dumps(resultado, ensure_ascii=False, allow_nan=False, indent=2))
    except PROBLEMAS + (sqlite3.Error,) as e:
        print(json.dumps({"error": str(e)}, ensure_ascii=False), file=sys.stderr)
        rc = 2
    sys.exit(rc)
