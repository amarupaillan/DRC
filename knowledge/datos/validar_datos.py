"""Valida la estructura y las citas de los tres catálogos v1 de ESQUEMA.md."""
import json
import math
import re
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit


BASE = Path(__file__).resolve().parent
NIVELES = {"normativo", "fabricante", "referencia", "heuristica"}
CATEGORIAS = set("""
    conductor laminado sustrato semiconductor polimero metal ceramica interfaz_termica
    difusor_termico soldadura encapsulante gas vidrio
""".split())
PROPIEDADES = set("""
    conductividad_termica_W_mK conductividad_termica_plano_W_mK conductividad_termica_espesor_W_mK
    cte_ppm_K cte_xy_ppm_K cte_z_ppm_K densidad_kg_m3 calor_especifico_J_kgK resistividad_ohm_m
    coef_temp_resistividad_1_K permitividad_relativa tangente_perdidas rigidez_dielectrica_kV_mm
    tg_C temperatura_max_servicio_C temperatura_fusion_C temperatura_deflexion_C modulo_elastico_GPa
    emisividad absorcion_humedad_pct
""".split())
TIPOS = set("procesador pmic regulador memoria radio sensor bateria pasivo camara audio".split())
TECNOLOGIAS = {"rigida", "flexible", "rigido-flexible", "hdi", "sustrato"}


def objeto(valor, ruta):
    if not isinstance(valor, dict):
        raise ValueError(f"{ruta}: se esperaba un objeto")
    return valor


def lista(valor, ruta):
    if not isinstance(valor, list):
        raise ValueError(f"{ruta}: se esperaba una lista")
    return valor


def texto(ficha, clave, ruta, admite_vacio=False):
    valor = ficha.get(clave)
    if not isinstance(valor, str) or (not admite_vacio and not valor.strip()):
        raise ValueError(f"{ruta}.{clave}: texto ausente o inválido")
    return valor


def opcion(ficha, clave, ruta, permitidas):
    if texto(ficha, clave, ruta) not in permitidas:
        raise ValueError(f"{ruta}.{clave}: valor desconocido {ficha[clave]!r}")


def fecha(ficha, clave, ruta):
    valor = texto(ficha, clave, ruta)
    try:
        if date.fromisoformat(valor).isoformat() == valor:
            return
    except ValueError:
        pass
    raise ValueError(f"{ruta}.{clave}: se esperaba una fecha AAAA-MM-DD")


def enlace_y_fecha(ficha, ruta):
    url = texto(ficha, "url", ruta)
    partes = urlsplit(url)
    if partes.scheme not in {"http", "https"} or not partes.hostname or any(c.isspace() for c in url):
        raise ValueError(f"{ruta}.url: se esperaba un enlace HTTP(S) absoluto")
    fecha(ficha, "consultado", ruta)


def registros(valor, ruta, clave="id"):
    vistos = set()
    for i, ficha in enumerate(lista(valor, ruta)):
        posicion = f"{ruta}[{i}]"
        objeto(ficha, posicion)
        nombre = texto(ficha, clave, posicion)
        if clave == "id" and not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", nombre):
            raise ValueError(f"{posicion}.id: identificador inválido {nombre!r}")
        if nombre in vistos:
            raise ValueError(f"{posicion}.{clave}: duplicado {nombre!r}")
        vistos.add(nombre)
        yield ficha, f"{ruta}[{nombre}]"


def citado(dato, ruta, niveles):
    objeto(dato, ruta)
    for clave in ("valor", "valor_min", "valor_max"):
        if clave != "valor" and clave not in dato:
            continue
        n = dato.get(clave)
        if type(n) not in (float, int) or not math.isfinite(n):
            raise ValueError(f"{ruta}.{clave}: se esperaba un número finito")
    valor = dato["valor"]
    # Algunos fabricantes solo publican uno de los extremos.
    if not dato.get("valor_min", valor) <= valor <= dato.get("valor_max", valor):
        raise ValueError(f"{ruta}: valor fuera de los límites publicados")
    texto(dato, "condicion", ruta, admite_vacio=True)
    opcion(dato, "nivel", ruta, niveles)
    fuente = objeto(dato.get("fuente"), f"{ruta}.fuente")
    texto(fuente, "titulo", f"{ruta}.fuente")
    texto(fuente, "ubicacion", f"{ruta}.fuente")
    enlace_y_fecha(fuente, f"{ruta}.fuente")


