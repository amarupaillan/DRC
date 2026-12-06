"""Reproduce las pruebas CAD. Solo usa Python estándar y la CLI instalada."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

RAIZ = Path(__file__).resolve().parent
CLI = "/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli"
VERSION = "10.0.8"
PAD1 = "22222222-2222-4222-8222-222222222222"
PAD2 = "33333333-3333-4333-8333-333333333333"
U1 = "d518df7f-0e22-5bbd-a449-ea9d465c6f99"
U2 = "c6d5ad1c-9927-51ae-96e0-ec2927a07ea0"
TODAS = ("error", "warning", "exclusion")
ACTIVAS = ("error", "warning")

# Firmas exactas de cada marcador: categoría, severidad, exclusión y objetos.
def firma(tipo, objetos, excluido=False):
    return (tipo, "error", excluido, tuple(sorted(objetos)))


MARGEN = firma("clearance", [PAD1, PAD2])
EXCLUIDO = firma("clearance", [PAD1, PAD2], True)
CONFLICTO = firma("pin_to_pin", [U1, U2])
ABIERTOS = [firma("pin_not_connected", [U1]), firma("pin_not_connected", [U2]),
            firma("pin_not_driven", [U2])]


def comprobar(condicion, mensaje):
    if not condicion:
        raise ValueError(mensaje)


def ejecutar(cli, temporal, modo, variante, complemento, esperados, severidades=TODAS):
    grupo, nombre, subcomando = (
        ("pcb", "placa.kicad_pcb", ["pcb", "drc"]) if modo == "drc"
        else ("erc", "circuito.kicad_sch", ["sch", "erc"])
    )
    carpetas = [RAIZ / "fixtures" / grupo / variante]
    if complemento:
        carpetas.append(RAIZ / "fixtures" / grupo / complemento)
    with tempfile.TemporaryDirectory(dir=temporal) as tmp:
        trabajo = Path(tmp)
        hashes = {}
        for carpeta in carpetas:
            for origen in sorted(carpeta.iterdir()):
                destino = trabajo / origen.name
                comprobar(origen.is_file() and not destino.exists(), f"Entrada ambigua: {origen.name}")
                shutil.copyfile(origen, destino)
                hashes[origen.relative_to(RAIZ).as_posix()] = hashlib.sha256(destino.read_bytes()).hexdigest()
        argumentos = [*subcomando, "--format", "json", "--units", "mm", "--exit-code-violations"]
        argumentos += ["--severity-all"] if severidades == TODAS else ["--severity-error", "--severity-warning"]
        argumentos += ["-o", "informe.json", nombre]
        entorno = {**os.environ, "KICAD_CONFIG_HOME": str(trabajo / "perfil"),
                   "KICAD_CACHE_HOME": str(trabajo / "cache"), "XDG_CACHE_HOME": str(trabajo / "cache"),
                   "TMPDIR": tmp}
        salida = subprocess.run([cli, *argumentos], cwd=tmp, env=entorno, capture_output=True, timeout=60)
        esperado_rc = 5 if esperados else 0
        comprobar(salida.returncode == esperado_rc, f"Código {salida.returncode}, esperado {esperado_rc}")
        r = json.loads((trabajo / "informe.json").read_text())
        comprobar(r["$schema"] == f"https://schemas.kicad.org/{modo}.v1.json", "Formato de informe inesperado")
        comprobar(r["kicad_version"] == VERSION and r["coordinate_units"] == "mm", "Versión/unidad inesperada")
        comprobar(r["source"] == nombre and sorted(r["included_severities"]) == sorted(severidades),
                  "Fuente o filtro de severidad inesperado")
        ignoradas = sorted(v["key"] for v in r["ignored_checks"])
        comprobar(not set(ignoradas).intersection(e[0] for e in esperados), "Categoría esperada desactivada")
        if modo == "drc":
            comprobar(r["unconnected_items"] == [] and r["schematic_parity"] == [],
                      "Elementos DRC adicionales")
            marcas = r["violations"]
        else:
            comprobar([h["path"] for h in r["sheets"]] == ["/"], "Se esperaba una única hoja raíz")
            marcas = r["sheets"][0]["violations"]
        firmas = [(m["type"], m["severity"], m.get("excluded", False),
                   tuple(sorted(i["uuid"] for i in m["items"]))) for m in marcas]
        comprobar(Counter(firmas) == Counter(esperados), f"Marcadores obtenidos {firmas}, esperados {esperados}")
        # Lista permitida de campos. Se omiten rutas, descripciones localizadas y preferencias.
        proyeccion = [{"type": tipo, "severity": severidad, "excluded": excluido, "objetos": list(ids)}
                      for tipo, severidad, excluido, ids in sorted(firmas)]
        return {"argumentos": argumentos, "sha256_entradas": hashes, "codigo": salida.returncode,
                "formato": r["$schema"], "unidades": r["coordinate_units"],
                "severidades_incluidas": r["included_severities"], "controles_ignorados": ignoradas,
                "marcadores": proyeccion}


def pruebas(cli, tmp):
    def pcb(rev, config, esperado, severidades=TODAS):
        return ejecutar(cli, tmp, "drc", rev, config, esperado, severidades)

    def erc(rev, esperado):
        return ejecutar(cli, tmp, "erc", rev, "comun", esperado)

    resultados = {}
    for identificador, config in [("KICAD-DRC-001", "regla"), ("KICAD-DRC-002", "clase")]:
        resultados[identificador] = {"A": pcb("A", config, [MARGEN]), "B": pcb("B", config, []),
                                     "control_A_sin_configuracion": pcb("A", None, [])}
    resultados["KICAD-DRC-003"] = {"A": pcb("A", "regla", [MARGEN]), "B": pcb("A", "exclusion", [EXCLUIDO]),
                                    "control_B_solo_activas": pcb("A", "exclusion", [], ACTIVAS)}
    resultados["KICAD-ERC-001"] = {"A": erc("A", [CONFLICTO]), "B": erc("B", [])}
    resultados["KICAD-ERC-002"] = {"A": erc("sin-cable", ABIERTOS), "B": erc("B", [])}
    return resultados


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cli", default=CLI)
    parser.add_argument("--guardar-evidencia", action="store_true",
                        help="Actualizar el registro local después de aprobar toda la batería")
    args = parser.parse_args()
    version = subprocess.check_output([args.cli, "version"], text=True, timeout=15).strip()
    comprobar(version == VERSION, f"Esta batería fija KiCad {VERSION}, se recibió {version}")
    with tempfile.TemporaryDirectory(prefix=".corrida-", dir=RAIZ) as tmp:
        resultados = pruebas(args.cli, tmp)
        destino = RAIZ / "evidencia" / "resultados.json"
        catalogo = json.loads((RAIZ / "catalog.json").read_text())
        ids = [c["id"] for c in catalogo]
        comprobar(len(ids) == len(set(ids)) and set(ids) == set(resultados), "IDs del catálogo inconsistentes")
        if args.guardar_evidencia:
            registro = {"fecha_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                        "version_kicad": version, "pruebas": resultados}
            nuevo = Path(tmp) / "resultados.json"
            nuevo.write_text(json.dumps(registro, indent=2, ensure_ascii=False) + "\n")
            nuevo.replace(destino)
        else:
            registro = json.loads(destino.read_text())
            comprobar(registro["pruebas"] == resultados and registro["version_kicad"] == version,
                      "La corrida difiere de la evidencia conservada")
    for identificador, casos in resultados.items():
        print(identificador, ", ".join(f"{c}={r['codigo']} ({len(r['marcadores'])})" for c, r in casos.items()))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        sys.exit(f"Fallo de verificación: {error}")
