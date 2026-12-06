/**
 * Agente del chat de la revisión, con una sesión persistente del CLI de Claude por proyecto.
 * Cada mensaje:
 * - invoca activamente la skill del proyecto `/knowledge-drc` (el CLI la carga desde .claude/skills);
 * - retoma la sesión del proyecto (`--resume`), así el agente recuerda la conversación;
 * - recibe SOLO el paquete del hueco 5 (`armarContextoChat`), nunca la placa ni archivos que elija el navegador;
 * - puede leer el repo con Read, Grep y Glob, sin escribir ni ejecutar nada;
 * - solo PROPONE cambios del catálogo de Manos. Una persona los aprueba y se aplican en una copia.
 * El avance (skill invocada, archivos leídos) se emite en vivo para que el panel lo muestre.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import type { PcbQaRun } from '@/contracts/pcbqa';
import type { AccionPropuesta, ContextoChat } from '@/huecos/contexto/chat';
import { CLAUDE_BIN_POR_DEFECTO, ErrorClaude, entornoClaude } from './claude';
import { registrarMensaje, sesionPara, type Sesion } from './sesiones';

export const CHAT_MODELO = 'sonnet';
export const CHAT_TIMEOUT_MS = 110_000;
const CHAT_MAX_SALIDA = 512 * 1024;
const RAIZ = () => /* turbopackIgnore: true */ process.cwd();

export const ESQUEMA_CHAT = {
  type: 'object',
  additionalProperties: false,
  required: ['respuesta', 'acciones', 'fuentes'],
  properties: {
    respuesta: { type: 'string', description: 'Respuesta en español, breve y concreta.' },
    fuentes: { type: 'array', items: { type: 'string' }, description: 'IDs de fichas, rutas de knowledge/ o findingId en que se apoya.' },
    acciones: {
      type: 'array', maxItems: 3,
      items: {
        type: 'object', additionalProperties: false, required: ['tipo', 'motivo'],
        properties: {
          tipo: { type: 'string', enum: ['recortar_contorno', 'mover_pista', 'ancho_pista', 'mover_huella', 'quitar_huella'] },
          motivo: { type: 'string' },
          margenMm: { type: 'number' }, uuid: { type: 'string' }, referencia: { type: 'string' },
          dxMm: { type: 'number' }, dyMm: { type: 'number' }, anchoMm: { type: 'number' },
        },
      },
    },
  },
} as const;

/** Reglas del chat. Se agregan al prompt del CLI; la skill knowledge-drc se invoca aparte, en cada mensaje. */
export const REGLAS_CHAT = [
  'Eres el agente del chat de DRC, dentro del panel de revisión de placas KiCad. Respondes en español.',
  'Cada mensaje llega con /knowledge-drc: aplica esa skill y abre con Read, Grep y Glob lo que indique (knowledge/, .agents/skills/, docs/pcbqa/). No puedes ejecutar comandos ni escribir archivos.',
  'Reglas que no se negocian:',
  '1. Usa los datos del CONTEXTO de cada mensaje y lo que leas del repo. No inventes cifras, coordenadas, referencias, redes ni uuids: cópialos tal cual. El CONTEXTO más reciente manda sobre lo que recuerdes de mensajes anteriores.',
  '2. El motor (kicad-cli) decide el resultado. Nunca digas que la placa pasa, cumple o funciona; un DRC no valida el funcionamiento eléctrico ni la integridad de señal.',
  '3. Nunca propongas relajar, excluir, ignorar ni cambiar una regla, una clase de red ni el archivo de reglas.',
  '4. Para cambiar la placa solo puedes PROPONER acciones del catálogo del CONTEXTO, con uuids o referencias que aparezcan en él. Una persona las aprueba y se aplican en una copia; el original no cambia. Explica en «motivo» qué hallazgo resuelve y qué podría empeorar.',
  '5. Si el pedido necesita algo fuera del catálogo (re-rutear, cambiar componentes, mover muchas piezas), dilo, explica qué haría falta según la skill y no propongas acciones a medias.',
  '6. Para simplificar la placa completa sigue la skill aplicar-algoritmo-drc: ayuda a fijar qué debe sobrevivir (rol, riesgoDeQuitar y redes de huellas) y envía a la persona a la hoja «Simplificar», que quita piezas por generaciones con el DRC como juez. Una pieza suelta se puede proponer con quitar_huella. Nunca digas que la versión simplificada funciona: el DRC no mide la función.',
  '7. Cita en «fuentes» los IDs de fichas, las rutas que leíste o los findingId usados.',
  'Responde con el objeto JSON del esquema. «respuesta» en pocas frases (máximo unas 150 palabras), sin repetir el contexto.',
].join('\n');

