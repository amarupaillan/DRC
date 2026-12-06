import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { PcbQaRun } from '@/contracts/pcbqa';
import { armarContextoChat } from '@/huecos/contexto/chat';
import { argumentosChat, describirPaso, responderChat, type Lineas } from './chat';

const RAIZ = process.cwd();
const placa = readFileSync(path.join(RAIZ, 'pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb'), 'utf8');
const run = PcbQaRun.parse({ ...JSON.parse(readFileSync(path.join(RAIZ, 'pcbqa/examples/run-a-findings.json'), 'utf8')), isSampleData: false });
const ctx = armarContextoChat(run, placa, null, { adjuntos: [], seleccionado: null });
const sinAcciones = () => ({ acciones: [], descartadas: [] });
const sesion = { sessionId: '11111111-2222-4333-8444-555555555555', creada: '', mensajes: 0, ultimo: '' };

beforeEach(() => { process.env.PCBQA_STATE_DIR = mkdtempSync(path.join(tmpdir(), 'chat-')); });

describe('argumentosChat', () => {
  it('solo lee, sin MCP, con la configuración del proyecto y salida en vivo', () => {
    const a = argumentosChat(sesion, true);
    expect(a[a.indexOf('--tools') + 1]).toBe('Read,Grep,Glob');
    expect(a).toContain('--strict-mcp-config');
    expect(a[a.indexOf('--setting-sources') + 1]).toBe('project');
    expect(a[a.indexOf('--output-format') + 1]).toBe('stream-json');
    expect(a).not.toContain('--disable-slash-commands');
  });
  it('sesión nueva con --session-id; las siguientes con --resume', () => {
    expect(argumentosChat(sesion, true)).toEqual(expect.arrayContaining(['--session-id', sesion.sessionId]));
    expect(argumentosChat(sesion, false)).toEqual(expect.arrayContaining(['--resume', sesion.sessionId]));
    expect(argumentosChat(sesion, false)).not.toContain('--session-id');
  });
});

describe('responderChat con un CLI simulado', () => {
  const flujo = (resultado: unknown, slash = ['knowledge-drc']) => [
    { type: 'system', subtype: 'init', slash_commands: slash },
    { type: 'assistant', message: { model: 'claude-sonnet-5-5', content: [{ type: 'tool_use', name: 'Read', input: { file_path: path.join(RAIZ, 'knowledge/tests/catalog.json') } }] } },
    { type: 'result', subtype: 'success', is_error: false, structured_output: resultado },
  ].map((e) => JSON.stringify(e));

  it('cada mensaje empieza con /knowledge-drc, emite pasos y guarda la sesión', async () => {
    let entrada = '';
    const lanzar: Lineas = async (_b, _a, input, alLinea) => { entrada = input; flujo({ respuesta: 'Mueve SIG_B.', fuentes: ['PCB-GAP-001'], acciones: [] }).forEach(alLinea); return { code: 0, timedOut: false, excedido: false, stderr: '' }; };
    const pasos: string[] = [];
    const r = await responderChat(run, ctx, { mensaje: 'hola', historial: [], adjuntos: [], seleccionado: null }, sinAcciones, { lanzar, alPaso: (t) => pasos.push(t) });
    expect(entrada.startsWith('/knowledge-drc\n')).toBe(true);
    expect(pasos).toEqual(['Abriendo una sesión nueva del agente', 'Invocando la skill knowledge-drc', 'Leyendo knowledge/tests/catalog.json']);
    expect(r.skill.invocada).toBe(true);
    expect(r.sesion.nueva).toBe(true);
    const r2 = await responderChat(run, ctx, { mensaje: 'y ahora?', historial: [], adjuntos: [], seleccionado: null }, sinAcciones, { lanzar });
    expect(r2.sesion).toMatchObject({ id: r.sesion.id, nueva: false, mensajes: 2 });
  });

  it('si la skill no se carga, no responde como si la hubiera usado', async () => {
    const lanzar: Lineas = async (_b, _a, _i, alLinea) => { flujo({ respuesta: 'x', fuentes: [], acciones: [] }, []).forEach(alLinea); return { code: 0, timedOut: false, excedido: false, stderr: '' }; };
    await expect(responderChat(run, ctx, { mensaje: 'hola', historial: [], adjuntos: [], seleccionado: null }, sinAcciones, { lanzar })).rejects.toThrow(/knowledge-drc/);
  });
});

describe('describirPaso', () => {
  it('muestra rutas relativas al repo', () => {
    expect(describirPaso('Grep', { pattern: 'clearance', path: path.join(RAIZ, 'knowledge') })).toBe('Buscando «clearance» en knowledge');
  });
});
