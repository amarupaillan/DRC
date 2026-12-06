import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./modelo', () => ({
  responderDiseno: vi.fn(async () => { throw Error('modelo no disponible en el test'); }),
  estadoModeloDiseno: vi.fn(async () => ({ disponible: false, modelo: 'x', esfuerzo: 'x', etiqueta: 'modelo de prueba', detalle: 'sin modelo' })),
  etiquetaModeloDiseno: () => 'modelo de prueba',
}));

// Productor simulado: registra el orden de las fases. Los detalles son SAMPLE y no describen una PCB real.
const fases = vi.hoisted(() => [] as string[]);
const estados = vi.hoisted(() => ({ drc: 'findings' } as Record<string, string>));
const otros = vi.hoisted(() => ({ inspeccionar: 0, ciclo: 0 }));
vi.mock('./producto/servicio', () => {
  const revision = (fase?: string) => ({ id: '00000000-0000-4000-8000-0000000000aa', boardHash: 'SAMPLE', error: estados[fase ?? ''] === 'tool_error' ? 'SAMPLE: fallo' : null,
    fases: Object.fromEntries(['construccion', 'ruteo', 'drc', 'erc', 'paridad', 'electrica', 'esfuerzo'].map((f) => [f, { estado: f === 'construccion' ? 'completed' : estados[f] ?? 'not_executed', detalle: `SAMPLE ${f}` }])) });
  return {
    crearProducto: vi.fn(async () => revision()),
    ejecutarProducto: vi.fn(async (_id: string, fase: string) => { fases.push(fase); return revision(fase); }),
    inspeccionarProducto: vi.fn(async () => { otros.inspeccionar++; }),
    detalleProducto: vi.fn(async () => ({ revision: revision() })),
    proponerReparacionProducto: vi.fn(), aplicarReparacionProducto: vi.fn(), recomprobarProducto: vi.fn(),
  };
});
vi.mock('./ciclo', () => ({ ejecutarCicloProducto: vi.fn(async () => { otros.ciclo++; throw Error('no debe ciclar'); }), detenerCicloProducto: vi.fn() }));

const previo = process.env.PCBQA_STATE_DIR;
let dir = '';
beforeAll(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-diseno-ref-')); process.env.PCBQA_STATE_DIR = dir; });
afterAll(async () => { if (previo === undefined) delete process.env.PCBQA_STATE_DIR; else process.env.PCBQA_STATE_DIR = previo; await rm(dir, { recursive: true, force: true }); });

describe('aprobación de una portadora Raspberry (referencia)', () => {
  it('mide con DRC y registra ERC, paridad y eléctrica; nunca rutea, inspecciona ni cicla', async () => {
    const { crearDesdePrompt } = await import('./servicio');
    const s = await crearDesdePrompt('Una portadora para Raspberry Pi CM4 con ethernet y usb', true);
    expect(s.plan?.construccion?.tipo).toBe('referencia');
    expect(fases).toEqual(['drc', 'erc', 'paridad', 'electrica']);
    expect(otros).toEqual({ inspeccionar: 0, ciclo: 0 });
    for (const f of fases) expect(s.mensajes.some((m) => m.texto === `${f}: SAMPLE ${f}`)).toBe(true);
    expect(s.error).toBeNull();
  });

  it('se detiene en el primer tool_error y lo deja como error de la sesión', async () => {
    fases.length = 0; estados.drc = 'tool_error';
    const { crearDesdePrompt } = await import('./servicio');
    const s = await crearDesdePrompt('Otra portadora para Raspberry Pi CM4 con ethernet', true);
    expect(fases).toEqual(['drc']);
    expect(s.error).toBe('SAMPLE: fallo');
  });
});