export interface RespuestaChat {
  texto: string; fuentes: string[]; acciones: AccionPropuesta[]; descartadas: string[]; modelo: string; ms: number;
  sesion: { id: string; nueva: boolean; mensajes: number }; skill: { nombre: 'knowledge-drc'; invocada: boolean }; pasos: string[];
}

/** Texto de avance legible para una herramienta que usó el agente. */
export function describirPaso(nombre: string, entrada: Record<string, unknown>): string {
  const ruta = (v: unknown) => (typeof v === 'string' ? (path.relative(RAIZ(), v) || v).split(path.sep).join('/') : '');
  if (nombre === 'Read') return `Leyendo ${ruta(entrada.file_path)}`;
  if (nombre === 'Grep') return `Buscando «${String(entrada.pattern ?? '').slice(0, 40)}»${entrada.path ? ` en ${ruta(entrada.path)}` : ''}`;
  if (nombre === 'Glob') return `Listando ${String(entrada.pattern ?? '')}`;
  if (nombre === 'StructuredOutput') return 'Escribiendo la respuesta';
  return `Usando ${nombre}`;
}

export type Lineas = (bin: string, args: string[], input: string, alLinea: (l: string) => void) => Promise<{ code: number | null; timedOut: boolean; excedido: boolean; stderr: string }>;

