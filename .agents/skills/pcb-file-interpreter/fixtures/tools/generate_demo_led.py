#!/usr/bin/env python3
"""Genera la fixture propia `demo-led` (3,3 V, LED + resistencia, baja tensión).

Determinista: los UUID salen de uuid5 con un espacio de nombres fijo, así que dos
ejecuciones producen los mismos bytes. No usa red ni ejecuta nada externo.

Salida (relativa a este archivo):
  ../kicad/demo-led/A/  demo.kicad_pcb (pista LED_A de 0,15 mm: infracción track_width)
                        demo.kicad_pro, demo.kicad_sch, led.kicad_sch
  ../kicad/demo-led/B/  igual, con la pista LED_A a 0,25 mm (corrección geométrica)
  ../kicad/demo-led-cases/unconnected/   B sin la pista LED_A (sección unconnected_items)
  ../kicad/demo-led-cases/parity-value/  B con D1 = "LED_verde" (sección schematic_parity)
  ../kicad/demo-led-cases/marker-exclusion/  A con la infracción excluida por marcador en el .kicad_pro

Las reglas (.kicad_pro) son idénticas en A y B.

Uso: python3 -I -B fixtures/tools/generate_demo_led.py [--out CARPETA]
"""
from __future__ import annotations

import json
import uuid
from pathlib import Path

NS = uuid.UUID("6b1f2b0e-8c1a-4c55-9d1e-0f5a3c1d2e7a")


def u(name: str) -> str:
    return str(uuid.uuid5(NS, name))


def fmt(v: float) -> str:
    s = f"{v:.6f}".rstrip("0").rstrip(".")
    return s if s not in ("-0", "") else "0"


ROOT = u("sch-root")
SHEET = u("sch-sheet-led")
CHILD = u("sch-child-led")

NETS = ["", "/LED/GND", "/LED/VIN", "/LED/LED_A"]
ALIAS = {"GND": "/LED/GND", "VIN": "/LED/VIN", "LED_A": "/LED/LED_A", "": ""}
NET = {n: i for i, n in enumerate(NETS)}


def pad(num, kind, shape, at, size, layers, net, drill=None):
    d = f" (drill {fmt(drill)})" if drill is not None else ""
    net = ALIAS[net]
    netpart = f' (net {NET[net]} "{net}")' if net else ""
    lay = " ".join(f'"{l}"' for l in layers)
    return (
        f'    (pad "{num}" {kind} {shape} (at {fmt(at[0])} {fmt(at[1])}) (size {fmt(size[0])} {fmt(size[1])}){d}'
        f" (layers {lay}){netpart} (uuid \"{u('pad-'+str(at)+num+kind)}\"))"
    )


def footprint(ref, lib, value, at, pads, attr, sym=None):
    path = f'    (path "/{SHEET}/{sym}")\n    (sheetname "LED")\n    (sheetfile "led.kicad_sch")\n' if sym and ref != "J1" else ""
    if ref == "J1":
        path = f'    (path "/{sym}")\n    (sheetname "Root")\n    (sheetfile "demo.kicad_sch")\n'
    return (
        f'  (footprint "{lib}" (layer "F.Cu") (uuid "{u("fp-"+ref)}") (at {fmt(at[0])} {fmt(at[1])})\n'
        f'    (property "Reference" "{ref}" (at 0 -3.2 0) (layer "F.SilkS") (uuid "{u("ref-"+ref)}") (effects (font (size 0.8 0.8) (thickness 0.12))))\n'
        f'    (property "Value" "{value}" (at 0 2 0) (layer "F.Fab") (uuid "{u("val-"+ref)}") (effects (font (size 0.8 0.8) (thickness 0.12))))\n'
        f'    (property "Footprint" "{lib}" (at 0 0 0) (layer "F.Fab") (hide yes) (uuid "{u("fpp-"+ref)}") (effects (font (size 0.8 0.8) (thickness 0.12))))\n'
        f"{path}"
        f"    (attr {attr})\n"
        + "\n".join(pads)
        + "\n  )"
    )


