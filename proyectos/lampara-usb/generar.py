"""Genera la placa de la lámpara USB (revisión 01) con la API de KiCad 10.

Uso (Python de KiCad):
  /Applications/KiCad/KiCad.app/Contents/Frameworks/Python.framework/Versions/3.9/bin/python3 generar.py SALIDA_DIR

Circuito:
  J1 USB-C (solo energía) -> VBUS -> F1 PTC -> +5V
  D1 TVS en VBUS, R1/R2 5,1 kΩ en CC1/CC2 (sumidero), C1 4,7 µF en +5V
  Q1 P-MOSFET de lado alto: S=+5V, D=LED+, G=GATE
  R10 100 kΩ G->S (apagado por defecto), SW1 deslizante: común->R9 1 kΩ->G; un extremo a GND (encendido), otro a +5V (apagado)
  D2..D7 LED blancos 2835, cada uno con su resistencia R3..R8 de 47 Ω a GND
"""
import os
import sys

import pcbnew
from pcbnew import VECTOR2I, FromMM

LIB = "/Applications/KiCad/KiCad.app/Contents/SharedSupport/footprints/"
W, H = 56.0, 30.0
OX, OY = 100.0, 100.0  # origen de la placa en la hoja


def P(x, y):
    return VECTOR2I(FromMM(OX + x), FromMM(OY + y))


out = sys.argv[1]
os.makedirs(out, exist_ok=True)
ruta = os.path.join(out, "lampara-usb.kicad_pcb")
board = pcbnew.NewBoard(ruta)

# Reglas (perfil 2 capas genérico; ajustar al fabricante elegido)
ds = board.GetDesignSettings()
ds.SetCopperLayerCount(2)
ds.m_MinClearance = FromMM(0.2)
ds.m_TrackMinWidth = FromMM(0.2)
ds.m_ViasMinSize = FromMM(0.6)
ds.m_MinThroughDrill = FromMM(0.3)
ds.m_CopperEdgeClearance = FromMM(0.3)
ds.m_HoleClearance = FromMM(0.25)
ds.m_HoleToHoleMin = FromMM(0.5)
nc = ds.m_NetSettings.GetDefaultNetclass()
nc.SetClearance(FromMM(0.2))
nc.SetTrackWidth(FromMM(0.3))
nc.SetViaDiameter(FromMM(0.6))
nc.SetViaDrill(FromMM(0.3))

redes = {}


def red(nombre):
    if nombre not in redes:
        n = pcbnew.NETINFO_ITEM(board, nombre)
        board.Add(n)
        redes[nombre] = n
    return redes[nombre]


fps = {}


def colocar(ref, lib, nombre, x, y, rot, valor, pines, capa_inf=False):
    m = pcbnew.FootprintLoad(LIB + lib + ".pretty", nombre)
    m.SetReference(ref)
    m.SetValue(valor)
    m.SetPosition(P(x, y))
    m.SetOrientationDegrees(rot)
    board.Add(m)
    for p in m.Pads():
        num = p.GetNumber()
        if num in pines:
            p.SetNet(red(pines[num]))
    fps[ref] = m
    return m


def pad(ref, num):
    for p in fps[ref].Pads():
        if p.GetNumber() == num:
            q = p.GetPosition()
            return (pcbnew.ToMM(q.x) - OX, pcbnew.ToMM(q.y) - OY)
    raise KeyError(ref + "." + num)


def pista(puntos, ancho, nombre, capa=pcbnew.F_Cu):
    for a, b in zip(puntos, puntos[1:]):
        t = pcbnew.PCB_TRACK(board)
        t.SetStart(P(*a))
        t.SetEnd(P(*b))
        t.SetWidth(FromMM(ancho))
        t.SetLayer(capa)
        t.SetNet(red(nombre))
        board.Add(t)


def via(x, y, nombre):
    v = pcbnew.PCB_VIA(board)
    v.SetPosition(P(x, y))
    v.SetDrill(FromMM(0.3))
    v.SetWidth(FromMM(0.6))
    v.SetNet(red(nombre))
    board.Add(v)


# ---------- Contorno ----------
borde = pcbnew.PCB_SHAPE(board)
borde.SetShape(pcbnew.SHAPE_T_RECT)
borde.SetStart(P(0, 0))
borde.SetEnd(P(W, H))
borde.SetLayer(pcbnew.Edge_Cuts)
borde.SetWidth(FromMM(0.1))
board.Add(borde)

# ---------- Entrada USB-C ----------
usb = {"A1": "GND", "A12": "GND", "B1": "GND", "B12": "GND", "SH": "GND",
       "A4": "VBUS", "A9": "VBUS", "B4": "VBUS", "B9": "VBUS",
       "A5": "CC1", "B5": "CC2"}
colocar("J1", "Connector_USB", "USB_C_Receptacle_HRO_TYPE-C-31-M-12", 9, H - 3.6, 0,
        "USB_C_Power", usb)
