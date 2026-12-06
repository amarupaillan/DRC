"""Quita las pistas y vías colgantes que marca el DRC de KiCad sin soltar ninguna conexión.

Corre con el Python de KiCad 10 (trae `pcbnew`) sobre una COPIA de la placa ruteada:

    "<python de KiCad>" plataforma/scripts/limpiar_colgantes.py COPIA.kicad_pcb --kicad-cli <ruta> [--rondas 40]

En cada ronda corre el DRC con zonas rellenas, intenta quitar cada pieza colgante una por una y la devuelve si
la cuenta de conexiones sin unir sube (hay tramos que el DRC marca como colgantes y sí forman parte de un
camino). También engrosa a 0,13 mm los tramos que el DRC marca por ancho. Para cuando la cuenta deja de bajar.
Escribe `limpieza.json` junto a la placa con lo hecho en cada ronda. Cada ronda corre en un proceso aparte:
el `pcbnew` de KiCad 10 no carga bien una segunda placa en el mismo proceso.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

import pcbnew  # Solo existe en el Python de KiCad.

COLGANTES = ("track_dangling", "via_dangling")


def drc(kicad_cli: str, placa: Path, salida: Path) -> dict:
    subprocess.run([kicad_cli, "pcb", "drc", "--format", "json", "--severity-all", "--refill-zones",
                    "--output", str(salida), str(placa)], capture_output=True, text=True)
    return json.loads(salida.read_text(encoding="utf-8"))


def ronda(placa_ruta: Path, informe: dict) -> dict:
    quitar = {i["uuid"] for v in informe["violations"] if v["type"] in COLGANTES for i in v["items"]}
    engrosar = {i["uuid"] for v in informe["violations"] if v["type"] == "track_width" for i in v["items"]}
    placa = pcbnew.LoadBoard(str(placa_ruta))
    pcbnew.ZONE_FILLER(placa).Fill(placa.Zones())
    placa.BuildConnectivity()
    base = placa.GetConnectivity().GetUnconnectedCount(False)
    quitadas = conservadas = engrosadas = 0
    for t in list(placa.GetTracks()):
        uid = t.m_Uuid.AsString()
        if uid in engrosar and t.GetWidth() < pcbnew.FromMM(0.13):
            t.SetWidth(pcbnew.FromMM(0.13))
            engrosadas += 1
        if uid not in quitar:
            continue
        placa.Remove(t)
        placa.BuildConnectivity()
        if placa.GetConnectivity().GetUnconnectedCount(False) > base:
            placa.Add(t)
            placa.BuildConnectivity()
            conservadas += 1
        else:
            quitadas += 1
    pcbnew.ZONE_FILLER(placa).Fill(placa.Zones())
    pcbnew.SaveBoard(str(placa_ruta), placa)
    return {"sin_conectar": base, "quitadas": quitadas, "conservadas": conservadas, "engrosadas": engrosadas}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("placa")
    ap.add_argument("--kicad-cli", default="kicad-cli")
    ap.add_argument("--rondas", type=int, default=40)
    ap.add_argument("--una-ronda", metavar="DRC_JSON", help=argparse.SUPPRESS)
    a = ap.parse_args()
    placa = Path(a.placa).resolve()
    if a.una_ronda:
        print(json.dumps(ronda(placa, json.loads(Path(a.una_ronda).read_text(encoding="utf-8")))))
        return 0
    tmp = placa.with_suffix(".drc.json")
    registro, previo = [], None
    for n in range(a.rondas):
        informe = drc(a.kicad_cli, placa, tmp)
        pendientes = sum(v["type"] in COLGANTES + ("track_width",) for v in informe["violations"])
        estado = (pendientes, len(informe["unconnected_items"]))
        if estado == previo or pendientes == 0:
            registro.append({"ronda": n, "pendientes": pendientes, "sin_conectar": estado[1], "parada": "estable"})
            break
        previo = estado
        hijo = subprocess.run([sys.executable, __file__, str(placa), "--una-ronda", str(tmp)], capture_output=True, text=True)
        linea = next((x for x in hijo.stdout.splitlines() if x.startswith("{")), None)
        if hijo.returncode != 0 or linea is None:
            registro.append({"ronda": n, "error": hijo.stderr[-1000:]})
            break
        registro.append({"ronda": n, "pendientes": pendientes, **json.loads(linea)})
    (placa.parent / "limpieza.json").write_text(json.dumps(registro, indent=2), encoding="utf-8")
    print(json.dumps(registro[-1]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
