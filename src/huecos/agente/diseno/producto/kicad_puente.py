"""Puente local de E/S DSN/SES. Solo rutas fijas dentro de una revisión, sin procesos ni red."""
import json
import sys
from pathlib import Path
import pcbnew

accion = sys.argv[1]
base = Path.cwd()
board = pcbnew.LoadBoard(str(base / 'cad/board.kicad_pcb'))
if accion == 'exportar':
    for track in board.GetTracks():
        track.SetLocked(True)
    if not pcbnew.ExportSpecctraDSN(board, str(base / 'board.dsn')):
        raise RuntimeError('KiCad no pudo exportar DSN.')
elif accion == 'normalizar':
    pcbnew.SaveBoard(str(base / 'cad/board.kicad_pcb'), board)
elif accion == 'importar':
    if not pcbnew.ImportSpecctraSES(board, str(base / 'board.ses')):
        raise RuntimeError('KiCad no pudo importar SES.')
    pcbnew.ZONE_FILLER(board).Fill(board.Zones())
    pcbnew.SaveBoard(str(base / 'cad/board.kicad_pcb'), board)
else:
    raise RuntimeError('Acción de puente no permitida.')
print(json.dumps({'accion': accion, 'version': pcbnew.GetBuildVersion()}))