colocar("R1", "Resistor_SMD", "R_0603_1608Metric", 7.75, 19.0, 90, "5k1", {"1": "CC1", "2": "GND"})
colocar("R2", "Resistor_SMD", "R_0603_1608Metric", 10.75, 19.0, 90, "5k1", {"1": "CC2", "2": "GND"})
colocar("D1", "Diode_SMD", "D_SOD-123F", 9.0, 13.6, 0, "SMF5.0A", {"1": "VBUS", "2": "GND"})
colocar("F1", "Fuse", "Fuse_1206_3216Metric", 15.5, 16.5, 0, "PTC 0.5A", {"1": "VBUS", "2": "+5V"})
colocar("C1", "Capacitor_SMD", "C_0805_2012Metric", 17.5, 19.5, 90, "4.7uF 10V", {"1": "GND", "2": "+5V"})

# ---------- Conmutación ----------
colocar("Q1", "Package_TO_SOT_SMD", "SOT-23", 23.0, 15.0, 0, "AO3401A", {"1": "GATE", "2": "+5V", "3": "LED+"})
colocar("R10", "Resistor_SMD", "R_0603_1608Metric", 20.0, 13.0, 90, "100k", {"1": "+5V", "2": "GATE"})
colocar("R9", "Resistor_SMD", "R_0603_1608Metric", 21.75, 22.5, 90, "1k", {"1": "SW_COM", "2": "GATE"})
colocar("SW1", "Button_Switch_SMD", "SW_SPDT_PCM12", 21.0, H - 3.0, 0, "PCM12SMTR",
        {"1": "GND", "2": "SW_COM", "3": "+5V"})

# ---------- LED ----------
cols = [32.0, 40.0, 48.0]
n = 2
for fila, (yl, rotl, yr) in enumerate([(8.5, -90, 3.6), (21.5, 90, 26.4)]):
    for x in cols:
        k = "K%d" % (n - 1)
        colocar("D%d" % n, "LED_SMD", "LED_PLCC_2835", x, yl, rotl, "LED blanco 2835", {"1": k, "2": "LED+"})
        # fila superior: pad1 abajo (cátodo), pad2 arriba (GND); inferior: al revés
        pines_r = {"1": k, "2": "GND"} if fila == 0 else {"2": k, "1": "GND"}
        colocar("R%d" % (n + 1), "Resistor_SMD", "R_1206_3216Metric", x, yr, 90, "47R 1206", pines_r)
        n += 1

# ---------- Prueba y montaje ----------
colocar("TP1", "TestPoint", "TestPoint_Pad_D1.5mm", 16.0, 12.0, 0, "+5V", {"1": "+5V"})
colocar("TP2", "TestPoint", "TestPoint_Pad_D1.5mm", 13.0, 10.5, 0, "GND", {"1": "GND"})
colocar("TP3", "TestPoint", "TestPoint_Pad_D1.5mm", 27.0, 11.5, 0, "LED+", {"1": "LED+"})
for i, (x, y) in enumerate([(3.5, 3.5), (W - 3.5, 3.5), (W - 3.5, H - 3.5)]):
    m = colocar("H%d" % (i + 1), "MountingHole", "MountingHole_2.2mm_M2", x, y, 0, "M2", {})
    m.Reference().SetVisible(False)
fps["SW1"].Reference().SetPosition(P(26.8, H - 4.6))

# ---------- Ruteo ----------
# VBUS: unir A4/B9 (izq) y A9/B4 (der) y llevar a F1 y al TVS
vl, vr = pad("J1", "A4"), pad("J1", "A9")
yv = 16.5
pista([vl, (vl[0], yv)], 0.5, "VBUS")
pista([vr, (vr[0], 21.0), (12.8, 19.65), (12.8, yv)], 0.5, "VBUS")
pista([(vl[0], yv), (12.8, yv), pad("F1", "1")], 0.6, "VBUS")
d1k = pad("D1", "1")
pista([d1k, (d1k[0], yv)], 0.5, "VBUS")
d1a = pad("D1", "2")
via(d1a[0], d1a[1] - 1.3, "GND")
pista([d1a, (d1a[0], d1a[1] - 1.3)], 0.5, "GND")

# CC -> R1/R2, GND común por una vía
pista([pad("J1", "A5"), pad("R1", "1")], 0.25, "CC1")
pista([pad("J1", "B5"), pad("R2", "1")], 0.25, "CC2")
gx = (pad("R1", "2")[0] + pad("R2", "2")[0]) / 2
pista([pad("R1", "2"), pad("R2", "2")], 0.3, "GND")
via(gx, pad("R1", "2")[1], "GND")

# GND del conector: pads A1/B12 y A12/B1 a los pines de blindaje
# (sin cruzar los agujeros NPTH de posicionamiento del receptáculo)
for g, v in (("A1", (5.0, 20.8)), ("A12", (14.0, 20.6))):
    pista([pad("J1", g), v], 0.4, "GND")
    via(v[0], v[1], "GND")

