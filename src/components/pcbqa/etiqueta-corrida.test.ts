import { describe, expect, it } from 'vitest';
import { etiquetaCorridaUuid, fechaCorrida } from './Comparacion';

const base = { revisionLabel: 'Producto · proyecto completo', startedAt: '2026-12-06T13:48:00.000Z', isSampleData: false };

describe('etiqueta de corrida en los selectores', () => {
  it('una corrida de producto muestra su nombre, ids cortos y fecha', () => {
    const r = { ...base, projectId: '5709c786-0ebf-4aa5-af87-f570942aa967', revisionId: '8a26cf9d-cb53-404a-a2db-258bd83fc30b' };
    expect(etiquetaCorridaUuid(r)).toBe(`Producto · proyecto completo · 5709c786/8a26cf9d · ${fechaCorrida(r.startedAt)}`);
  });

  it('sin nombre lo dice y una corrida de ejemplo no muestra fecha', () => {
    const r = { ...base, revisionLabel: ' ', isSampleData: true, projectId: '5709c786-0ebf-4aa5-af87-f570942aa967', revisionId: 'r01' };
    expect(etiquetaCorridaUuid(r)).toBe('Corrida sin nombre · 5709c786/r01 · EJEMPLO');
  });

  it('las demás corridas conservan su formato', () => {
    expect(etiquetaCorridaUuid({ ...base, projectId: 'lampara-usb', revisionId: 'r01' })).toBeNull();
  });
});
