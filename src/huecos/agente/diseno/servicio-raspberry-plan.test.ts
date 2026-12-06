import { describe, expect, it, vi } from 'vitest';
import type { SesionDiseno } from '@/huecos/contexto/diseno';

vi.mock('./modelo', () => ({
  responderDiseno: vi.fn(async () => { throw Error('modelo no disponible en el test'); }),
  estadoModeloDiseno: vi.fn(async () => ({ disponible: false })),
  etiquetaModeloDiseno: () => 'modelo de prueba',
}));
const { agujerosPedidos, bloquesRaspberryPedidos } = await import('./servicio');

// Sesión mínima de ejemplo: solo los campos que leen estas funciones.
const sesion = (idea: string, requisitos: Record<string, string> = {}) => ({
  idea, familia: 'raspberry',
  requisitos: Object.entries(requisitos).map(([campo, valor]) => ({ campo, valor, origen: 'usuario', mensajeId: null })),
}) as unknown as SesionDiseno;

describe('plan Raspberry desde «Preparar primer diseño»', () => {
  it('incluye la energía completa y los bloques nombrados, con sus ids reales', () => {
    const ids = bloquesRaspberryPedidos(sesion('Portadora CM4 con Ethernet, dos USB y HDMI, sin cámara ni display'));
    expect([...ids].sort()).toEqual(['entrada-12v', 'entrada-dc', 'ethernet', 'fuente', 'hdmi', 'modulo', 'usb-hub']);
  });
  it('no agrega lo que la persona negó', () => {
    const ids = bloquesRaspberryPedidos(sesion('CM4 sin cámara, no quiero microSD', { conectores: 'Ethernet' }));
    expect(ids.has('mipi')).toBe(false);
    expect(ids.has('microsd')).toBe(false);
    expect(ids.has('ethernet')).toBe(true);
  });
  it('la microSD trae su interruptor de alimentación SD_PWR (U18)', () => {
    const ids = bloquesRaspberryPedidos(sesion('CM4 con ranura microSD'));
    expect(ids.has('microsd') && ids.has('ic-rt9742ggj5')).toBe(true);
  });
});

describe('agujeros de montaje', () => {
  it('M2.5 en las esquinas → 2,7 mm a 3,5 mm del borde', () => {
    expect(agujerosPedidos(sesion('x', { montaje: 'En una caja, con 4 tornillos M2.5 en las esquinas' }))).toEqual({ diametroMm: 2.7, margenMm: 3.5 });
  });
  it('M3 → 3,2 mm', () => {
    expect(agujerosPedidos(sesion('x', { montaje: 'Sobre separadores M3' }))).toEqual({ diametroMm: 3.2, margenMm: 3.5 });
  });
  it('sin mención de fijación no agrega agujeros', () => {
    expect(agujerosPedidos(sesion('x', { montaje: 'En una caja de escritorio' }))).toBeNull();
    expect(agujerosPedidos(sesion('x'))).toBeNull();
  });
});