def board(led_a_width: float, skip_led_a: bool = False, d1_value: str = "LED_rojo") -> str:
    smd = ["F.Cu", "F.Paste", "F.Mask"]
    tht = ["*.Cu", "*.Mask"]
    fps = [
        footprint("J1", "Fixture:Conn_1x02_P2.54", "VIN_3V3", (105, 65),
                  [pad("1", "thru_hole", "rect", (0, -1.27), (1.7, 1.7), tht, "VIN", 1.0),
                   pad("2", "thru_hole", "circle", (0, 1.27), (1.7, 1.7), tht, "GND", 1.0)],
                  "through_hole", sym=u("sym-J1")),
        footprint("R1", "Fixture:R_0603", "100", (120, 60),
                  [pad("1", "smd", "rect", (-0.8, 0), (0.8, 0.95), smd, "VIN"),
                   pad("2", "smd", "rect", (0.8, 0), (0.8, 0.95), smd, "LED_A")],
                  "smd", sym=u("sym-R1")),
        footprint("D1", "Fixture:LED_0603", d1_value, (130, 60),
                  [pad("2", "smd", "rect", (-0.8, 0), (0.8, 0.95), smd, "LED_A"),
                   pad("1", "smd", "rect", (0.8, 0), (0.8, 0.95), smd, "GND")],
                  "smd", sym=u("sym-D1")),
        footprint("H1", "Fixture:MountingHole_3.2mm", "MountingHole", (134, 74),
                  [pad("", "np_thru_hole", "circle", (0, 0), (3.2, 3.2), ["*.Cu", "*.Mask"], "", 3.2)],
                  "exclude_from_pos_files exclude_from_bom board_only"),
    ]
    segs = [
        ((105, 63.73), (105, 60), 0.25, "F.Cu", "VIN", "seg-vin-1"),
        ((105, 60), (119.2, 60), 0.25, "F.Cu", "VIN", "seg-vin-2"),
        ((120.8, 60), (129.2, 60), led_a_width, "F.Cu", "LED_A", "seg-led-a"),
        ((130.8, 60), (135, 60), 0.25, "F.Cu", "GND", "seg-gnd-1"),
        ((135, 60), (135, 66.27), 0.25, "B.Cu", "GND", "seg-gnd-2"),
        ((135, 66.27), (105, 66.27), 0.25, "B.Cu", "GND", "seg-gnd-3"),
    ]
    if skip_led_a:
        segs = [s for s in segs if s[5] != "seg-led-a"]
    seg_txt = "\n".join(
        f'  (segment (start {fmt(a[0])} {fmt(a[1])}) (end {fmt(b[0])} {fmt(b[1])}) (width {fmt(w)}) (layer "{l}") (net {NET[ALIAS[n]]}) (uuid "{u(k)}"))'
        for a, b, w, l, n, k in segs
    )
    via = f'  (via (at 135 60) (size 0.6) (drill 0.3) (layers "F.Cu" "B.Cu") (net {NET["/LED/GND"]}) (uuid "{u("via-gnd")}"))'
    nets = "\n".join(f'  (net {i} "{n}")' for i, n in enumerate(NETS))
    return f"""(kicad_pcb (version 20240108) (generator "pcbfi-fixture") (generator_version "8.0")
  (general (thickness 1.6) (legacy_teardrops no))
  (paper "A4")
  (layers
    (0 "F.Cu" signal)
    (31 "B.Cu" signal)
    (34 "B.Paste" user)
    (35 "F.Paste" user)
    (36 "B.SilkS" user "B.Silkscreen")
    (37 "F.SilkS" user "F.Silkscreen")
    (38 "B.Mask" user)
    (39 "F.Mask" user)
    (44 "Edge.Cuts" user)
    (46 "B.CrtYd" user "B.Courtyard")
    (47 "F.CrtYd" user "F.Courtyard")
    (48 "B.Fab" user)
    (49 "F.Fab" user)
  )
  (setup
    (stackup
      (layer "F.SilkS" (type "Top Silk Screen"))
      (layer "F.Paste" (type "Top Solder Paste"))
      (layer "F.Mask" (type "Top Solder Mask") (thickness 0.01))
      (layer "F.Cu" (type "copper") (thickness 0.035))
      (layer "dielectric 1" (type "core") (thickness 1.51) (material "FR4") (epsilon_r 4.5) (loss_tangent 0.02))
      (layer "B.Cu" (type "copper") (thickness 0.035))
      (layer "B.Mask" (type "Bottom Solder Mask") (thickness 0.01))
      (layer "B.Paste" (type "Bottom Solder Paste"))
      (layer "B.SilkS" (type "Bottom Silk Screen"))
      (copper_finish "None")
      (dielectric_constraints no)
    )
    (pad_to_mask_clearance 0)
  )
{nets}
  (gr_rect (start 100 50) (end 140 80) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts") (uuid "{u("edge")}"))
{chr(10).join(fps)}
{seg_txt}
{via}
)
"""


