import { describe, expect, it } from 'vitest';
import { varianteDeAceptacion } from './laboratorio';

const PADRE = '845c931a-3aef-45ef-994c-9ca560443886';
const PROP = '1b0f7a52-8c1e-4c55-9d3a-6f0e2b7d4a10';
const rev = (id: string, padre: string | null, propuestaId: string | null, creada: string) =>
  ({ id, padre, creada, aprobacion: propuestaId ? { propuestaId, fecha: creada, boardHash: 'h', origen: 'usuario' as const } : null });

describe('#33 · una aceptación, una variante', () => {
  it('sin variante previa, se crea una nueva', () => {
    expect(varianteDeAceptacion([rev(PADRE, null, null, '2026-12-06T10:00:00Z')], PADRE, PROP)).toBeNull();
  });
  it('si la misma aceptación ya creó una variante, se devuelve esa (la más antigua)', () => {
    const lista = [
      rev('b', PADRE, PROP, '2026-12-06T10:05:00Z'),
      rev('a', PADRE, PROP, '2026-12-06T10:01:00Z'),
      rev('otra-propuesta', PADRE, '2c1f7a52-8c1e-4c55-9d3a-6f0e2b7d4a11', '2026-12-06T10:00:30Z'),
      rev('otro-padre', '9f9f9f9f-3aef-45ef-994c-9ca560443886', PROP, '2026-12-06T10:00:10Z'),
    ];
    expect(varianteDeAceptacion(lista, PADRE, PROP)?.id).toBe('a');
  });
});
