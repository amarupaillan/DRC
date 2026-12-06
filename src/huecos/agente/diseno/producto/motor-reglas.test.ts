import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VerificacionReglas } from '@/server/runs/verificar-reglas';

// Motor simulado: estas pruebas solo cubren la guarda del adaptador. Ningún resultado describe una PCB real.
const verificar = vi.hoisted(() => vi.fn<(bin: string, version: string, dru: Buffer) => Promise<VerificacionReglas>>());
const llamadas = vi.hoisted(() => [] as string[][]);
vi.mock('@/server/runs/verificar-reglas', () => ({ verificarReglas: verificar }));
vi.mock('@/server/kicad/locate', () => ({ locateKicadCli: async () => '/SAMPLE/kicad-cli', kicadEnv: () => ({}) }));
vi.mock('./proceso', () => ({
  ejecutarFijo: vi.fn(async (_bin: string, args: readonly string[], opts: { cwd: string }) => {
    llamadas.push([...args]);
    const base = { timedOut: false, spawnFailed: false, spawnError: null, stderr: '', outputTruncated: false, durationMs: 1 };
    if (args[0] === 'version') return { ...base, exitCode: 0, stdout: '10.0.8\n' };
    const entrada = { type: 'unconnected_items', severity: 'error', description: 'SAMPLE: sin conectar', items: [{ description: 'SAMPLE pad', uuid: 'SAMPLE', pos: { x: 1, y: 2 } }] };
    await writeFile(path.join(opts.cwd, 'drc.json'), JSON.stringify({ kicad_version: '10.0.8', ignored_checks: [], included_severities: ['error', 'warning', 'exclusion'], violations: [], unconnected_items: [entrada], schematic_parity: [] }));
    return { ...base, exitCode: 5, stdout: '' };
  }),
}));

const sha = (v: Buffer | string) => createHash('sha256').update(v).digest('hex');
const PCB = '(kicad_pcb (version 20240108) (generator "pcbnew") (setup (pad_to_mask_clearance 0)))\n';
const DRU = '(version 1)\n(rule "SAMPLE"\n  (constraint clearance (min 0.2mm)))\n';
const previo = process.env.PCBQA_STATE_DIR;
let raiz = '', cad = '';
let origen: { sesionId: string; id: string; boardHash: string; rulesHash: string; isSampleData: boolean; construccion: { tipo: 'referencia'; fuente: 'cm4io'; bloques: string[]; anchoMm: number; altoMm: number } };

beforeAll(async () => {
  raiz = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-motor-reglas-'));
  process.env.PCBQA_STATE_DIR = path.join(raiz, 'estado');
  cad = path.join(raiz, 'cad'); await mkdir(cad);
  await writeFile(path.join(cad, 'board.kicad_pcb'), PCB);
  await writeFile(path.join(cad, 'board.kicad_pro'), '{}');
  await writeFile(path.join(cad, 'board.kicad_dru'), DRU);
  const { congelarReglas } = await import('@/server/runs/ejecutar');
  origen = { sesionId: '00000000-0000-4000-8000-000000000001', id: '00000000-0000-4000-8000-000000000002', boardHash: sha(PCB),
    rulesHash: congelarReglas(PCB, Buffer.from('{}'), Buffer.from(DRU)).rulesHash, isSampleData: true,
    construccion: { tipo: 'referencia', fuente: 'cm4io', bloques: ['modulo'], anchoMm: 140, altoMm: 90 } };
});
afterAll(async () => { if (previo === undefined) delete process.env.PCBQA_STATE_DIR; else process.env.PCBQA_STATE_DIR = previo; await rm(raiz, { recursive: true, force: true }); });
beforeEach(() => { verificar.mockReset(); llamadas.length = 0; });

describe('guarda de reglas personalizadas en el adaptador de producto (#29)', () => {
  it('cargadas: corre el DRC, conserva la verificación y no inventa un resultado', async () => {
    verificar.mockResolvedValue({ estado: 'cargadas', reglas: 1 });
    const { correrMotorProducto } = await import('./motor');
    const { run, dir } = await correrMotorProducto(cad, origen, 'drc');
    expect(verificar).toHaveBeenCalledWith('/SAMPLE/kicad-cli', '10.0.8', Buffer.from(DRU));
    expect(run.result).toBe('findings');
    expect(run.findings).toHaveLength(1);
    expect(run.findings[0].section).toBe('unconnected_items');
    expect(run.reports.map((r) => r.kind)).toEqual(['drc', 'inputs_manifest', 'rules_verification']);
    expect(JSON.parse(await readFile(path.join(dir, 'reglas-verificacion.json'), 'utf8'))).toEqual({ estado: 'cargadas', reglas: 1 });
    expect(run.revisionLabel).toBe('Raspberry · cm4io · proyecto completo');
    expect(llamadas.some((a) => a[0] === 'pcb' && a[1] === 'drc')).toBe(true);
  });

  it('no_cargadas: tool_error input_invalid con el mensaje del motor y sin correr el DRC', async () => {
    verificar.mockResolvedValue({ estado: 'no_cargadas', reglas: 1, reglasQueFallan: ['SAMPLE'], pistas: [], mensaje: 'SAMPLE: KiCad no cargó las reglas.' });
    const { correrMotorProducto } = await import('./motor');
    const { run } = await correrMotorProducto(cad, origen, 'drc');
    expect(run.result).toBe('tool_error');
    expect(run.toolError).toEqual({ kind: 'input_invalid', message: 'SAMPLE: KiCad no cargó las reglas.' });
    expect(run.findings).toEqual([]);
    expect(run.reports.some((r) => r.kind === 'drc')).toBe(false);
    expect(llamadas.some((a) => a[0] === 'pcb')).toBe(false);
  });

  it('sin_verificar: not_executed con su motivo; nunca se muestra como sin hallazgos', async () => {
    verificar.mockResolvedValue({ estado: 'sin_verificar', mensaje: 'SAMPLE: no se pudo comprobar.' });
    const { correrMotorProducto } = await import('./motor');
    const { run } = await correrMotorProducto(cad, origen, 'paridad');
    expect(run.result).toBe('not_executed');
    expect(run.toolError).toBeNull();
    expect(run.notExecutedReason).toContain('SAMPLE: no se pudo comprobar.');
    expect(run.coverage.notChecked).toContain(run.notExecutedReason);
    expect(run.revisionLabel).toBe('Raspberry · cm4io · DRC con paridad');
    expect(llamadas.some((a) => a[0] === 'pcb')).toBe(false);
  });

  it('ERC no pasa por la guarda de reglas del PCB', async () => {
    const { correrMotorProducto } = await import('./motor');
    await correrMotorProducto(cad, { ...origen, construccion: undefined } as unknown as typeof origen, 'erc');
    expect(verificar).not.toHaveBeenCalled();
  });
});

describe('etiqueta de la corrida', () => {
  it('nombra la construcción en vez del identificador', async () => {
    const { etiquetaCorrida } = await import('./motor');
    expect(etiquetaCorrida({ construccion: { tipo: 'producto', descripcion: 'SAMPLE' } }, 'drc')).toBe('SAMPLE · proyecto completo');
    expect(etiquetaCorrida({ construccion: { tipo: 'referencia', fuente: 'cm5io' } }, 'erc')).toBe('Raspberry · cm5io · ERC');
    expect(etiquetaCorrida({}, 'drc')).toBe('Producto · proyecto completo');
  });
});
