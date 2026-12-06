/**
 * POST /api/agente/claude  (cuerpo: el paquete del hueco 5)  →  { modelo, cita, explicacion, propuesta }
 *
 * Servicio local del agente con el CLI de Claude Code. Es lo que llama `modeloServicio` cuando
 * `PCBQA_AGENTE_URL` apunta aquí. Solo atiende peticiones de esta máquina. No valida la respuesta
 * del modelo: eso lo hace `/api/agente` con `validarRespuesta` antes de mostrarla.
 */
import { timingSafeEqual } from 'node:crypto';
import { ErrorClaude, responderConClaude } from '@/huecos/agente/claude';
import { validarPaquete } from '@/huecos/contexto/paquete';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_CUERPO = 64 * 1024;
const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const IP_LOCAL = /^(?:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|::1|::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3})$/;

const error = (mensaje: string, status: number) => Response.json({ error: mensaje }, { status });

function hostLocal(valor: string | null): boolean {
  if (!valor) return false;
  const host = valor.trim().toLowerCase().replace(/:\d+$/, '');
  return HOSTS_LOCALES.has(host);
}

/** Motivo por el que la petición no viene de esta máquina, o null si viene de aquí. */
function noEsLocal(request: Request): string | null {
  const h = request.headers;
  if (!hostLocal(h.get('host'))) return 'Host que no es local';
  // Next completa x-forwarded-for con la IP del socket cuando el cliente no lo manda.
  const ips = (h.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (ips.some((ip) => !IP_LOCAL.test(ip))) return 'IP de origen que no es local';
  if (h.get('x-real-ip') && !IP_LOCAL.test(h.get('x-real-ip')!.trim())) return 'IP de origen que no es local';
  // Una página web abierta en el navegador manda Origin: solo se acepta si también es local.
  const origen = h.get('origin');
  if (origen) {
    try {
      if (!hostLocal(new URL(origen).host)) return 'Origin que no es local';
    } catch {
      return 'Origin inválido';
    }
  }
  return null;
}

/** Si el servidor define PCBQA_AGENTE_TOKEN, `modeloServicio` lo manda como Bearer y aquí se exige. */
function tokenValido(request: Request): boolean {
  const esperado = process.env.PCBQA_AGENTE_TOKEN?.trim();
  if (!esperado) return true;
  const llega = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]?.trim() ?? '';
  const a = Buffer.from(llega, 'utf8');
  const b = Buffer.from(esperado, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const motivo = noEsLocal(request);
  if (motivo) return error(`Este servicio solo atiende peticiones de esta máquina (${motivo}).`, 403);
  if (!tokenValido(request)) return error('Falta el token del servicio o no coincide.', 403);
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return error('El cuerpo debe ser application/json.', 415);

  const cuerpo = await request.text();
  if (Buffer.byteLength(cuerpo, 'utf8') > MAX_CUERPO) return error(`El cuerpo supera ${MAX_CUERPO} bytes.`, 413);
  let datos: unknown;
  try {
    datos = JSON.parse(cuerpo);
  } catch {
    return error('El cuerpo no es JSON.', 400);
  }
  const paquete = validarPaquete(datos);
  if (!paquete.ok) return error(paquete.motivo, 400);

  try {
    return Response.json(await responderConClaude(paquete.paquete));
  } catch (e) {
    if (e instanceof ErrorClaude) return error(e.message, e.tipo === 'timeout' ? 504 : 502);
    return error(`El CLI de Claude falló: ${e instanceof Error ? e.message : String(e)}`, 502);
  }
}