def medidas(datos, ruta, omitir=(), niveles=NIVELES):
    for clave, dato in objeto(datos, ruta).items():
        if clave not in omitir:
            citado(dato, f"{ruta}.{clave}", niveles)


def material(ficha, ruta):
    texto(ficha, "nombre", ruta)
    opcion(ficha, "categoria", ruta, CATEGORIAS)
    for uso in lista(ficha.get("usos"), f"{ruta}.usos"):
        if not isinstance(uso, str) or not uso.strip():
            raise ValueError(f"{ruta}.usos: se esperaba texto para cada uso")
    propiedades = objeto(ficha.get("propiedades"), f"{ruta}.propiedades")
    for clave in propiedades:
        if clave not in PROPIEDADES:
            raise ValueError(f"{ruta}.propiedades.{clave}: propiedad desconocida")
    medidas(propiedades, f"{ruta}.propiedades")


def componente(ficha, ruta):
    for clave in ("nombre", "fabricante", "descripcion"):
        texto(ficha, clave, ruta)
    opcion(ficha, "tipo", ruta, TIPOS)
    referencia = objeto(ficha.get("hoja_datos"), f"{ruta}.hoja_datos")
    texto(referencia, "titulo", f"{ruta}.hoja_datos")
    if "revision" in referencia:
        texto(referencia, "revision", f"{ruta}.hoja_datos")
    enlace_y_fecha(referencia, f"{ruta}.hoja_datos")

    for enc, sitio in registros(ficha.get("encapsulados"), f"{ruta}.encapsulados"):
        texto(enc, "tipo", sitio)
        if "pines" in enc and (type(enc["pines"]) is not int or enc["pines"] < 1):
            raise ValueError(f"{sitio}.pines: se esperaba un entero positivo")
        medidas(enc, sitio, omitir=("id", "tipo", "pines"))
    if ficha["tipo"] == "bateria":
        if [enc["tipo"] for enc in ficha["encapsulados"]] != ["celda"]:
            raise ValueError(f"{ruta}.encapsulados: la batería requiere una única celda")

    medidas(ficha.get("termico"), f"{ruta}.termico")
    electrico = objeto(ficha.get("electrico"), f"{ruta}.electrico")
    grupos = ("puntos_operacion", "consumo")
    medidas(electrico, f"{ruta}.electrico", omitir=grupos)
    for grupo in grupos:
        for modo, sitio in registros(electrico.get(grupo, []), f"{ruta}.electrico.{grupo}", "nombre"):
            campos_texto = ("nombre",)
            if grupo == "consumo":
                texto(modo, "descripcion", sitio)
                campos_texto = ("nombre", "descripcion")
            medidas(modo, sitio, omitir=campos_texto)


def servicio(ficha, ruta):
    for clave in ("proveedor", "servicio"):
        texto(ficha, clave, ruta)
    opcion(ficha, "tecnologia", ruta, TECNOLOGIAS)
    enlace_y_fecha(ficha, ruta)
    medidas(ficha.get("capacidades"), f"{ruta}.capacidades", niveles={"fabricante"})


def sin_duplicados(pares):
    datos = {}
    for clave, valor in pares:
        if clave in datos:
            raise ValueError(f"clave JSON repetida {clave!r}")
        datos[clave] = valor
    return datos


def validar(archivo, coleccion, validar_ficha):
    datos = objeto(json.loads(archivo.read_text(encoding="utf-8"), object_pairs_hook=sin_duplicados), archivo.name)
    if type(datos.get("version")) is not int or datos["version"] != 1:
        raise ValueError("version: se esperaba el entero 1")
    fecha(datos, "actualizado", archivo.name)
    for ficha, ruta in registros(datos.get(coleccion), coleccion):
        texto(ficha, "notas", ruta, admite_vacio=True)
        validar_ficha(ficha, ruta)
    return len(datos[coleccion])


def main():
    catalogos = (
        ("materiales.json", "materiales", material),
        ("componentes.json", "componentes", componente),
        ("fabricacion.json", "servicios", servicio),
    )
    errores = 0
    for nombre, coleccion, validar_ficha in catalogos:
        try:
            cantidad = validar(BASE / nombre, coleccion, validar_ficha)
        except (OSError, ValueError, OverflowError) as error:
            print(f"{nombre}: {error}", file=sys.stderr)
            errores += 1
        else:
            print(f"{nombre}: {cantidad} {coleccion} válidos")
    return int(errores != 0)


if __name__ == "__main__":
    sys.exit(main())
