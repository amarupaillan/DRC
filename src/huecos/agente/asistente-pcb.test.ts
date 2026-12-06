import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { empaquetarAsistentePCB } from '@/huecos/contexto/asistente-pcb';
import { corridaDeLaSonda } from '@/huecos/panel/prueba-datos';
import { consultarAsistentePCB, resolverClaudeAsistente, validarSeleccionAsistente } from './asistente-pcb';
import type { Lanzador, OpcionesLanzar } from './claude';

const placa = readFileSync('pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb', 'utf8');
const seleccion = { estado: 'cobertura_incompleta', hallazgoIds: [], accionId: null, ensayo: 'pcb_drc' };
describe('asistentes de revisión con roles y paquete aislado (datos sintéticos)', () => {
  it('testear no recibe CAD ni operaciones, incluso cuando la placa está disponible', async () => {
    const run = await corridaDeLaSonda(), p = empaquetarAsistentePCB(run, 'testear', 'Revisa conexiones', placa);
    expect(p.propuestas).toEqual([]);
    expect(JSON.stringify(p)).not.toContain('(kicad_pcb');
    expect(p.hallazgos[0].puntero).toBe('/violations/0');
    expect(() => validarSeleccionAsistente(p, { ...seleccion, accionId: 'inventada' })).toThrow(/testeo/);
    expect(() => validarSeleccionAsistente(p, { ...seleccion, hallazgoIds: ['otra_revision'] })).toThrow(/paquete/);
    expect(() => empaquetarAsistentePCB(run, 'testear', 'token=secreto')).toThrow(/credencial/);
    expect(() => empaquetarAsistentePCB(run, 'testear', placa)).toThrow(/sin pegar/);
  });
  it('modificar solo admite operaciones y hallazgos del paquete', async () => {
    const p = empaquetarAsistentePCB(await corridaDeLaSonda(), 'modificar', 'Corregir separación', placa);
    expect(p.propuestas.length).toBeGreaterThan(0);
    const a = p.propuestas[0];
    const r = validarSeleccionAsistente(p, { estado: 'evidencia_motor', hallazgoIds: [a.findingId], accionId: a.id, ensayo: null });
    expect(r.propuesta?.requiresHumanApproval).toBe(true);
    expect(() => validarSeleccionAsistente(p, { ...seleccion, accionId: 'cambiar_reglas' })).toThrow(/fuera/);
    expect(() => validarSeleccionAsistente(p, { ...seleccion, accionId: a.id, estado: 'objetivo_fuera_catalogo' })).toThrow(/fuera/);
    expect(() => validarSeleccionAsistente(p, { ...seleccion, estado: 'sin_hallazgos' })).toThrow(/sí contiene/);
  });
  it('tool_error nunca se convierte en medición o propuesta', async () => {
    const run = await corridaDeLaSonda(); run.result = 'tool_error';
    const p = empaquetarAsistentePCB(run, 'modificar', 'Arreglar placa', placa);
    expect(p.propuestas).toEqual([]);
    expect(() => validarSeleccionAsistente(p, seleccion)).toThrow(/motor/);
    expect(validarSeleccionAsistente(p, { ...seleccion, estado: 'herramienta_fallida' }).estado).toBe('herramienta_fallida');
  });
  it('el modelo recibe solo el paquete por stdin sin herramientas, claves ni sesión persistida', async () => {
    const p = empaquetarAsistentePCB(await corridaDeLaSonda(), 'testear', 'Revisar evidencia');
    let llamada: { args: string[]; o: OpcionesLanzar } | null = null;
    const lanzar: Lanzador = async (_bin, args, o) => { llamada = { args, o }; return { code: 0, stdout: JSON.stringify({ type: 'result', subtype: 'success', structured_output: seleccion }), stderr: '', timedOut: false, excedido: false }; };
    await consultarAsistentePCB(p, { proveedor: 'claude', lanzar, bin: 'MOCK-CLAUDE', cwd: '/tmp', env: { NODE_ENV: 'test', HOME: '/tmp', PCBQA_AGENTE_TOKEN: 'secreto' } });
    const c = llamada! as { args: string[]; o: OpcionesLanzar };
    expect(JSON.parse(c.o.input)).toEqual(p);
    expect(c.args[c.args.indexOf('--tools') + 1]).toBe('');
    expect(c.args).toContain('--no-session-persistence');
    expect(c.args[c.args.indexOf('--permission-mode') + 1]).toBe('dontAsk');
    expect(c.args).not.toContain('--permission-prompts');
    expect(c.args.some((a) => a.includes(p.objetivo))).toBe(false);
    expect(Object.values(c.o.env)).not.toContain('secreto');
  });
  it('un modelo no disponible falla explícitamente sin recomendación determinista sustituta', async () => {
    const p = empaquetarAsistentePCB(await corridaDeLaSonda(), 'testear', 'Revisar evidencia');
    const lanzar: Lanzador = async () => ({ code: 1, stdout: '', stderr: 'no login', timedOut: false, excedido: false });
    await expect(consultarAsistentePCB(p, { proveedor: 'claude', lanzar, bin: 'MOCK-CLAUDE', cwd: '/tmp' })).rejects.toThrow(/No se usó un sustituto/);
  });
  it('encuentra instalación local y conserva una ruta explícita aunque no exista', async () => {
    const env = { NODE_ENV: 'test', HOME: '/Users/prueba' } as NodeJS.ProcessEnv;
    expect(await resolverClaudeAsistente(env, async (p) => p === '/Users/prueba/.local/bin/claude')).toBe('/Users/prueba/.local/bin/claude');
    expect(await resolverClaudeAsistente({ ...env, PCBQA_CLAUDE_BIN: '/ruta/explicitamente/elegida' }, async () => false)).toBe('/ruta/explicitamente/elegida');
    await expect(resolverClaudeAsistente(env, async () => false)).rejects.toThrow(/No se encontró Claude/);
  });
  it('usa por defecto el transporte configurado del diseñador y conserva el registro del modelo', async () => {
    const p = empaquetarAsistentePCB(await corridaDeLaSonda(), 'testear', 'Revisar evidencia');
    const registro = { modelo: 'gpt-6.1-sol', esfuerzo: 'high', proveedor: 'vibeproxy', duracionMs: null, responseId: 'MOCK-RESPUESTA', fecha: 'MOCK-FECHA', usage: { input_tokens: 50 } };
    const r = await consultarAsistentePCB(p, { env: { NODE_ENV: 'test' }, responderConfigurado: async (paquete) => { expect(paquete).toEqual(p); return { salida: { ...seleccion, estado: 'cobertura_incompleta', ensayo: 'pcb_drc' }, registro }; }, lanzar: async () => { throw Error('No debe llamar a Claude.'); } });
    expect(r.registro).toEqual({ ...registro, proveedor: 'diseno' }); expect(r.modelo).toBe('gpt-6.1-sol');
    await expect(consultarAsistentePCB(p, { env: { NODE_ENV: 'test' }, responderConfigurado: async () => { throw Error('Transporte no disponible'); }, lanzar: async () => { throw Error('No debe cambiar de proveedor.'); } })).rejects.toThrow(/No se usó otro proveedor/);
  });
});

