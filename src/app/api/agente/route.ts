/**
 * POST /api/agente  { paquete, modelo }  →  { estado, motivos, respuesta, modelo }
 * El modelo corre en el servidor y solo recibe el paquete (regla del cable). La respuesta se
 * valida antes de devolverla; una que no cumple vuelve como `rechazada` con sus motivos.
 */
import { MODELOS, configServicio, modeloFalso, modeloInfractor, modeloServicio, type Modelo, type ModeloId } from '@/huecos/agente/modelos';
import { validarRespuesta } from '@/huecos/agente/validar';
import { construirCapacidades } from '@/huecos/agente/capacidades';
import { listarDecisiones } from '@/huecos/aprendizaje/almacen';
import { validarPaquete } from '@/huecos/contexto/paquete';
import { kicadCliStatus } from '@/server/kicad/locate';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_CUERPO = 64 * 1024;

export async function POST(request: Request) {
  const cuerpo = await request.text();
  if (Buffer.byteLength(cuerpo, 'utf8') > MAX_CUERPO) return Response.json({ error: `El cuerpo supera ${MAX_CUERPO} bytes.` }, { status: 413 });
  let datos: { paquete?: unknown; modelo?: unknown };
  try {
    datos = JSON.parse(cuerpo);
  } catch {
    return Response.json({ error: 'El cuerpo no es JSON.' }, { status: 400 });
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return Response.json({ error: 'El cuerpo debe ser un objeto JSON.' }, { status: 400 });

  const paquete = validarPaquete(datos.paquete);
  if (!paquete.ok) return Response.json({ error: paquete.motivo }, { status: 400 });

  const id = datos.modelo as ModeloId;
  if (typeof id !== 'string' || !Object.hasOwn(MODELOS, id)) return Response.json({ error: `Modelo desconocido: ${String(datos.modelo)}.` }, { status: 400 });

  let modelo: Modelo;
  if (id === 'servicio') {
    const cfg = configServicio();
    if (!cfg) return Response.json({ error: 'El servicio del agente no está configurado (falta PCBQA_AGENTE_URL en el servidor).' }, { status: 503 });
    modelo = modeloServicio(cfg);
  } else {
    modelo = id === 'falso' ? modeloFalso : modeloInfractor;
  }

  let crudo: unknown;
  try {
    crudo = await modelo.responder(paquete.paquete);
  } catch (e) {
    return Response.json({ error: `El modelo no respondió: ${e instanceof Error ? e.message : String(e)}` }, { status: 502 });
  }

  const v = validarRespuesta(paquete.paquete, crudo);
  return Response.json({ modelo: id, estado: v.estado, motivos: v.motivos, respuesta: crudo });
}

/** GET /api/agente → qué modelos hay disponibles en este servidor. Nunca devuelve la URL ni el token. */
export async function GET() {
  const [kicad, { decisiones }] = await Promise.all([kicadCliStatus(), listarDecisiones()]);
  const agenteValidadoEnPlacaReal = decisiones.some((d) => !d.isSampleData && !d.respuesta.modelo.startsWith('falso'));
  return Response.json({
    modelos: Object.entries(MODELOS).map(([id, nombre]) => ({ id, nombre, disponible: id !== 'servicio' || configServicio() !== null })),
    capacidades: construirCapacidades(kicad, agenteValidadoEnPlacaReal),
  });
}
