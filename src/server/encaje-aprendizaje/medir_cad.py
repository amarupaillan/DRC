"""Adaptador KiCad, argumentos y nombre de entrada fijos. No guarda ni altera CAD."""
import json
import re
from decimal import Decimal, localcontext, ROUND_CEILING
import pcbnew

board = pcbnew.LoadBoard('board.kicad_pcb')
outline = pcbnew.SHAPE_POLY_SET()
if not board.GetBoardPolygonOutlines(outline, False, None, True) or outline.OutlineCount() != 1:
    raise ValueError('Se requiere un contorno CAD cerrado, único y sin inferir.')
bounds = outline.BBox()
ancho_mm = pcbnew.ToMM(bounds.GetWidth())
alto_mm = pcbnew.ToMM(bounds.GetHeight())
metodo = 'contorno-poligonizado-kicad'
analitica = None
# KiCad tesela los arcos al obtener el polígono. Su BBox puede quedar unas micras
# por dentro de un círculo perfecto; no se usa para aprobar un encaje al límite.
edges = [d for d in board.GetDrawings() if d.GetLayer() == pcbnew.Edge_Cuts]
# Los Edge.Cuts también pueden pertenecer a una huella (ranuras/cortes locales).
# Esos objetos impiden llamar «único círculo» al conjunto aunque no aparezcan en GetDrawings.
for footprint in board.GetFootprints():
    edges.extend(d for d in footprint.GraphicalItems() if d.GetLayer() == pcbnew.Edge_Cuts)
if len(edges) == 1 and isinstance(edges[0], pcbnew.PCB_SHAPE) and edges[0].GetShape() == pcbnew.SHAPE_T_CIRCLE:
    circulo = edges[0]
    centro, extremo = circulo.GetCenter(), circulo.GetEnd()
    dx, dy = extremo.x - centro.x, extremo.y - centro.y
    with localcontext() as ctx:
        ctx.prec = 50
        radio_nm = (Decimal(dx * dx + dy * dy)).sqrt()
        # Cota superior en la grilla de 1 nm del CAD. Nunca redondea hacia dentro.
        diametro_nm = int((2 * radio_nm).to_integral_value(rounding=ROUND_CEILING))
        radio_mm = float(radio_nm / Decimal(1000000))
    ancho_mm = alto_mm = diametro_nm / 1000000
    metodo = 'circulo-analitico-cota-superior-1nm'
    analitica = dict(tipo='circulo', centroMm=[pcbnew.ToMM(centro.x), pcbnew.ToMM(centro.y)],
        radioMm=radio_mm, diametroCotaSuperiorMm=ancho_mm,
        fuente='Único PCB_SHAPE CIRCLE de Edge.Cuts; centro y extremo en coordenadas enteras de KiCad.',
        precisionMm=0.000001)
refs = {}
footprints = list(board.GetFootprints())
for fp in footprints:
    ref = fp.GetReference()
    if not ref or ref in refs:
        raise ValueError('Referencia de huella vacía o repetida; no se pueden asociar alturas.')
    refs[ref] = 'inferior' if fp.IsFlipped() else 'superior'
tracks = list(board.GetTracks())
with open('board.kicad_pcb', encoding='utf-8') as cad:
    thickness_declared = re.search(r'\(general\s+\(thickness\s+[-+0-9.eE]+\s*\)', cad.read()) is not None
print(json.dumps(dict(version=pcbnew.GetBuildVersion(), anchoMm=ancho_mm,
    altoMm=alto_mm, metodoMedicion=metodo, medicionAnalitica=analitica,
    espesorMm=pcbnew.ToMM(board.GetDesignSettings().GetBoardThickness()) if thickness_declared else None,
    referencias=sorted(refs), lados=refs, huellas=len(footprints), pads=sum(len(list(f.Pads())) for f in footprints),
    pistas=sum(not isinstance(t, pcbnew.PCB_VIA) for t in tracks), vias=sum(isinstance(t, pcbnew.PCB_VIA) for t in tracks))))
