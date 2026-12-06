import { describe, expect, it } from 'vitest';
import { dimensionesRaspberry } from './dimensiones-raspberry';

describe('envolvente Raspberry: factibilidad antes de construir', () => {
  it('conserva milímetros y convierte centímetros, incluidas unidades por eje', () => {
    for (const texto of ['160 × 100 mm', '16x10 cm', '16 cm x 100 mm', '16,0cm × 10,0cm']) expect(dimensionesRaspberry(texto).medidas).toEqual({ anchoMm: 160, altoMm: 100 });
    expect(dimensionesRaspberry('400 x 300 mm').bloqueo).toBeNull();
    expect(dimensionesRaspberry('160.000001 x 100 mm').medidas?.anchoMm).toBe(160.000001);
    expect(dimensionesRaspberry('160.0000001 x 100 mm').medidas).toBeNull();
  });
  it('bloquea medidas imposibles, sin unidad, incompletas, 3D y formas no soportadas', () => {
    for (const texto of ['100 x 80 mm', '401 x 100 mm', '160 x 301 mm', '160 x 100', '160 mm', 'Una carcasa existente', '160 x 100 x 20 mm', '160 x 100 mm y altura 20 mm', '160 x 100 mm circular', '160 x 100 mm o 180 x 110 mm', '-160×100mm', '160×-100mm', '.160×100mm', '160×100cm2', '+160×100mm', '1e2×100mm']) {
      const r = dimensionesRaspberry(texto); expect(r.medidas, texto).toBeNull(); expect(r.bloqueo, texto).toBeTruthy();
    }
  });
  it('identifica explícitamente las medidas predeterminadas como hipótesis', () => {
    for (const texto of [null, '', 'El tamaño todavía es flexible', 'Por definir', 'No sé']) {
      const r = dimensionesRaspberry(texto); expect(r.medidas).toEqual({ anchoMm: 140, altoMm: 90 }); expect(r.limitacion).toContain('Hipótesis');
    }
  });
});
