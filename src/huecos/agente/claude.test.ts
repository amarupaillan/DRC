import { describe, expect, it } from 'vitest';
import { armarPaquete, type PaqueteContexto } from '../contexto/paquete';
import { corridaDeEjemplo } from '../panel/prueba-datos';
import {
  CLAUDE_TIMEOUT_MS,
  PROMPT_SISTEMA,
  ErrorClaude,
  argumentosClaude,
  extraerRespuesta,
  lanzarProceso,
  promptUsuario,
  responderConClaude,
  type Lanzador,
  type OpcionesLanzar,
} from './claude';
import { AGENTE_TIMEOUT_MS, modeloFalso } from './modelos';
import { validarRespuesta } from './validar';

async function paquete(): Promise<PaqueteContexto> {
  const run = await corridaDeEjemplo();
  const r = armarPaquete(run, run.findings[0], { tipoPlaca: 'otra', fabricante: '', notas: 'Placa de prueba.' });
  if (!r.ok) throw new Error(r.motivo);
  return r.paquete;
}

/** Lo que el modelo escribiría si sigue las reglas: la parte del modelo falso, sin el campo `modelo`. */
async function cuerpoBueno(p: PaqueteContexto) {
  const { modelo: _modelo, ...resto } = (await modeloFalso.responder(p)) as Record<string, unknown>;
  void _modelo;
  return resto;
}

const envoltorio = (extra: Record<string, unknown>) =>
  JSON.stringify({ type: 'result', subtype: 'success', is_error: false, num_turns: 2, ...extra });

/** Lanzador simulado: guarda la llamada y devuelve lo que se le indique. */
function simulado(stdout: string, extra: Partial<Awaited<ReturnType<Lanzador>>> = {}) {
  const llamadas: { bin: string; args: string[]; o: OpcionesLanzar }[] = [];
  const lanzar: Lanzador = async (bin, args, o) => {
    llamadas.push({ bin, args, o });
    return { code: 0, stdout, stderr: '', timedOut: false, excedido: false, ...extra };
  };
  return { lanzar, llamadas };
}

const ENV_SERVIDOR = {
  HOME: '/Users/prueba',
  USER: 'prueba',
  PATH: '/x/bin',
  PCBQA_AGENTE_TOKEN: 'no-debe-pasar',
  ANTHROPIC_API_KEY: 'no-debe-pasar',
  CLAUDECODE: '1',
} as unknown as NodeJS.ProcessEnv;

describe('hueco 6 · CLI de Claude: lanzamiento', () => {
  it('lanza con argumentos fijos, sin herramientas ni MCP, y el paquete solo por stdin', async () => {
    const p = await paquete();
    const { lanzar, llamadas } = simulado(envoltorio({ structured_output: await cuerpoBueno(p) }));
    await responderConClaude(p, { lanzar, env: ENV_SERVIDOR, cwd: '/tmp/x' });

    expect(llamadas).toHaveLength(1);
    const { bin, args, o } = llamadas[0];
    expect(bin).toBe('/opt/homebrew/bin/claude');
    expect(args).toEqual(argumentosClaude());
    const valor = (flag: string) => args[args.indexOf(flag) + 1];
    expect(args).toContain('-p');
    expect(valor('--output-format')).toBe('json');
    expect(valor('--tools')).toBe('');
    expect(valor('--permission-mode')).toBe('dontAsk');
    expect(args).not.toContain('--permission-prompts');
    expect(valor('--model')).toBe('sonnet');
    expect(args).toEqual(expect.arrayContaining(['--strict-mcp-config', '--no-session-persistence', '--safe-mode', '--disable-slash-commands']));
    expect(args).not.toContain('--mcp-config');
    expect(args.some((a) => /dangerously|bypassPermissions/.test(a))).toBe(false);
    const esquema = JSON.parse(valor('--json-schema'));
    expect(esquema.properties.propuesta.properties.requiresHumanApproval.const).toBe(true);
    expect(esquema.additionalProperties).toBe(false);

    // Nada del paquete en la línea de comandos; todo va por stdin.
    for (const dato of [p.hallazgo.message, p.hallazgo.evidence.jsonPointer, p.persona.notas, p.origen.runId]) {
      expect(args.some((a) => a.includes(dato))).toBe(false);
      expect(o.input).toContain(dato);
    }

    // Entorno mínimo: sin credenciales ni variables del servidor.
    expect(Object.keys(o.env).sort()).toEqual(['CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', 'DISABLE_AUTOUPDATER', 'HOME', 'LOGNAME', 'PATH', 'USER']);
    expect(o.env.HOME).toBe('/Users/prueba');
    expect(o.env.USER).toBe('prueba');
    expect(Object.values(o.env)).not.toContain('no-debe-pasar');
    expect(o.timeoutMs).toBe(CLAUDE_TIMEOUT_MS);
    expect(o.timeoutMs).toBeLessThan(AGENTE_TIMEOUT_MS);
    expect(o.maxBytes).toBeGreaterThan(0);
    expect(o.cwd).toBe('/tmp/x');
  });

  it('respeta PCBQA_CLAUDE_BIN', async () => {
    const p = await paquete();
    const { lanzar, llamadas } = simulado(envoltorio({ structured_output: await cuerpoBueno(p) }));
    await responderConClaude(p, { lanzar, env: { ...ENV_SERVIDOR, PCBQA_CLAUDE_BIN: '/opt/otro/claude' } as NodeJS.ProcessEnv, cwd: '/tmp/x' });
    expect(llamadas[0].bin).toBe('/opt/otro/claude');
  });

  it('el lanzador real no usa shell: un argumento con $(…) llega literal', async () => {
    const r = await lanzarProceso(process.execPath, ['-e', 'process.stdout.write(process.argv[1] + "|" + require("fs").readFileSync(0, "utf8"))', '$(echo hola); `id`'], {
      input: 'entrada', env: {}, cwd: process.cwd(), timeoutMs: 10_000, maxBytes: 1024,
    });
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('$(echo hola); `id`|entrada');
  });

  it('el lanzador real corta por tiempo y por salida', async () => {
    const lento = await lanzarProceso(process.execPath, ['-e', 'setTimeout(() => {}, 30_000)'], {
      input: '', env: {}, cwd: process.cwd(), timeoutMs: 200, maxBytes: 1024,
    });
    expect(lento.timedOut).toBe(true);
    const verborreico = await lanzarProceso(process.execPath, ['-e', 'setInterval(() => process.stdout.write("x".repeat(4096)), 1)'], {
      input: '', env: {}, cwd: process.cwd(), timeoutMs: 10_000, maxBytes: 8192,
    });
    expect(verborreico.excedido).toBe(true);
    expect(Buffer.byteLength(verborreico.stdout)).toBeLessThanOrEqual(8192);
  });
});

