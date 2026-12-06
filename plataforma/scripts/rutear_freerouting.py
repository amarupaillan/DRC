"""Rutea con Freerouting las redes que `pcb disenar` dejó pendientes, sin tocar el ruteo de los bloques.

Corre en el PC de ejecución con el Python de KiCad 10 (trae el módulo `pcbnew`):

    "C:/Program Files/KiCad/10.0/bin/python.exe" plataforma/scripts/rutear_freerouting.py \
        DISENO/placa.kicad_pcb SALIDA --freerouting freerouting-2.6.0.jar --informe DISENO/informe.json

Pasos: copia la placa, bloquea pistas y vías existentes (Freerouting las trata como fijas), exporta DSN,
quita las redes que resuelven los planos, rutea, importa la SES, rellena zonas, guarda y corre el DRC.
Nunca modifica la placa de entrada. Escribe `resumen.json` con comandos, códigos de salida y hashes.
"""
import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

import pcbnew  # Solo existe en el Python de KiCad.


def sha256(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def quitar_redes(dsn: str, redes: set[str]) -> tuple[str, list[str]]:
    """Quita del bloque (network …) las redes (net NOMBRE …) de la lista, con paréntesis balanceados."""
    quitadas, out, i = [], [], 0
    while True:
        j = dsn.find("(net ", i)
        if j < 0:
            out.append(dsn[i:])
            break
        k, nivel = j, 0
        while k < len(dsn):
            if dsn[k] == "(":
                nivel += 1
            elif dsn[k] == ")":
                nivel -= 1
                if nivel == 0:
                    break
            k += 1
        bloque = dsn[j : k + 1]
        nombre = bloque[5:].split(None, 1)[0].strip('"')
        out.append(dsn[i:j])
        if nombre in redes and "(pins" in bloque:
            quitadas.append(nombre)
        else:
            out.append(bloque)
        i = k + 1
    return "".join(out), quitadas


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("placa")
    ap.add_argument("salida")
    ap.add_argument("--freerouting", required=True, help="Ruta a freerouting-2.6.0.jar (requiere Java 25)")
    ap.add_argument("--java", default="java")
    ap.add_argument("--kicad-cli", default="kicad-cli")
    ap.add_argument("--informe", help="informe.json de pcb disenar: sus redesPorZona no se rutean con pistas")
    ap.add_argument("--pasadas", type=int, default=100)
    ap.add_argument("--hilos", type=int, default=4)
    ap.add_argument("--limite-s", type=int, default=3600)
    a = ap.parse_args()

    entrada = Path(a.placa).resolve()
    salida = Path(a.salida).resolve()
    if salida.exists():
        print(json.dumps({"error": f"La salida ya existe: {salida}. Elige un directorio nuevo."}))
        return 2
    salida.mkdir(parents=True)
    resumen = {"entrada": {"placa": str(entrada), "sha256": sha256(entrada)}, "kicad": pcbnew.GetBuildVersion(), "pasos": []}

    def paso(nombre, **datos):
        resumen["pasos"].append({"paso": nombre, **datos})
        (salida / "resumen.json").write_text(json.dumps(resumen, indent=2, ensure_ascii=False), encoding="utf-8")

    # 1. Copia de trabajo con su proyecto y reglas.
    base = salida / entrada.stem
    for ext in (".kicad_pcb", ".kicad_pro", ".kicad_dru"):
        origen = entrada.with_suffix(ext)
        if origen.exists():
            shutil.copy2(origen, base.with_suffix(ext))
    placa = pcbnew.LoadBoard(str(base.with_suffix(".kicad_pcb")))

    # 2. El ruteo copiado de los bloques queda fijo.
    bloqueadas = 0
    for t in placa.GetTracks():
        if not t.IsLocked():
            t.SetLocked(True)
            bloqueadas += 1
    dsn = base.with_suffix(".dsn")
    ok = pcbnew.ExportSpecctraDSN(placa, str(dsn))
    paso("exportar_dsn", ok=bool(ok), pistas_bloqueadas=bloqueadas, dsn=str(dsn))
    if not ok:
        return 2

    # 3. Las redes de plano (GND, rieles con zona) no se rutean con pistas.
    planos = set()
    if a.informe:
        planos = set(json.loads(Path(a.informe).read_text(encoding="utf-8")).get("redesPorZona", []))
    texto, quitadas = quitar_redes(dsn.read_text(encoding="utf-8"), planos)
    dsn.write_text(texto, encoding="utf-8")
    paso("quitar_redes_de_plano", redes=quitadas)

    # 4. Freerouting sin interfaz gráfica.
    ses = base.with_suffix(".ses")
    cmd = [a.java, "-jar", a.freerouting, "-de", str(dsn), "-do", str(ses), "--gui.enabled=false",
           f"--router.autorouter.max_passes={a.pasadas}", f"--router.max_threads={a.hilos}"]
    t0 = time.time()
    fr = subprocess.run(cmd, capture_output=True, text=True, timeout=a.limite_s)
    (salida / "freerouting.log").write_text(fr.stdout + "\n" + fr.stderr, encoding="utf-8")
    paso("freerouting", comando=cmd, codigo=fr.returncode, segundos=round(time.time() - t0, 1), ses=ses.exists())
    if fr.returncode != 0 or not ses.exists():
        return 2

    # 5. Importar, rellenar y guardar.
    try:
        ok = pcbnew.ImportSpecctraSES(placa, str(ses))
    except TypeError:  # Firmas antiguas: importa sobre la placa abierta.
        ok = pcbnew.ImportSpecctraSES(str(ses))
    pcbnew.ZONE_FILLER(placa).Fill(placa.Zones())
    ruteada = salida / f"{entrada.stem}-ruteada.kicad_pcb"
    pcbnew.SaveBoard(str(ruteada), placa)
    shutil.copy2(base.with_suffix(".kicad_pro"), ruteada.with_suffix(".kicad_pro"))
    if base.with_suffix(".kicad_dru").exists():
        shutil.copy2(base.with_suffix(".kicad_dru"), ruteada.with_suffix(".kicad_dru"))
    paso("importar_ses", ok=bool(ok), placa=str(ruteada), sha256=sha256(ruteada))

    # 6. DRC de KiCad con zonas rellenas. Sin esquema todavía: sin paridad.
    drc = salida / "drc.json"
    cmd = [a.kicad_cli, "pcb", "drc", "--format", "json", "--severity-all", "--refill-zones",
           "--exit-code-violations", "--output", str(drc), str(ruteada)]
    d = subprocess.run(cmd, capture_output=True, text=True)
    paso("drc", comando=cmd, codigo=d.returncode, salida=d.stdout[-2000:], error=d.stderr[-2000:])
    print(json.dumps(resumen, indent=2, ensure_ascii=False))
    return 0 if d.returncode == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
