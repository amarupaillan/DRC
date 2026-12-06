"""Cola compartida por las corridas locales y perfiles declarativos comprobados."""

import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
from datetime import datetime, timezone
from senales import exigir, escala, numero, resumen, tabular


def sha(b):
    return hashlib.sha256(b).hexdigest()


def ahora():
    return datetime.now(timezone.utc).isoformat()


def almacen():
    carpeta = (
        Path(
            os.getenv("DRC_STATE_DIR", Path(__file__).resolve().parents[2] / ".estado")
        )
        / "multiestacion"
    )
    carpeta.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(carpeta / "mejoras.sqlite3", timeout=20)
    db.row_factory = sqlite3.Row
    db.executescript("""
      CREATE TABLE IF NOT EXISTS tareas(
        id TEXT PRIMARY KEY, proyecto TEXT NOT NULL, archivo TEXT NOT NULL, alcance TEXT NOT NULL,
        estado TEXT NOT NULL, responsable TEXT NOT NULL, motivo TEXT NOT NULL, criterio TEXT NOT NULL,
        sha256 TEXT, evidencia TEXT, primera TEXT NOT NULL, ultima TEXT NOT NULL, ocurrencias INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS eventos(
        id INTEGER PRIMARY KEY, tarea TEXT NOT NULL, fecha TEXT NOT NULL, estado TEXT NOT NULL, evidencia TEXT, motivo TEXT, sha256 TEXT);
      CREATE TABLE IF NOT EXISTS perfiles(
        id TEXT PRIMARY KEY, extension TEXT NOT NULL, cabecera TEXT NOT NULL, cuerpo TEXT NOT NULL,
        pruebas TEXT NOT NULL, UNIQUE(extension,cabecera));
    """)
    return db


def actualizar(db, proyecto, archivo, alcance, huella, evidencia, falta=None):
    identificador = "DRC-" + sha(json.dumps([proyecto, archivo, alcance]).encode())[:20]
    with db:
        db.execute("BEGIN IMMEDIATE")
        prev = db.execute(
            "SELECT * FROM tareas WHERE id=?", (identificador,)
        ).fetchone()
        fecha = ahora()
        if falta:
            responsable, motivo, criterio = falta
            estado = (
                prev["estado"] if prev and prev["estado"] == "en_curso" else "asignada"
            )
            if estado == "en_curso":
                responsable = prev["responsable"]
            db.execute(
                """INSERT INTO tareas VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1)
              ON CONFLICT(id) DO UPDATE SET estado=excluded.estado,responsable=excluded.responsable,
              motivo=excluded.motivo,criterio=excluded.criterio,sha256=excluded.sha256,evidencia=excluded.evidencia,
              ultima=excluded.ultima,ocurrencias=tareas.ocurrencias+1""",
                (
                    identificador,
                    proyecto,
                    archivo,
                    alcance,
                    estado,
                    responsable,
                    motivo,
                    criterio,
                    huella,
                    evidencia,
                    fecha,
                    fecha,
                ),
            )
        elif (
            prev
            and prev["estado"] != "resuelta"
            and (
                prev["sha256"] == huella
                or alcance
                in {
                    "cargar_plan",
                    "jerarquia",
                    "conciliar_topologia",
                    "drc",
                    "erc",
                    "netlist",
                    "reconstruir_divisor",
                }
                or (
                    prev["sha256"] is None
                    and prev["motivo"] == "Se requiere archivo regular local."
                )
            )
        ):
            estado = "resuelta"
            motivo = "La entrada identificada está disponible y el ensayo terminó."
            db.execute(
                "UPDATE tareas SET estado=?, evidencia=?, ultima=? WHERE id=?",
                (estado, evidencia, fecha, identificador),
            )
        else:
            return None
        db.execute(
            "INSERT INTO eventos(tarea,fecha,estado,evidencia,motivo,sha256) VALUES(?,?,?,?,?,?)",
            (identificador, fecha, estado, evidencia, motivo, huella),
        )
    return {
        "id": identificador,
        "estado": estado,
        "responsable": responsable if falta else prev["responsable"],
    }