PROJECT = {
    "board": {
        "design_settings": {
            "defaults": {},
            "rules": {
                "min_clearance": 0.2,
                "min_track_width": 0.2,
                "min_via_diameter": 0.5,
                "min_through_hole_diameter": 0.3,
                "min_hole_clearance": 0.25,
                "min_hole_to_hole": 0.25,
                "min_copper_edge_clearance": 0.5,
            },
            "rule_severities": {"lib_footprint_issues": "ignore", "lib_footprint_mismatch": "ignore"},
            "drc_exclusions": [],
        }
    },
    "erc": {"rule_severities": {"lib_symbol_issues": "ignore", "footprint_link_issues": "ignore"}},
    "meta": {"filename": "demo.kicad_pro", "version": 1},
    "net_settings": {
        "meta": {"version": 3},
        "classes": [
            {"name": "Default", "clearance": 0.2, "track_width": 0.25, "via_diameter": 0.6, "via_drill": 0.3}
        ],
    },
    "sheets": [[ROOT, "Root"], [SHEET, "LED"]],
}

LIB_CONN = """    (symbol "Fixture:Conn_2" (in_bom yes) (on_board yes)
      (property "Reference" "J" (at 0 3.81 0) (effects (font (size 1.27 1.27))))
      (property "Value" "Conn_2" (at 0 -3.81 0) (effects (font (size 1.27 1.27))))
      (symbol "Conn_2_0_1" (rectangle (start -1.27 2.54) (end 1.27 -2.54) (stroke (width 0.254) (type default)) (fill (type none))))
      (symbol "Conn_2_1_1"
        (pin passive line (at 5.08 1.27 180) (length 3.81) (name "1" (effects (font (size 1 1)))) (number "1" (effects (font (size 1 1)))))
        (pin passive line (at 5.08 -1.27 180) (length 3.81) (name "2" (effects (font (size 1 1)))) (number "2" (effects (font (size 1 1)))))))"""

LIB_R = """    (symbol "Fixture:R" (in_bom yes) (on_board yes)
      (property "Reference" "R" (at 0 2.54 0) (effects (font (size 1.27 1.27))))
      (property "Value" "R" (at 0 -2.54 0) (effects (font (size 1.27 1.27))))
      (symbol "R_0_1" (rectangle (start -2.54 1.016) (end 2.54 -1.016) (stroke (width 0.254) (type default)) (fill (type none))))
      (symbol "R_1_1"
        (pin passive line (at -3.81 0 0) (length 1.27) (name "~" (effects (font (size 1 1)))) (number "1" (effects (font (size 1 1)))))
        (pin passive line (at 3.81 0 180) (length 1.27) (name "~" (effects (font (size 1 1)))) (number "2" (effects (font (size 1 1)))))))"""

LIB_LED = """    (symbol "Fixture:LED" (in_bom yes) (on_board yes)
      (property "Reference" "D" (at 0 2.54 0) (effects (font (size 1.27 1.27))))
      (property "Value" "LED" (at 0 -2.54 0) (effects (font (size 1.27 1.27))))
      (symbol "LED_0_1" (polyline (pts (xy -1.27 1.27) (xy -1.27 -1.27) (xy 1.27 0) (xy -1.27 1.27)) (stroke (width 0.254) (type default)) (fill (type none))))
      (symbol "LED_1_1"
        (pin passive line (at 3.81 0 180) (length 2.54) (name "K" (effects (font (size 1 1)))) (number "1" (effects (font (size 1 1)))))
        (pin passive line (at -3.81 0 0) (length 2.54) (name "A" (effects (font (size 1 1)))) (number "2" (effects (font (size 1 1)))))))"""


def sym(lib_id, ref, value, fp, at, path):
    return f"""  (symbol (lib_id "{lib_id}") (at {fmt(at[0])} {fmt(at[1])} 0) (unit 1)
    (in_bom yes) (on_board yes) (uuid "{u("sym-"+ref)}")
    (property "Reference" "{ref}" (at {fmt(at[0])} {fmt(at[1]-3.81)} 0) (effects (font (size 1.27 1.27))))
    (property "Value" "{value}" (at {fmt(at[0])} {fmt(at[1]+3.81)} 0) (effects (font (size 1.27 1.27))))
    (property "Footprint" "{fp}" (at {fmt(at[0])} {fmt(at[1])} 0) (effects (font (size 1.27 1.27)) hide))
    (pin "1" (uuid "{u("pin1-"+ref)}"))
    (pin "2" (uuid "{u("pin2-"+ref)}"))
    (instances (project "demo" (path "{path}" (reference "{ref}") (unit 1)))))"""


def wire(a, b, key):
    return f'  (wire (pts (xy {fmt(a[0])} {fmt(a[1])}) (xy {fmt(b[0])} {fmt(b[1])})) (stroke (width 0) (type default)) (uuid "{u(key)}"))'


