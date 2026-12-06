#!/usr/bin/env python3
"""Genera fixtures derivadas, deterministas y benignas.

- rules/same-name/: reglas con el mismo nombre o nombre base sobre la placa de
  knowledge-copy/pcb/A (dos pads a 0,50 mm de separación).
- kicad/legacy-v5/: placa con sintaxis KiCad 5 (`module`, `fp_text`, `net_class`).
- kicad/demo-led-v10/: demo-led A reescrita por `kicad-cli pcb upgrade` (formato vigente
  de KiCad 10). Esta fixture está CONGELADA: `pcb upgrade` agrega los campos Datasheet y
  Description a cada huella con UUID aleatorios, así que dos ejecuciones no dan los mismos
  bytes (la geometría sí es idéntica; lo comprueba tests/test_engine.py). Solo se regenera
  con --regenerate-upgrade, y entonces hay que volver a correr run_evidence.py.
- invalid/: entradas inválidas o incompletas, cada una con su motivo en README.md.

Uso: python3 -I -B fixtures/tools/build_variants.py [--cli RUTA] [--regenerate-upgrade]
"""
from __future__ import annotations

import argparse
import shutil
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
FIX = HERE.parent
sys.path.insert(0, str(FIX.parent / "scripts"))

from pcbfi import engine  # noqa: E402

RULE = """(rule "{name}"
  (condition "{cond}")
  (constraint clearance (min {val})))
"""
COND_AB = "A.NetName == 'SIG_A' && B.NetName == 'SIG_B'"
COND_A = "A.NetName == 'SIG_A'"


def write(p: Path, text: str) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")


def same_name() -> None:
    base = FIX / "rules" / "same-name"
    board = (FIX / "kicad" / "knowledge-copy" / "pcb" / "A" / "placa.kicad_pcb").read_text(encoding="utf-8")
    variants = {
        # misma condición: gobierna la última regla del archivo
        "last-0.3": [("Separacion", COND_AB, "0.8mm"), ("Separacion", COND_AB, "0.3mm")],
        "last-0.8": [("Separacion", COND_AB, "0.3mm"), ("Separacion", COND_AB, "0.8mm")],
        # mismo nombre base, condición distinta que se solapa
        "base-name-overlap": [("Separacion", COND_AB, "0.8mm"), ("Separación (copia)", COND_A, "0.3mm")],
        # sin unidad: el intérprete no asume unidad
        "no-unit": [("Separacion", COND_AB, "0.8")],
    }
    for name, rules in variants.items():
        d = base / name
        write(d / "placa.kicad_pcb", board)
        write(d / "placa.kicad_dru", "(version 1)\n" + "".join(RULE.format(name=n, cond=c, val=v) for n, c, v in rules))


LEGACY = """(kicad_pcb (version 20171130) (host pcbnew 5.1.12)
  (general (thickness 1.6) (drawings 4) (tracks 1) (zones 0) (modules 1) (nets 3))
  (page A4)
  (layers
    (0 F.Cu signal)
    (31 B.Cu signal)
    (44 Edge.Cuts user)
  )
  (setup (last_trace_width 0.25) (trace_clearance 0.2) (zone_clearance 0.508) (trace_min 0.2) (via_size 0.8) (via_drill 0.4)
    (via_min_size 0.4) (via_min_drill 0.3) (pad_to_mask_clearance 0) (aux_axis_origin 0 0) (visible_elements FFFFFF7F)
    (pcbplotparams (layerselection 0x010fc_ffffffff) (outputformat 1) (outputdirectory "")))
  (net 0 "")
  (net 1 SIG_A)
  (net 2 SIG_B)
  (net_class Default "This is the default net class."
    (clearance 0.2) (trace_width 0.25) (via_dia 0.8) (via_drill 0.4) (uvia_dia 0.3) (uvia_drill 0.1)
    (add_net SIG_A) (add_net SIG_B))
  (module Legacy:R_0603 (layer F.Cu) (tedit 5F000000) (tstamp 5F000001)
    (at 110 60)
    (fp_text reference R1 (at 0 -1.5) (layer F.Fab) (effects (font (size 0.8 0.8) (thickness 0.12))))
    (fp_text value 1k (at 0 1.5) (layer F.Fab) (effects (font (size 0.8 0.8) (thickness 0.12))))
    (pad 1 smd rect (at -0.8 0) (size 0.8 0.95) (layers F.Cu F.Paste F.Mask) (net 1 SIG_A))
    (pad 2 smd rect (at 0.8 0) (size 0.8 0.95) (layers F.Cu F.Paste F.Mask) (net 2 SIG_B)))
  (gr_line (start 100 50) (end 130 50) (layer Edge.Cuts) (width 0.1))
  (gr_line (start 130 50) (end 130 80) (layer Edge.Cuts) (width 0.1))
  (gr_line (start 130 80) (end 100 80) (layer Edge.Cuts) (width 0.1))
  (gr_line (start 100 80) (end 100 50) (layer Edge.Cuts) (width 0.1))
  (segment (start 110.8 60) (end 120 60) (width 0.25) (layer F.Cu) (net 2) (tstamp 5F000002))
)
"""