describe('hueco 6 · CLI de Claude: respuesta', () => {
  it('una biblioteca ausente permite recuperar evidencia sin exigir una edición CAD ni cambiar el contrato', async () => {
    const original = await paquete();
    const p: PaqueteContexto = { ...original, hallazgo: { ...original.hallazgo, ruleCode: 'lib_footprint_issues', severity: 'warning', engineSeverity: 'warning', message: 'El motor no encontró la biblioteca de origen.' } };
    expect(PROMPT_SISTEMA).toContain('recuperar bibliotecas');
    expect(PROMPT_SISTEMA).toContain('sólo propone editar el diseño si la evidencia lo justifica');
    expect(PROMPT_SISTEMA).not.toContain('la propuesta cambia el diseño');
    expect(PROMPT_SISTEMA).not.toContain('el cambio de diseño concreto');
    expect(promptUsuario(p)).not.toContain('propone un cambio de diseño');
    const cuerpo = {
      cita: { ruleCode: p.hallazgo.ruleCode, message: p.hallazgo.message, jsonPointer: p.hallazgo.evidence.jsonPointer },
      explicacion: 'El motor informa que falta la biblioteca de origen. No se comprobó la correspondencia con esa referencia.',
      propuesta: { texto: 'Recuperar la biblioteca de origen y repetir la comprobación para contrastar la huella.', requiresHumanApproval: true },
    };
    const { lanzar } = simulado(envoltorio({ structured_output: cuerpo }));
    const respuesta = await responderConClaude(p, { lanzar, env: ENV_SERVIDOR, cwd: '/tmp/x' });
    expect(validarRespuesta(p, respuesta)).toMatchObject({ estado: 'aceptada', motivos: [] });
    expect(validarRespuesta(p, { ...respuesta, propuesta: { ...cuerpo.propuesta, requiresHumanApproval: false } }).estado).toBe('rechazada');
  });

  it('toma structured_output, identifica el modelo real y pasa la validación', async () => {
    const p = await paquete();
    const { lanzar } = simulado(envoltorio({ structured_output: await cuerpoBueno(p), modelUsage: { 'claude-sonnet-5-5': {} } }));
    const r = await responderConClaude(p, { lanzar, env: ENV_SERVIDOR, cwd: '/tmp/x' });
    expect(r.modelo).toBe('claude-cli:claude-sonnet-5-5');
    expect(String(r.modelo).startsWith('falso')).toBe(false);
    expect(Object.keys(r).sort()).toEqual(['cita', 'explicacion', 'modelo', 'propuesta']);
    const v = validarRespuesta(p, r);
    expect(v.motivos).toEqual([]);
    expect(v.estado).toBe('aceptada');
  });

  it('sin structured_output, lee el JSON del texto (también dentro de ```json)', async () => {
    const p = await paquete();
    const cuerpo = await cuerpoBueno(p);
    for (const result of [JSON.stringify(cuerpo), `Aquí va:\n\`\`\`json\n${JSON.stringify(cuerpo)}\n\`\`\``]) {
      const { lanzar } = simulado(envoltorio({ result }));
      const r = await responderConClaude(p, { lanzar, env: ENV_SERVIDOR, cwd: '/tmp/x' });
      expect(r.modelo).toBe('claude-cli:sonnet');
      expect(validarRespuesta(p, r).estado).toBe('aceptada');
    }
  });

  it('el modelo no puede elegir su nombre: el campo modelo lo pone el adaptador', async () => {
    const p = await paquete();
    const { lanzar } = simulado(envoltorio({ structured_output: { ...(await cuerpoBueno(p)), modelo: 'falso' } }));
    const r = await responderConClaude(p, { lanzar, env: ENV_SERVIDOR, cwd: '/tmp/x' });
    expect(r.modelo).toBe('claude-cli:sonnet');
  });

  it('una respuesta que rompe las reglas llega tal cual y la rechaza el validador', async () => {
    const p = await paquete();
    const mala = { ...(await cuerpoBueno(p)), propuesta: { texto: 'Relajar la regla de separación.', requiresHumanApproval: false } };
    const { lanzar } = simulado(envoltorio({ structured_output: mala }));
    const v = validarRespuesta(p, await responderConClaude(p, { lanzar, env: ENV_SERVIDOR, cwd: '/tmp/x' }));
    expect(v.estado).toBe('rechazada');
    expect(v.motivos.join(' ')).toMatch(/RU-22/);
    expect(v.motivos.join(' ')).toMatch(/relajar/);
  });

  it('acepta un único resultado en un array de eventos y rechaza resultados ambiguos', () => {
    const resultado = { type: 'result', subtype: 'success', is_error: false, structured_output: { estado: 'disponible' }, modelUsage: { 'claude-sonnet-5': {} } };
    expect(extraerRespuesta(JSON.stringify([{ type: 'system', subtype: 'init' }, resultado]))).toEqual({ cuerpo: { estado: 'disponible' }, modeloReal: 'claude-sonnet-5' });
    expect(() => extraerRespuesta(JSON.stringify([resultado, resultado]))).toThrow(/único resultado/);
    expect(() => extraerRespuesta(JSON.stringify([{ type: 'system' }]))).toThrow(/único resultado/);
  });

  it('extraerRespuesta rechaza salidas que no son un resultado JSON', () => {
    const casos: [string, string][] = [
      ['', 'respuesta'],
      ['esto no es json', 'respuesta'],
      [JSON.stringify({ type: 'system' }), 'respuesta'],
      [envoltorio({ is_error: true, result: 'Not logged in · Please run /login' }), 'proceso'],
      [envoltorio({ subtype: 'error_max_turns' }), 'proceso'],
      [envoltorio({ result: 'No puedo responder eso.' }), 'respuesta'],
    ];
    for (const [stdout, tipo] of casos) {
      let e: unknown;
      try {
        extraerRespuesta(stdout);
      } catch (err) {
        e = err;
      }
      expect(e, stdout).toBeInstanceOf(ErrorClaude);
      expect((e as ErrorClaude).tipo, stdout).toBe(tipo);
    }
  });

  it('timeout, salida excesiva, código de salida y fallo al lanzar son errores con su tipo', async () => {
    const p = await paquete();
    const casos: [Lanzador, string, RegExp][] = [
      [simulado('', { timedOut: true, code: null }).lanzar, 'timeout', /no respondió en \d+ ms/],
      [simulado('x', { excedido: true, code: null }).lanzar, 'salida', /superó/],
      [simulado('', { code: 1, stderr: 'boom' }).lanzar, 'proceso', /código 1: boom/],
      [simulado(envoltorio({ is_error: true, result: 'Not logged in' }), { code: 1 }).lanzar, 'proceso', /Not logged in/],
      [async () => { throw new Error('spawn ENOENT'); }, 'proceso', /ENOENT/],
    ];
    for (const [lanzar, tipo, mensaje] of casos) {
      const e = await responderConClaude(p, { lanzar, env: ENV_SERVIDOR, cwd: '/tmp/x' }).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ErrorClaude);
      expect((e as ErrorClaude).tipo).toBe(tipo);
      expect((e as ErrorClaude).message).toMatch(mensaje);
    }
  });
});