def tareas(db, args):
    op = args[0] if args else "listar"
    if op == "listar" and len(args) <= 2:
        if len(args) == 2:
            exigir(
                args[1] in ("asignada", "en_curso", "resuelta"), "Estado desconocido."
            )
            rows = db.execute(
                "SELECT * FROM tareas WHERE estado=? ORDER BY ultima DESC", (args[1],)
            )
        else:
            rows = db.execute("SELECT * FROM tareas ORDER BY ultima DESC")
        return [dict(r) for r in rows]
    if op == "tomar" and len(args) == 3:
        ident, agente = args[1:]
        exigir(agente.strip() and len(agente) <= 120, "Responsable inválido.")
        with db:
            r = db.execute(
                """UPDATE tareas SET estado='en_curso',responsable=?,ultima=? WHERE id=?
                AND (estado='asignada' OR (estado='en_curso' AND responsable=?))""",
                (agente, ahora(), ident, agente),
            )
            exigir(
                r.rowcount == 1,
                "La tarea está cerrada, es desconocida o la tomó otro agente.",
            )
            db.execute(
                "INSERT INTO eventos(tarea,fecha,estado,motivo) VALUES(?,?,?,?)",
                (ident, ahora(), "en_curso", "Responsable: " + agente),
            )
    elif op != "ver" or len(args) != 2:
        raise ValueError("Usa tareas listar [ESTADO], ver ID o tomar ID AGENTE.")
    row = db.execute("SELECT * FROM tareas WHERE id=?", (args[1],)).fetchone()
    exigir(row, "Tarea desconocida.")
    return {
        **dict(row),
        "historial": [
            dict(e)
            for e in db.execute(
                "SELECT * FROM eventos WHERE tarea=? ORDER BY id", (args[1],)
            )
        ],
    }


def registrar_perfil(db, archivo, positivo, negativo):
    paths = [Path(p) for p in (archivo, positivo, negativo)]
    exigir(
        all(p.is_file() and p.stat().st_size <= 4 * 1024 * 1024 for p in paths),
        "Control ausente o demasiado grande.",
    )
    spec, bueno, malo = [p.read_bytes() for p in paths]
    p = json.loads(spec)
    exigir(
        set(p) == {"extension", "separador", "cabecera", "columnas", "control"}
        and re.fullmatch(r"\.[a-z0-9]{1,12}", p["extension"]),
        "Perfil inválido.",
    )
    exigir(
        p["separador"] in [",", ";", "\t", "|"]
        and isinstance(p["cabecera"], list)
        and 2 <= len(p["cabecera"]) <= 128,
        "Separador o cabecera inválidos.",
    )
    exigir(
        all(isinstance(h, str) and h for h in p["cabecera"])
        and len(set(p["cabecera"])) == len(p["cabecera"]),
        "Cabecera ambigua.",
    )
    exigir(
        len(p["columnas"]) == len(p["cabecera"]), "Se requiere un mapeo por columna."
    )
    for c in p["columnas"]:
        exigir(
            set(c) == {"nombre", "unidad"}
            and isinstance(c["nombre"], str)
            and c["nombre"],
            "Columna inválida.",
        )
        escala(c["unidad"])
    control = p["control"]
    exigir(
        set(control) == {"senal", "metrica", "unidad", "esperado", "tolerancia"}
        and control["metrica"] in ("min", "max", "ultimo", "absmax", "media_muestral"),
        "Criterio de control inválido.",
    )
    unidad, k = escala(control["unidad"])
    esperado = numero(control["esperado"]) * k
    tol = numero(control["tolerancia"]) * k
    exigir(
        tol >= 0 and all(v.suffix.lower() == p["extension"] for v in paths[1:]),
        "Tolerancia o extensión de controles incorrecta.",
    )

    def prueba(b):
        s = tabular(b.decode("utf-8-sig"), p)[control["senal"]]
        exigir(s["unidad"] == unidad, "Unidad de control incompatible.")
        return abs(resumen(s)[control["metrica"]] - esperado) <= tol

    exigir(prueba(bueno), "Falló el control positivo.")
    # Misma estructura y otra señal física para que el negativo pruebe discriminación numérica.
    exigir(not prueba(malo), "El perfil también aceptó el control negativo.")
    ident = "perfil-" + sha(spec)[:16]
    pruebas = {
        "perfil_sha256": sha(spec),
        "positivo_sha256": sha(bueno),
        "negativo_sha256": sha(malo),
    }
    with db:
        db.execute(
            "INSERT INTO perfiles VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
            (
                ident,
                p["extension"],
                json.dumps(p["cabecera"]),
                json.dumps(p),
                json.dumps(pruebas),
            ),
        )
    return {"id": ident, "pruebas": pruebas}