def legacy() -> None:
    write(FIX / "kicad" / "legacy-v5" / "legacy.kicad_pcb", LEGACY)


def upgraded(cli, regenerate: bool) -> str:
    target = FIX / "kicad" / "demo-led-v10" / "A" / "demo.kicad_pcb"
    if target.exists() and not regenerate:
        return "conservado (fixture congelada; usar --regenerate-upgrade para rehacerla)"
    c = engine.find_cli(cli)
    if c is None:
        return "omitido: kicad-cli no encontrado"
    src = FIX / "kicad" / "demo-led" / "A" / "demo.kicad_pcb"
    with tempfile.TemporaryDirectory(prefix="pcbfi-upg-") as d:
        dst = Path(d) / "demo.kicad_pcb"
        shutil.copyfile(src, dst)
        r = engine._run(c, ["pcb", "upgrade", "--force", "demo.kicad_pcb"], d, d, 120)
        if r["exitCode"] != 0:
            return f"falló: código {r['exitCode']}"
        out = FIX / "kicad" / "demo-led-v10" / "A"
        out.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(dst, out / "demo.kicad_pcb")
        shutil.copyfile(FIX / "kicad" / "demo-led" / "A" / "demo.kicad_pro", out / "demo.kicad_pro")
    return "ok"


def invalid() -> None:
    d = FIX / "invalid"
    good = (FIX / "kicad" / "demo-led" / "A" / "demo.kicad_pcb").read_text(encoding="utf-8")
    write(d / "truncated.kicad_pcb", good[: good.rfind("\n", 0, len(good) // 2) + 1])
    write(d / "extra-paren.kicad_pcb", good + ")\n")
    write(d / "empty.kicad_pcb", "")
    write(d / "bad-json.kicad_pro", '{"board": {"design_settings": {"rules": {"min_clearance": 0.2,}}}\n')
    gerber = (FIX / "fab" / "demo-led-A" / "board-Edge_Cuts.gm1").read_text(encoding="utf-8")
    write(d / "gerber-as-board.kicad_pcb", gerber)
    write(d / "gerber-no-units.gbr", "\n".join(l for l in gerber.splitlines() if not l.startswith("%MO")) + "\n")
    write(d / "gerber-no-fs.gbr", "\n".join(l for l in gerber.splitlines() if not l.startswith("%FS")) + "\n")
    drl = (FIX / "fab" / "demo-led-A" / "board-PTH.drl").read_text(encoding="utf-8")
    write(d / "drill-no-units.drl", "\n".join(l for l in drl.splitlines() if l not in ("METRIC", "INCH")) + "\n")
    write(d / "bom-minimal.csv", "Designator;Comment\nR1-R3;10k\nC1, C2;100n\nR3;dup\n")
    write(d / "unknown.txt", "Este archivo no es de un formato PCB.\n")
    (d / "binary.bin").write_bytes(bytes(range(256)) * 4)
    write(d / "README.md", """# Entradas inválidas o incompletas

Derivadas de fixtures propias para comprobar que el intérprete falla con un código estable o
reporta lo ausente. Se generan con `fixtures/tools/build_variants.py`.

| Archivo | Qué tiene | Resultado esperado |
|---|---|---|
| truncated.kicad_pcb | primera mitad de demo-led A, cortada en fin de línea | `invalid`, `sexpr_unbalanced` |
| extra-paren.kicad_pcb | un paréntesis de cierre de más | `invalid`, `sexpr_unbalanced` |
| empty.kicad_pcb | vacío | `invalid`, `empty` |
| bad-json.kicad_pro | coma sobrante | `invalid`, `json_invalid`; rulesHash = error de entrada |
| gerber-as-board.kicad_pcb | Gerber con extensión de placa | detectado como `gerber`, `extensionMatches=false` |
| gerber-no-units.gbr | Gerber real sin `%MO` | `parsed`, `units.value = null` y `missing.units` |
| gerber-no-fs.gbr | Gerber real sin `%FS` | `invalid`, `gerber_incomplete` |
| drill-no-units.drl | Excellon real sin METRIC/INCH | `parsed`, unidades ausentes |
| bom-minimal.csv | sin huella, Qty ni MPN; referencia duplicada | columnas ausentes y R3 duplicada |
| unknown.txt | texto libre | `unsupported` |
| binary.bin | bytes binarios | `invalid`, `binary_unknown` |
""")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cli")
    ap.add_argument("--regenerate-upgrade", action="store_true")
    a = ap.parse_args()
    same_name()
    legacy()
    invalid()
    print("upgrade:", upgraded(a.cli, a.regenerate_upgrade))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
