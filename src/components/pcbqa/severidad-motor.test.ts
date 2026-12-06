import { describe, expect, it } from 'vitest';
import { contarSeveridades, severidadMotor } from './severidad-motor';

describe('presentación de la severidad original del motor', () => {
  it('mantiene avisos y exclusiones fuera de los errores activos, sin perder entradas', () => {
    expect(contarSeveridades([
      { engineSeverity: 'warning', excluded: false },
      { engineSeverity: 'error', excluded: true },
      { engineSeverity: 'ERROR', excluded: false },
      { engineSeverity: 'exclusion', excluded: false },
      { engineSeverity: 'future_severity', excluded: false },
    ])).toEqual({ errores: 1, avisos: 1, exclusiones: 2, desconocidos: 1, total: 5 });
  });
  it('no convierte una severidad desconocida en error ni en aprobación', () => {
    expect(severidadMotor({ engineSeverity: '', excluded: false })).toBe('unknown');
  });
});
