"""Puente local de E/S DSN/SES. Solo rutas fijas dentro de una revisión, sin procesos ni red."""
import json
import hashlib
import math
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
elif accion == 'normalizar-relleno':
    # Placas compuestas desde una referencia: rellena las zonas con el rellenador de KiCad antes de
    # congelar hashes, como hace 'importar' después del ruteo. No cambia reglas ni mueve piezas.
    pcbnew.ZONE_FILLER(board).Fill(board.Zones())
    pcbnew.SaveBoard(str(base / 'cad/board.kicad_pcb'), board)
elif accion == 'importar':
    if not pcbnew.ImportSpecctraSES(board, str(base / 'board.ses')):
        raise RuntimeError('KiCad no pudo importar SES.')
    pcbnew.ZONE_FILLER(board).Fill(board.Zones())
    pcbnew.SaveBoard(str(base / 'cad/board.kicad_pcb'), board)
elif accion == 'reparar-c1':
    entrada = json.loads((base / 'operacion-reparacion.json').read_text())
    archivo = base / 'cad/board.kicad_pcb'
    if hashlib.sha256(archivo.read_bytes()).hexdigest() != entrada['boardHash']:
        raise RuntimeError('La copia no coincide con el hash aprobado.')
    op = entrada['operacion']
    if op['tipo'] != 'mover_c1_gnss' or op['referencia'] != 'C1':
        raise RuntimeError('Operador no permitido.')
    for pos in [op['desde'], op['hasta']]:
        if set(pos) != {'x', 'y'} or not all(isinstance(v, (int, float)) and math.isfinite(v) for v in pos.values()):
            raise RuntimeError('Coordenadas inválidas.')
    if abs(op['hasta']['x'] - op['desde']['x']) > 0.001 or not 0 < op['desde']['y'] - op['hasta']['y'] <= 20:
        raise RuntimeError('Movimiento fuera del alcance aprobado del operador.')
    fp = board.FindFootprintByReference('C1')
    if fp is None:
        raise RuntimeError('No existe C1.')
    actual = {'x': pcbnew.ToMM(fp.GetPosition().x), 'y': pcbnew.ToMM(fp.GetPosition().y)}
    if any(abs(actual[k] - op['desde'][k]) > 0.001 for k in ['x', 'y']):
        raise RuntimeError('La posición original de C1 cambió.')
    def firmas():
        return sorted((f.GetReference(), p.GetNumber(), p.GetNetname()) for f in board.GetFootprints() for p in f.Pads())
    redes = firmas()
    otros = sorted((f.GetReference(), f.GetPosition().x, f.GetPosition().y) for f in board.GetFootprints() if f.GetReference() != 'C1')
    fp.SetPosition(pcbnew.VECTOR2I(pcbnew.FromMM(op['hasta']['x']), pcbnew.FromMM(op['hasta']['y'])))
    retirados = len(list(board.GetTracks()))
    for track in list(board.GetTracks()):
        board.Delete(track)
    for i in range(board.GetAreaCount()):
        board.GetArea(i).UnFill()
    if redes != firmas() or otros != sorted((f.GetReference(), f.GetPosition().x, f.GetPosition().y) for f in board.GetFootprints() if f.GetReference() != 'C1'):
        raise RuntimeError('La operación cambió redes o posiciones ajenas a C1.')
    pcbnew.SaveBoard(str(archivo), board)
    (base / 'movimiento-c1.json').write_text(json.dumps({'version': pcbnew.GetBuildVersion(), 'desde': actual, 'hasta': op['hasta'], 'pistas_y_vias_retiradas': retirados, 'redes_conservadas': True, 'otras_posiciones_conservadas': True}, indent=2))
else:
    raise RuntimeError('Acción de puente no permitida.')
print(json.dumps({'accion': accion, 'version': pcbnew.GetBuildVersion()}))
