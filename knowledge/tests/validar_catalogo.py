"""Comprueba el catálogo integrado frente a las fichas aceptadas de cada disciplina."""
import json
from pathlib import Path
import sys

BASE = Path(__file__).resolve().parents[1]
CAMPOS = set("""id objetivo precondiciones entradas unidades herramienta procedimiento esperado
                tolerancia evidencia limitaciones datos_faltantes nivel estado fuentes""".split())
ESTADOS = {"documentado", "implementado", "ejecutado"}
DISCIPLINAS = {"kicad", "electronica", "integridad", "mecanica", "metrologia", "materiales", "proveedores", "digital"}
NIVELES = {"simulación", "comprobación CAD", "banco", "certificación"}


def validar():
    catalogo = json.loads((BASE / "tests/catalog.json").read_text())
    vistos = set()
    for ficha in catalogo["tests"]:
        identificador = ficha["id"]
        if identificador in vistos:
            raise ValueError(f"ID duplicado: {identificador}")
        vistos.add(identificador)
        if CAMPOS.difference(ficha) or ficha["estado"] not in ESTADOS or ficha["nivel"] not in NIVELES:
            raise ValueError(f"Campos o clasificación inválidos: {identificador}")
        if any(not ficha[k] for k in CAMPOS - {"evidencia", "datos_faltantes"}):
            raise ValueError(f"Ficha incompleta: {identificador}")
        if ficha["estado"] == "ejecutado" and not ficha["evidencia"]:
            raise ValueError(f"Sin evidencia: {identificador}")
        archivos = ficha["evidencia_desde_knowledge"]
        if len(archivos) != len(ficha["evidencia"]):
            raise ValueError(f"Evidencia sin resolver: {identificador}")
        for nombre in archivos:
            archivo = (BASE / nombre).resolve()
            if BASE not in archivo.parents or not archivo.is_file():
                raise ValueError(f"Evidencia ausente o externa: {nombre}")
    if not vistos:
        raise ValueError("Catálogo vacío")
    return catalogo["tests"]


def main():
    fichas = validar()
    grupos = {}
    for ficha in fichas:
        grupos.setdefault(ficha["fichero_origen"], []).append(ficha)
    esperados = {f"{nombre}/catalog.json" for nombre in DISCIPLINAS} | {"tests/perfiles.json"}
    if grupos.keys() != esperados:
        raise ValueError("Las fuentes del catálogo aún no cubren las ocho disciplinas.")
    for ruta, consolidadas in grupos.items():
        originales = json.loads((BASE / ruta).read_text())
        referencia = {c["id"]: c for c in originales}
        if len(referencia) != len(originales) or set(referencia) != {c["id"] for c in consolidadas}:
            raise ValueError(f"IDs distintos en {ruta}")
        for c in consolidadas:
            if any(c.get(k) != v for k, v in referencia[c["id"]].items()):
                raise ValueError(f"Datos desactualizados en {c['id']}")
    print(f"{len(fichas)} IDs únicos, {len(grupos)} catálogos de origen.")


if __name__ == "__main__":
    try:
        main()
    except (KeyError, ValueError, OSError) as error:
        sys.exit(str(error))