# +5V: F1 -> Q1.S, R10, C1, TP1, SW1.3
f2 = pad("F1", "2")
qs = pad("Q1", "2")
pista([f2, (21.0, f2[1]), qs], 0.6, "+5V")
r10a = pad("R10", "1")
pista([r10a, (r10a[0], f2[1])], 0.4, "+5V")
c1p = pad("C1", "2")
pista([c1p, (c1p[0], 17.6), (f2[0], 17.0), f2], 0.5, "+5V")
c1g = pad("C1", "1")
pista([c1g, (c1g[0], c1g[1] + 1.2)], 0.5, "GND")
via(c1g[0], c1g[1] + 1.2, "GND")
pista([pad("TP1", "1"), (16.0, f2[1] - 0.6), f2], 0.4, "+5V")
sw3 = pad("SW1", "3")
pista([(21.0, f2[1]), (24.8, 18.6), (24.8, sw3[1] - 1.6), sw3], 0.4, "+5V")

# GATE: Q1.G -> R10.2 y cruce por B.Cu hasta R9.2
qg = pad("Q1", "1")
r10b = pad("R10", "2")
pista([qg, (21.0, qg[1]), (21.0, r10b[1]), r10b], 0.3, "GATE")
via(21.0, 11.3, "GATE")
pista([(21.0, r10b[1]), (21.0, 11.3)], 0.3, "GATE")
via(19.6, 21.0, "GATE")
pista([(21.0, 11.3), (19.6, 12.7), (19.6, 21.0)], 0.3, "GATE", pcbnew.B_Cu)
r9b = pad("R9", "2")
pista([(19.6, 21.0), (r9b[0] - 0.6, 21.0), r9b], 0.3, "GATE")
# SW_COM: R9.1 -> SW1.2
pista([pad("R9", "1"), pad("SW1", "2")], 0.3, "SW_COM")
# SW1.1 -> GND
s1 = pad("SW1", "1")
pista([s1, (s1[0], s1[1] - 1.4)], 0.4, "GND")
via(s1[0], s1[1] - 1.4, "GND")

# LED+: Q1.D -> bus horizontal y=15 -> ánodos; TP3
qd = pad("Q1", "3")
pista([qd, (cols[-1], 15.0)], 0.8, "LED+")
pista([pad("TP3", "1"), (27.0, 15.0)], 0.5, "LED+")
n = 2
for fila in range(2):
    for x in cols:
        ref_d, ref_r, k = "D%d" % n, "R%d" % (n + 1), "K%d" % (n - 1)
        pista([pad(ref_d, "2"), (x, 15.0)], 0.6, "LED+")
        rk = pad(ref_r, "1" if fila == 0 else "2")
        pista([pad(ref_d, "1"), rk], 0.6, k)
        rg = pad(ref_r, "2" if fila == 0 else "1")
        pista([rg, (x + 1.9, rg[1])], 0.5, "GND")
        via(x + 1.9, rg[1], "GND")
        n += 1

# Vías de costura GND
for x, y in [(27, 4), (27, 26), (36, 15 - 3.2), (44, 15 - 3.2), (36, 18.2), (44, 18.2), (52.5, 15), (2.5, 15)]:
    via(x, y, "GND")

# ---------- Planos GND en ambas caras ----------
for capa in (pcbnew.F_Cu, pcbnew.B_Cu):
    z = pcbnew.ZONE(board)
    z.SetLayer(capa)
    z.SetNet(red("GND"))
    z.SetLocalClearance(FromMM(0.3))
    z.SetMinThickness(FromMM(0.25))
    z.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL)
    z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS)
    o = z.Outline()
    o.NewOutline()
    for x, y in [(0, 0), (W, 0), (W, H), (0, H)]:
        o.Append(FromMM(OX + x), FromMM(OY + y))
    board.Add(z)
board.BuildConnectivity()
pcbnew.SaveBoard(ruta, board)
board = pcbnew.LoadBoard(ruta)
pcbnew.ZONE_FILLER(board).Fill(board.Zones())

# ---------- Serigrafía ----------
for texto, x, y, capa, tam in [("LAMPARA USB r01", 28.0, 15.0, pcbnew.B_SilkS, 1.5),
                               ("5V 0.3A", 28.0, 17.5, pcbnew.B_SilkS, 1.0),
                               ("ON / OFF", 29.0, H - 1.6, pcbnew.F_SilkS, 0.8)]:
    t = pcbnew.PCB_TEXT(board)
    t.SetText(texto)
    t.SetPosition(P(x, y))
    t.SetLayer(capa)
    t.SetTextSize(VECTOR2I(FromMM(tam), FromMM(tam)))
    t.SetTextThickness(FromMM(tam * 0.15))
    if capa == pcbnew.B_SilkS:
        t.SetMirrored(True)
    board.Add(t)

board.BuildConnectivity()
pcbnew.SaveBoard(ruta, board)
print(ruta)