ROOT_SCH = f"""(kicad_sch (version 20250114) (generator "pcbfi-fixture")
  (uuid "{ROOT}") (paper "A4")
  (lib_symbols
{LIB_CONN})
{sym("Fixture:Conn_2", "J1", "VIN_3V3", "Fixture:Conn_1x02_P2.54", (50.8, 74.93), "/" + ROOT)}
{wire((55.88, 73.66), (63.5, 73.66), "w-root-vin")}
{wire((55.88, 76.2), (63.5, 76.2), "w-root-gnd")}
  (sheet (at 63.5 69.85) (size 20.32 12.7) (fields_autoplaced yes)
    (stroke (width 0.1524) (type solid)) (fill (color 0 0 0 0.0000))
    (uuid "{SHEET}")
    (property "Sheetname" "LED" (at 63.5 69.1384 0) (effects (font (size 1.27 1.27)) (justify left bottom)))
    (property "Sheetfile" "led.kicad_sch" (at 63.5 83.1346 0) (effects (font (size 1.27 1.27)) (justify left top)))
    (pin "VIN" passive (at 63.5 73.66 180) (uuid "{u("sheetpin-vin")}") (effects (font (size 1.27 1.27)) (justify left)))
    (pin "GND" passive (at 63.5 76.2 180) (uuid "{u("sheetpin-gnd")}") (effects (font (size 1.27 1.27)) (justify left)))
    (instances (project "demo" (path "/{ROOT}" (page "2")))))
  (sheet_instances (path "/" (page "1")))
)
"""

CHILD_SCH = f"""(kicad_sch (version 20250114) (generator "pcbfi-fixture")
  (uuid "{CHILD}") (paper "A4")
  (lib_symbols
{LIB_R}
{LIB_LED})
  (hierarchical_label "VIN" (shape passive) (at 25.4 50.8 180) (effects (font (size 1.27 1.27)) (justify right)) (uuid "{u("hl-vin")}"))
  (hierarchical_label "GND" (shape passive) (at 25.4 76.2 180) (effects (font (size 1.27 1.27)) (justify right)) (uuid "{u("hl-gnd")}"))
{sym("Fixture:R", "R1", "100", "Fixture:R_0603", (38.1, 50.8), "/" + ROOT + "/" + SHEET)}
{sym("Fixture:LED", "D1", "LED_rojo", "Fixture:LED_0603", (55.88, 50.8), "/" + ROOT + "/" + SHEET)}
{wire((25.4, 50.8), (34.29, 50.8), "w-vin")}
{wire((41.91, 50.8), (52.07, 50.8), "w-led-a")}
  (label "LED_A" (at 45.72 50.8 0) (effects (font (size 1.27 1.27)) (justify left bottom)) (uuid "{u("lbl-led-a")}"))
{wire((59.69, 50.8), (66.04, 50.8), "w-k-1")}
{wire((66.04, 50.8), (66.04, 76.2), "w-k-2")}
{wire((66.04, 76.2), (25.4, 76.2), "w-k-3")}
)
"""


def main() -> None:
    import argparse
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", help="carpeta base alternativa (por defecto fixtures/kicad); sirve para comprobar el determinismo")
    a = ap.parse_args()
    kicad = Path(a.out) if a.out else Path(__file__).resolve().parent.parent / "kicad"
    base = kicad / "demo-led"
    variants = (
        (base / "A", board(0.15)),
        (base / "B", board(0.25)),
        # Casos derivados de B (misma regla, mismo esquema): cada uno aísla una sección del reporte DRC.
        (kicad / "demo-led-cases" / "unconnected", board(0.25, skip_led_a=True)),
        (kicad / "demo-led-cases" / "parity-value", board(0.25, d1_value="LED_verde")),
        # A con la infracción aceptada por marcador (drc_exclusions): mismas reglas, mismo rulesHash.
        (kicad / "demo-led-cases" / "marker-exclusion", board(0.15)),
    )
    # Formato verificado con kicad-cli 10.0.8: tipo|x|y|uuid principal|uuid auxiliar, con x e y en
    # nanómetros y el marcador en el punto medio de la pista. La forma [texto, comentario] lleva el comentario al reporte.
    exclusion = [f"track_width|125000000|60000000|{u('seg-led-a')}|00000000-0000-0000-0000-000000000000",
                 "aceptado en la fixture: caso de prueba de exclusion por marcador"]
    for d, pcb in variants:
        d.mkdir(parents=True, exist_ok=True)
        (d / "demo.kicad_pcb").write_text(pcb, encoding="utf-8")
        project = json.loads(json.dumps(PROJECT))
        if d.name == "marker-exclusion":
            project["board"]["design_settings"]["drc_exclusions"] = [exclusion]
        (d / "demo.kicad_pro").write_text(json.dumps(project, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        (d / "demo.kicad_sch").write_text(ROOT_SCH, encoding="utf-8")
        (d / "led.kicad_sch").write_text(CHILD_SCH, encoding="utf-8")
    print(base)


if __name__ == "__main__":
    main()
