"""Adaptador KiCad, argumentos y nombre de entrada fijos. No guarda ni altera CAD."""
import json
import re
import pcbnew

board = pcbnew.LoadBoard('board.kicad_pcb')
outline = pcbnew.SHAPE_POLY_SET()
if not board.GetBoardPolygonOutlines(outline, False, None, True) or outline.OutlineCount() != 1:
    raise ValueError('Se requiere un contorno CAD cerrado, único y sin inferir.')
bounds = outline.BBox()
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
print(json.dumps(dict(version=pcbnew.GetBuildVersion(), anchoMm=pcbnew.ToMM(bounds.GetWidth()),
    altoMm=pcbnew.ToMM(bounds.GetHeight()), espesorMm=pcbnew.ToMM(board.GetDesignSettings().GetBoardThickness()) if thickness_declared else None,
    referencias=sorted(refs), lados=refs, huellas=len(footprints), pads=sum(len(list(f.Pads())) for f in footprints),
    pistas=sum(not isinstance(t, pcbnew.PCB_VIA) for t in tracks), vias=sum(isinstance(t, pcbnew.PCB_VIA) for t in tracks))))
