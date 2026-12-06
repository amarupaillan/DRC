import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./modelo', () => ({
  responderDiseno: vi.fn(async () => { throw Error('modelo no disponible en el test'); }),
  estadoModeloDiseno: vi.fn(async () => ({ disponible: false, modelo: 'x', esfuerzo: 'x', etiqueta: 'modelo de prueba', detalle: 'sin modelo' })),
  etiquetaModeloDiseno: () => 'modelo de prueba',
}));

const previo = process.env.PCBQA_STATE_DIR;
let dir = '';
beforeAll(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-diseno-')); process.env.PCBQA_STATE_DIR = dir; });
afterAll(async () => { if (previo === undefined) delete process.env.PCBQA_STATE_DIR; else process.env.PCBQA_STATE_DIR = previo; await rm(dir, { recursive: true, force: true }); });

describe('un solo prompt', () => {
  it('toma las medidas del prompt como cita literal aunque el modelo no responda', async () => {
    const { actuarDiseno } = await import('./servicio');
    const s = await actuarDiseno({ accion: 'iniciar', idea: 'Un GPS USB para registrar recorridos de mi bicicleta, en una placa de 90 x 60 mm', unSoloPrompt: true });
    const medidas = s.requisitos.find((r) => r.campo === 'dimensiones');
    expect(medidas).toMatchObject({ valor: '90 x 60 mm', origen: 'usuario', mensajeId: s.mensajes[0].id });
    expect(s.mensajes[0].texto).toContain(medidas!.valor!);
    expect(s.unSoloPrompt).toBe(true);
    expect(s.estado).toBe('sin_conectar');
  });

  it('sin el modo de un solo prompt no registra medidas por su cuenta', async () => {
    const { actuarDiseno } = await import('./servicio');
    const s = await actuarDiseno({ accion: 'iniciar', idea: 'Un termómetro USB de 80 x 55 mm para mi bodega' });
    expect(s.requisitos.find((r) => r.campo === 'dimensiones')).toBeUndefined();
  });

  it('un prompt sin receta deja el plan bloqueado y no construye', async () => {
    const { crearDesdePrompt } = await import('./servicio');
    const s = await crearDesdePrompt('Quiero una lámpara LED USB-C para leer de noche, con un interruptor.', true);
    expect(s.plan?.estado).toBe('bloqueado');
    expect(s.productoId ?? null).toBeNull();
    expect(s.mensajes.some((m) => m.texto.includes('El agente no respondió'))).toBe(true);
  });
});