/** Lanza el CLI sin shell y entrega su salida línea por línea (stream-json), con tope de tiempo y de salida. */
export const lanzarPorLineas: Lineas = (bin, args, input, alLinea) => new Promise((resolve, reject) => {
  const hijo = spawn(bin, args, { shell: false, cwd: RAIZ(), env: entornoClaude() as NodeJS.ProcessEnv, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let resto = '', bytes = 0, timedOut = false, excedido = false, stderr = '';
  let matar: NodeJS.Timeout | undefined;
  const cortar = () => { hijo.kill('SIGTERM'); matar = setTimeout(() => hijo.kill('SIGKILL'), 2_000); };
  const reloj = setTimeout(() => { timedOut = true; cortar(); }, CHAT_TIMEOUT_MS);
  hijo.stdout.on('data', (b: Buffer) => {
    bytes += b.length;
    if (bytes > CHAT_MAX_SALIDA) { if (!excedido) { excedido = true; cortar(); } return; }
    resto += b.toString('utf8');
    let i;
    while ((i = resto.indexOf('\n')) >= 0) { const l = resto.slice(0, i).trim(); resto = resto.slice(i + 1); if (l) alLinea(l); }
  });
  hijo.stderr.on('data', (b: Buffer) => { if (stderr.length < 4000) stderr += b.toString('utf8'); });
  hijo.stdin.on('error', () => {});
  hijo.on('error', (e) => { clearTimeout(reloj); clearTimeout(matar); reject(e); });
  hijo.on('close', (code) => { clearTimeout(reloj); clearTimeout(matar); if (resto.trim()) alLinea(resto.trim()); resolve({ code, timedOut, excedido, stderr }); });
  hijo.stdin.end(input, 'utf8');
});

export function argumentosChat(s: Sesion, nueva: boolean): string[] {
  return [
    '-p', '--output-format', 'stream-json', '--verbose',
    '--json-schema', JSON.stringify(ESQUEMA_CHAT),
    '--model', CHAT_MODELO, '--effort', 'low',
    '--append-system-prompt', REGLAS_CHAT,
    '--tools', 'Read,Grep,Glob',
    '--setting-sources', 'project',
    '--strict-mcp-config',
    '--permission-mode', 'dontAsk',
    ...(nueva ? ['--session-id', s.sessionId] : ['--resume', s.sessionId]),
  ];
}

export interface MensajeHistorial { rol: 'persona' | 'agente'; texto: string }
export interface PeticionChat { mensaje: string; historial: MensajeHistorial[]; adjuntos: string[]; seleccionado: string | null }

/**
 * `contexto`: el paquete del hueco 5. `validar`: comprueba las acciones que propone el agente contra el
 * paquete y la placa (lo hace el servidor, no el agente).
 */
export async function responderChat(
  run: Pick<PcbQaRun, 'projectId'>, contexto: ContextoChat | Record<string, unknown>, p: PeticionChat,
  validar: (crudas: unknown) => { acciones: AccionPropuesta[]; descartadas: string[] },
  o: { lanzar?: Lineas; bin?: string; alPaso?: (texto: string) => void } = {},
): Promise<RespuestaChat> {
  const t0 = Date.now();
  const lanzar = o.lanzar ?? lanzarPorLineas;
  const bin = o.bin ?? process.env.PCBQA_CLAUDE_BIN ?? CLAUDE_BIN_POR_DEFECTO;
  const pasos: string[] = [];
  const paso = (t: string) => { pasos.push(t); o.alPaso?.(t); };
  let { sesion, nueva } = await sesionPara(run.projectId);

  const mensaje = (conHistorial: boolean) => [
    '/knowledge-drc',
    'CONTEXTO (revisión activa, armado por el servidor):',
    JSON.stringify(contexto),
    ...(conHistorial && p.historial.length ? ['', 'CONVERSACIÓN PREVIA (la sesión anterior se perdió):', ...p.historial.slice(-8).map((m) => `${m.rol === 'persona' ? 'Persona' : 'Agente'}: ${m.texto.slice(0, 1200)}`)] : []),
    '',
    `MENSAJE DE LA PERSONA: ${p.mensaje.slice(0, 2000)}`,
  ].join('\n');

  const intentar = async (conHistorial: boolean) => {
    let resultado: Record<string, unknown> | null = null, skill = false, modeloReal: string | null = null;
    paso(nueva ? 'Abriendo una sesión nueva del agente' : `Retomando la sesión ${sesion.sessionId.slice(0, 8)}`);
    const r = await lanzar(bin, argumentosChat(sesion, nueva), mensaje(conHistorial), (l) => {
      let e: Record<string, unknown>;
      try { e = JSON.parse(l) as Record<string, unknown>; } catch { return; }
      if (e.type === 'system' && e.subtype === 'init') {
        skill = Array.isArray(e.slash_commands) && (e.slash_commands as unknown[]).includes('knowledge-drc');
        paso(skill ? 'Invocando la skill knowledge-drc' : 'La skill knowledge-drc no está disponible en el proyecto');
      } else if (e.type === 'assistant') {
        const msg = e.message as { content?: { type?: string; name?: string; input?: Record<string, unknown> }[]; model?: string } | undefined;
        if (msg?.model) modeloReal = msg.model;
        for (const c of msg?.content ?? []) if (c.type === 'tool_use' && c.name) paso(describirPaso(c.name, c.input ?? {}));
      } else if (e.type === 'result') resultado = e;
    });
    return { r, resultado: resultado as Record<string, unknown> | null, skill, modeloReal: modeloReal as string | null };
  };

  let x = await intentar(false);
  // La sesión guardada ya no existe en el CLI: se abre otra y se le pasa el historial del panel.
  if (!nueva && (x.r.code !== 0 || !x.resultado) && /No conversation found|session/i.test(x.r.stderr)) {
    sesion = (await sesionPara('__nueva__')).sesion; nueva = true;
    x = await intentar(true);
  }
  const { r, resultado, skill, modeloReal } = x;
  if (r.timedOut) throw new ErrorClaude('timeout', `El agente no respondió en ${CHAT_TIMEOUT_MS / 1000} s.`);
  if (r.excedido) throw new ErrorClaude('salida', 'La respuesta del agente superó el tope de salida.');
  if (!resultado) throw new ErrorClaude('proceso', `El CLI de Claude terminó sin resultado (código ${r.code}). ${r.stderr.slice(0, 300)}`.trim());
  if (resultado.is_error === true || resultado.subtype !== 'success') throw new ErrorClaude('proceso', `El agente terminó con error: ${String(resultado.result ?? resultado.subtype).slice(0, 300)}`);
  if (!skill) throw new ErrorClaude('respuesta', 'La skill knowledge-drc no se cargó: revisa .claude/skills/knowledge-drc en el proyecto.');
  const cuerpo = (resultado.structured_output && typeof resultado.structured_output === 'object' ? resultado.structured_output : null) as Record<string, unknown> | null;
  const texto = typeof cuerpo?.respuesta === 'string' ? cuerpo.respuesta : '';
  if (!texto) throw new ErrorClaude('respuesta', 'El agente no devolvió una respuesta legible.');
  const { acciones, descartadas } = validar(cuerpo?.acciones);
  const guardada = await registrarMensaje(run.projectId, sesion);
  return {
    texto, acciones, descartadas, pasos,
    fuentes: Array.isArray(cuerpo?.fuentes) ? (cuerpo!.fuentes as unknown[]).filter((f): f is string => typeof f === 'string').slice(0, 12) : [],
    modelo: `claude-cli:${modeloReal ?? CHAT_MODELO}`,
    ms: Date.now() - t0,
    sesion: { id: guardada.sessionId, nueva, mensajes: guardada.mensajes },
    skill: { nombre: 'knowledge-drc', invocada: skill },
  };
}
