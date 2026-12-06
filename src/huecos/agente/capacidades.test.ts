import { describe, expect, it } from 'vitest';
import { construirCapacidades } from './capacidades';

describe('manifiesto de capacidades del agente', () => {
  it('no confunde detectar KiCad con tener herramientas de edición conectadas', () => {
    const manifiesto = construirCapacidades({ available: true, version: '10.0.8', error: null });
    expect(manifiesto.conexiones.find((c) => c.id === 'kicad-cli')).toMatchObject({ estado: 'detectada', version: '10.0.8' });
    expect(manifiesto.conexiones.find((c) => c.id === 'manos')?.estado).toBe('sin_conectar');
    expect(manifiesto.habilidades.find((h) => h.id === 'pcbqa.planificar-edicion.v1')?.estado).toBe('sin_conectar');
    expect(manifiesto.habilidades.find((h) => h.id === 'pcbqa.verificar-variante.v1')?.estado).toBe('sin_conectar');
  });

  it('expresa la falta de KiCad sin sustituirla por cero ni por una conexión falsa', () => {
    const manifiesto = construirCapacidades({ available: false, version: null, error: 'No se encontró kicad-cli.' });
    expect(manifiesto.conexiones.find((c) => c.id === 'kicad-cli')).toMatchObject({ estado: 'sin_conectar', version: null, detalle: 'No se encontró kicad-cli.' });
  });

  it('declara aprobación humana para toda habilidad', () => {
    const manifiesto = construirCapacidades({ available: false, version: null, error: null });
    expect(manifiesto.habilidades.every((h) => h.requiereAprobacionHumana)).toBe(true);
  });

  it('no llama conectada a la explicación por solo haber configurado un servicio', () => {
    const manifiesto = construirCapacidades({ available: true, version: '10.0.8', error: null }, false);
    expect(manifiesto.habilidades.find((h) => h.id === 'pcbqa.explicar-hallazgo.v1')?.estado).toBe('ejemplo');
  });

  it('solo conecta la habilidad tras una respuesta de modelo real sobre corrida real decidida', () => {
    const manifiesto = construirCapacidades({ available: true, version: '10.0.8', error: null }, true);
    expect(manifiesto.habilidades.find((h) => h.id === 'pcbqa.explicar-hallazgo.v1')?.estado).toBe('conectado');
  });
});
