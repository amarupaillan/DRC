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
elif accion in ['importar', 'importar-camara']:
    originales = []
    if accion == 'importar-camara':
        ficha = json.loads((base / 'ficha.json').read_text())
        if ficha.get('camara') != {'id': 'camera-module-3-standard', 'puerto': 'cam0', 'cable': 'standard-mini'} or ficha.get('fuente') not in ['cm4io', 'cm5io']:
            raise RuntimeError('No hay una construcción de cámara exacta.')
        prefijo = '/CM4_HighSpeed/CAM0_' if ficha['fuente'] == 'cm4io' else '/CM5_HighSpeed/DPHY0_'
        protegidas = {prefijo + p for p in ['D0_N', 'D0_P', 'D1_N', 'D1_P', 'C_N', 'C_P']}
        originales = [(t.GetNetname(), t.Duplicate()) for t in board.GetTracks()]
    if not pcbnew.ImportSpecctraSES(board, str(base / 'board.ses')):
        raise RuntimeError('KiCad no pudo importar SES.')
    if accion == 'importar-camara':
        def firma(t):
            p, q = t.GetStart(), t.GetEnd()
            extra = ()
            if isinstance(t, pcbnew.PCB_ARC):
                m = t.GetMid()
                extra = (m.x, m.y)
            elif isinstance(t, pcbnew.PCB_VIA):
                extra = (t.GetDrillValue(), t.TopLayer(), t.BottomLayer(), t.GetViaType())
            return (t.GetClass(), t.GetNetname(), p.x, p.y, q.x, q.y, t.GetWidth(t.TopLayer()) if isinstance(t, pcbnew.PCB_VIA) else t.GetWidth(), t.GetLayer(), extra)
        importados = list(board.GetTracks())
        presentes = {t.GetNetname() for t in importados}
        firmas = {firma(t) for t in importados}
        restauradas = []
        # KiCad SES omite rutas de tipo fix. No reconstruir ni modificar un par:
        # sólo reponer los clones exactos cuando el SES omite toda esa red.
        for net, t in originales:
            if net in protegidas and net in presentes:
                continue
            f = firma(t)
            if f not in firmas:
                t.SetNet(board.FindNet(net))
                board.Add(t)
                firmas.add(f)
                restauradas.append(net)
        (base / 'preservacion-cobre.json').write_text(json.dumps({'metodo': 'Clones de cobre fijo original omitido por SES; redes CSI presentes en SES no se reconstruyen y deben superar la firma exacta posterior.', 'elementos_restaurados': len(restauradas), 'redes_csi_omitidas': sorted(protegidas - presentes), 'csi_restaurados': sum(n in protegidas for n in restauradas), 'redes_csi_presentes': sorted(protegidas & presentes)}, indent=2))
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
