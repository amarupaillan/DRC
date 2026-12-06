import { describe, expect, it } from 'vitest';
import { construirEscena } from '../../../../plataforma/src/kicad/escena3d';
import { prepararDespiece, tipoPieza } from './despiece';

describe('despiece 3D', () => {
  it('despega las piezas de las dos caras en sentidos opuestos, por ID de huella', () => {
    const escena = construirEscena(`(kicad_pcb (general (thickness 1.6))
      (gr_rect (start 0 0) (end 40 20) (layer "Edge.Cuts"))
      (footprint "Connector:USB" (layer "F.Cu") (at 30 15)
        (property "Reference" "J1") (uuid "frente")
        (pad "1" smd rect (at 0 0) (size 2 2) (layers "F.Cu")))
      (footprint "Package_SO:SOIC" (layer "B.Cu") (at 10 5)
        (property "Reference" "U1") (uuid "reverso")
        (pad "1" smd rect (at 0 0) (size 2 2) (layers "B.Cu"))))`, 'Dos caras');
    const [frente, reverso] = escena.componentes;
    const offsets = prepararDespiece(escena);

    expect(offsets.get(frente.id)).toEqual([2, frente.alto + 4, 1]);
    expect(offsets.get(reverso.id)).toEqual([-2, -(reverso.alto + 4), -1]);
    expect(tipoPieza(frente)).toBe('conectores');
    expect(tipoPieza(reverso)).toBe('chips');
  });
});
