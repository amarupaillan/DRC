import { afterEach, describe, expect, it, vi } from 'vitest';
import { PeticionDiseno } from '@/huecos/contexto/diseno';
import type { Lanzador } from '../claude';
import { DecisionCiclo } from '@/huecos/contexto/ciclo-producto';
import { decidirReparacionProducto, estadoModeloDiseno, etiquetaModeloDiseno, proveedorDiseno, usarLanzadorClaudeDiseno } from './modelo';

const ENV = { ...process.env };
afterEach(() => { process.env = { ...ENV }; usarLanzadorClaudeDiseno(null); });

const decision = { accion: 'detener', propuestaId: null, propuestaHash: null, motivo: 'Falta evidencia.', fuentes: ['motores'] };
const salidaCli = (cuerpo: unknown) => JSON.stringify({ type: 'result', subtype: 'success', is_error: false, structured_output: cuerpo, modelUsage: { 'claude-sonnet-5-5': {} } });

describe('proveedor del planificador de diseño', () => {
  it('por defecto es VibeProxy y no cambia de proveedor sin configuración explícita', () => {
    expect(proveedorDiseno({})).toBe('vibeproxy');
    expect(proveedorDiseno({ PCBQA_DISENO_PROVEEDOR: 'otro' })).toBe('vibeproxy');
    expect(etiquetaModeloDiseno({})).toBe('VibeProxy · gpt-6.1-sol · high');
  });

  it('con PCBQA_DISENO_PROVEEDOR=claude usa Claude Code y lo rotula', () => {
    expect(proveedorDiseno({ PCBQA_DISENO_PROVEEDOR: 'claude' })).toBe('claude');
    expect(etiquetaModeloDiseno({ PCBQA_DISENO_PROVEEDOR: 'claude' })).toBe('Claude Code local · sonnet · low');
    expect(etiquetaModeloDiseno({ PCBQA_DISENO_PROVEEDOR: 'claude', PCBQA_DISENO_CLAUDE_MODELO: 'opus', PCBQA_DISENO_CLAUDE_ESFUERZO: 'high' })).toBe('Claude Code local · opus · high');
    // Valores fuera de la lista fija vuelven al modelo por defecto: nada del entorno llega libre al CLI.
    expect(etiquetaModeloDiseno({ PCBQA_DISENO_PROVEEDOR: 'claude', PCBQA_DISENO_CLAUDE_MODELO: '--tools x' })).toBe('Claude Code local · sonnet · low');
  });

  it('informa sin conectar si el CLI configurado no existe', async () => {
    process.env.PCBQA_DISENO_PROVEEDOR = 'claude';
    process.env.PCBQA_CLAUDE_BIN = '/ruta/que/no/existe/claude';
    const estado = await estadoModeloDiseno();
    expect(estado.disponible).toBe(false);
    expect(estado.etiqueta).toBe('Claude Code local · sonnet · low');
  });
});

describe('respuesta estructurada con Claude Code', () => {
  const conCli = (lanzar: Lanzador) => {
    process.env.PCBQA_DISENO_PROVEEDOR = 'claude';
    process.env.PCBQA_CLAUDE_BIN = process.execPath; // ejecutable que existe; el lanzador simulado no lo ejecuta
    usarLanzadorClaudeDiseno(lanzar);
  };

  it('envía el paquete por stdin, sin shell ni herramientas, y valida el contrato', async () => {
    const lanzar = vi.fn<Lanzador>(async () => ({ code: 0, stdout: salidaCli(decision), stderr: '', timedOut: false, excedido: false }));
    conCli(lanzar);
    const paquete = { secreto: 'nombre-de-archivo.kicad_pcb' };
    const r = await decidirReparacionProducto(paquete as never);
    expect(DecisionCiclo.parse(r.salida)).toEqual(decision);
    expect(r.registro).toMatchObject({ modelo: 'claude-sonnet-5-5', proveedor: 'claude-code' });
    const [, args, opciones] = lanzar.mock.calls[0];
    expect(args).toEqual(expect.arrayContaining(['-p', '--tools', '', '--no-session-persistence', '--model', 'sonnet']));
    expect(args).not.toContain('--permission-prompts');
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('dontAsk');
    expect(args.join(' ')).not.toContain('nombre-de-archivo');
    expect(opciones.input).toContain('nombre-de-archivo');
    expect(Object.keys(opciones.env).sort()).toEqual(['CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', 'DISABLE_AUTOUPDATER', 'HOME', 'LOGNAME', 'PATH', 'USER']);
  });

  it('rechaza una salida que no cumple el contrato', async () => {
    conCli(async () => ({ code: 0, stdout: salidaCli({ accion: 'aprobar_placa' }), stderr: '', timedOut: false, excedido: false }));
    await expect(decidirReparacionProducto({} as never)).rejects.toThrow();
  });

  it('informa el corte por tiempo sin usar un sustituto', async () => {
    conCli(async () => ({ code: null, stdout: '', stderr: '', timedOut: true, excedido: false }));
    await expect(decidirReparacionProducto({} as never)).rejects.toThrow(/no respondió a tiempo/);
  });
});

describe('petición de un solo prompt', () => {
  it('exige la idea y una autorización explícita, sin campos extra', () => {
    expect(PeticionDiseno.parse({ accion: 'crear_desde_prompt', idea: 'Un termómetro USB de 80 x 55 mm', autorizarConstruccion: true }).accion).toBe('crear_desde_prompt');
    expect(() => PeticionDiseno.parse({ accion: 'crear_desde_prompt', idea: 'Un termómetro USB de 80 x 55 mm' })).toThrow();
    expect(() => PeticionDiseno.parse({ accion: 'crear_desde_prompt', idea: 'corta', autorizarConstruccion: true })).toThrow();
    expect(() => PeticionDiseno.parse({ accion: 'crear_desde_prompt', idea: 'Un termómetro USB de 80 x 55 mm', autorizarConstruccion: true, planHash: 'x' })).toThrow();
  });
});
