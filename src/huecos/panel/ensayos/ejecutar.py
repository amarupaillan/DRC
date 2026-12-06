"""Ejecuta comprobaciones y ensayos existentes; conserva evidencia local por ejecución."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import time
from datetime import datetime, timezone

REPO = Path(__file__).resolve().parents[4]
SKILL = REPO / ".agents/skills/simular-pcb/scripts/divisor.ts"


def escribir(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def controles_markov(out, report):
    ciclos = report.get("optimizaciones", [])
    condiciones, hashes, registros = set(), [], []
    for ciclo in ciclos:
        registro = out / ciclo["registro"]
        data = json.loads(registro.read_text())
        registros.append(data)
        for variante in data["historial"]:
            carpeta = registro.parent / variante["revision"]
            verificacion = json.loads((carpeta / "evidencia/verificacion.json").read_text())
            condiciones.add((verificacion["rulesHash"], verificacion["version"]))
            hashes.append(digest(carpeta / "cad/board.kicad_pcb") == variante["boardHash"])
    segunda = registros[1]["historial"] if len(registros) == 2 else []
    decisiones = [v["decision"] for v in segunda if "decision" in v]
    report["controles"] = {
        "dosCiclosCompletos": len(registros) == 2,
        "baseAdmisibleEnAmbos": len(registros) == 2 and all(d["historial"][0]["aceptable"] for d in registros),
        "mismaReglaYVersion": len(condiciones) == 1 and next(iter(condiciones))[0] is not None,
        "originalesGeneradosIntactos": bool(hashes) and all(hashes),
        "rechazaFusionPorPotenciaEnAmbos": len(registros) == 2 and all(any(
            v["resistores"] == 2 and not v["aceptable"] and not v["errorMotor"]
            and max(v["modelo"]["cotas_potencia_W"]) > d["requisitos"]["potencia_max_W"]
            for v in d["historial"]) for d in registros),
        "recomiendaTresResistoresEnAmbos": len(registros) == 2 and all(any(
            v["revision"] == d["revisionRecomendada"] and v["resistores"] == 3 and v["aceptable"]
            for v in d["historial"]) for d in registros),
        "recuperaHistorialEnSegundoCiclo": bool(decisiones) and all(
            d["ensayos"] > 0 for d in decisiones),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--node", default=shutil.which("node"))
    parser.add_argument("--salida", required=True, type=Path, help="Carpeta nueva para evidencia")
    parser.add_argument("--fase", choices=["base", "estadistica", "markov"], default="base")
    parser.add_argument("--muestras", type=int, default=10000)
    parser.add_argument("--timeout", type=int, default=240, help="Segundos por comando")
    args = parser.parse_args()
    if not args.node or not 1 <= args.muestras <= 1000000 or not 1 <= args.timeout <= 1800:
        parser.error("Se requiere Node, 1–1000000 muestras y timeout de 1–1800 segundos.")
    node = Path(args.node).resolve()
    runtime = json.loads(subprocess.check_output(
        [str(node), "-p", "JSON.stringify({version:process.version,arch:process.arch,platform:process.platform})"],
        timeout=30, text=True,
    ))
    if int(runtime["version"].split(".")[0][1:]) < 24:
        parser.error("Usa Node 24 o superior; el runner no instala ni sustituye el runtime.")
    out = args.salida.resolve()
    out.mkdir(parents=True, exist_ok=False)
    # Los tests usan su estado propio; este runner no reutiliza el aprendizaje productivo.
    env = {k: os.environ[k] for k in (
        "HOME", "TMPDIR", "SystemRoot", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
        "KICAD_CLI", "KICAD10_SYMBOL_DIR", "KICAD10_FOOTPRINT_DIR", "NGSPICE_LIBRARY",
    ) if k in os.environ}
    env.update({
        "PATH": os.pathsep.join([str(node.parent), str(Path(sys.executable).parent), "/usr/local/bin", "/opt/homebrew/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"]),
        "LANG": "C", "LC_ALL": "C", "CI": "1", "NEXT_TELEMETRY_DISABLED": "1",
        "PCBQA_STATE_DIR": str(out / "estado-panel"), "DRC_STATE_DIR": str(out / "estado-markov"),
    })
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=REPO, text=True, timeout=10).strip()
    diff = subprocess.check_output(["git", "diff", "HEAD", "--binary"], cwd=REPO, timeout=10)
    fuentes = [Path(__file__).resolve(), SKILL,
        REPO / "plataforma/src/pcb/modelo-divisor.ts", REPO / "plataforma/src/pcb/markov.ts",
        REPO / "plataforma/src/pcb/optimizar.ts",
        REPO / "plataforma/src/pcb/verificar.ts", REPO / "plataforma/src/pcb/spice.py",
        REPO / "plataforma/src/kicad/drc.ts",
        REPO / ".agents/skills/simular-pcb/SKILL.md",
        REPO / ".agents/skills/verificar-placa/SKILL.md",
        REPO / ".agents/skills/automejora-drc/SKILL.md"]
    report = {
        "version": "pcbqa.ensayo-local.v1", "fase": args.fase,
        "inicio": datetime.now(timezone.utc).isoformat(), "commit": commit,
        "diffTrackedSha256": hashlib.sha256(diff).hexdigest() if diff else None,
        "runtime": runtime, "python": sys.version.split()[0],
        "fuentes": {p.relative_to(REPO).as_posix(): digest(p) for p in fuentes},
        "estado": "en_curso", "pasos": [], "evidenciaFisica": False,
    }

    def guardar():
        escribir(out / "ensayo.json", report)

    def ejecutar(name, argv, cwd=REPO):
        print(f"Iniciando {name}", flush=True)
        step = {"nombre": name, "argv": [str(a) for a in argv],
                "cwd": str(cwd.relative_to(REPO)) or ".", "timeoutSegundos": args.timeout}
        started = time.monotonic()
        output = b""
        errors = b""
        try:
            proc = subprocess.Popen([str(a) for a in argv], cwd=cwd, env=env,
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                    start_new_session=os.name != "nt")
            try:
                output, errors = proc.communicate(timeout=args.timeout)
                step.update(estado="completado" if proc.returncode == 0 else "fallo", exitCode=proc.returncode)
            except subprocess.TimeoutExpired:
                if os.name == "nt":
                    proc.kill()
                else:
                    os.killpg(proc.pid, signal.SIGKILL)
                output, errors = proc.communicate()
                step.update(estado="timeout", exitCode=None)
        except OSError as error:
            output = str(error).encode()
            step.update(estado="tool_error", exitCode=None)
        step.update(duracionMs=round((time.monotonic() - started) * 1000), log=f"{name}.log")
        (out / step["log"]).write_bytes(output)
        step["logSha256"] = hashlib.sha256(output).hexdigest()
        if errors:
            step["stderr"] = f"{name}.stderr.log"
            (out / step["stderr"]).write_bytes(errors)
            step["stderrSha256"] = hashlib.sha256(errors).hexdigest()
        report["pasos"].append(step)
        guardar()
        print(f"{name}: {step['estado']} ({step['duracionMs']} ms)", flush=True)
        return step, output

    guardar()
    if args.fase == "base":
        npm = shutil.which("npm", path=env["PATH"])
        if not npm:
            raise ValueError("No se encontró npm en el runtime seleccionado.")
        npm = Path(npm).resolve()
        for name, script in [("app-tests", "test"), ("typecheck", "typecheck"), ("lint", "lint"), ("build", "build")]:
            ejecutar(name, [node, npm, "run", script])
        tests = sorted((REPO / "plataforma/test").glob("*.test.ts"))
        ejecutar("plataforma-node", [node, "--test", *tests], REPO / "plataforma")
        ejecutar("plataforma-python", [sys.executable, "-B", "test/test_multiestacion.py"], REPO / "plataforma")
    elif args.fase == "estadistica":
        step, raw = ejecutar("ficha-ejemplo", [node, SKILL, "--ejemplo"])
        if step["estado"] == "completado":
            ficha = json.loads(raw)
            escribir(out / "ficha-base.json", ficha)
            estres = {**ficha, "carga_ohm": [10000, 20000]}
            escribir(out / "ficha-estres.json", estres)
            report.update(muestrasPorReplica=args.muestras,
                supuestos="Uniformes independientes de VIN, carga en ohmios y tolerancia de cada resistor; modelo DC ideal, sin calibración de banco.",
                semillas=["pcbqa-inicio-01", "pcbqa-inicio-02"], resultados=[])
            for scenario in ("base", "estres"):
                for i, seed in enumerate(report["semillas"], 1):
                    name = f"mc-{scenario}-{i}"
                    step, raw = ejecutar(name, [node, SKILL, out / f"ficha-{scenario}.json", str(args.muestras), seed])
                    if step["estado"] == "completado":
                        data = json.loads(raw)
                        escribir(out / f"{name}.json", data)
                        report["resultados"].append({"escenario": scenario, "replica": i, "archivo": f"{name}.json",
                            **{k: data[k] for k in ("semilla", "muestras", "pasan", "fallan", "fraccion_cumple", "ic95_wilson_muestreo", "fallas_por_criterio")}})
            report["controles"] = {
                "cuatroReplicasCompletas": len(report["resultados"]) == 4,
                "conteosConsistentes": len(report["resultados"]) == 4 and all(
                    r["pasan"] + r["fallan"] == args.muestras for r in report["resultados"]),
                "dosSemillasPorEscenario": all(len({r["semilla"] for r in report["resultados"] if r["escenario"] == s}) == 2 for s in ("base", "estres")),
            }
    else:
        cli = REPO / "plataforma/src/pcb/cli.ts"
        step, raw = ejecutar("ficha-ejemplo", [node, cli, "ejemplo"])
        if step["estado"] == "completado":
            ficha = json.loads(raw)
            # Control de integración documentado en automejora-drc: conservar VOUT
            # no basta cuando la fusión excede el límite de potencia por pieza.
            ficha["valores_permitidos_ohm"].append(3000)
            ficha["potencia_max_W"] = 0.00075
            escribir(out / "ficha-control-potencia.json", ficha)
            report["alcance"] = "Fixture de divisor y variantes de ensayo en carpetas nuevas; límite de potencia sintético para comprobar el rechazo. No aplica una propuesta a una placa del usuario."
            report["optimizaciones"] = []
            for i in (1, 2):
                target = out / f"ciclo-{i}"
                step, raw = ejecutar(f"markov-{i}", [node, cli, "optimizar", out / "ficha-control-potencia.json", target, "3"])
                if step["estado"] == "completado":
                    data = json.loads(raw)
                    report["optimizaciones"].append({"ciclo": i, "registro": f"ciclo-{i}/optimizacion.json",
                        "parada": data["parada"], "revisionRecomendada": data["revisionRecomendada"],
                        "variantes": [{k: v[k] for k in ("revision", "resistores", "aceptable", "spice", "boardHash", "decision", "observacion") if k in v} for v in data["historial"]]})
            controles_markov(out, report)
    report["fin"] = datetime.now(timezone.utc).isoformat()
    correcto = all(p["estado"] == "completado" for p in report["pasos"]) and all(report.get("controles", {}).values())
    report["estado"] = "completado" if correcto else "con_fallos"
    guardar()
    print(out / "ensayo.json", flush=True)
    return 0 if report["estado"] == "completado" else 1


if __name__ == "__main__":
    raise SystemExit(main())
