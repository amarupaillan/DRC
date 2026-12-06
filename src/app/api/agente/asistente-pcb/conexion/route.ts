import { conexionAsistentePCB } from '@/huecos/agente/asistente-pcb';
import { ErrorModeloDiseno, MODELO_DISENO, ESFUERZO_DISENO } from '@/huecos/agente/diseno/modelo';
import { ErrorClaude } from '@/huecos/agente/claude';
import { accesoAgenteLocal } from '../../acceso-local';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function diagnosticar(request: Request, probar: boolean) {
  const denied = accesoAgenteLocal(request); if (denied) return denied;
  // El diagnóstico no acepta objetivos ni CAD: únicamente comprueba el servicio configurado.
  if (probar && request.body) {
    const reader = request.body.getReader(); const item = await reader.read(); await reader.cancel();
    if (!item.done && item.value.byteLength) return Response.json({ error: 'La prueba de conexión no recibe archivos ni un cuerpo de petición.' }, { status: 400 });
  }
  try { return Response.json(await conexionAsistentePCB(probar), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) {
    const codigo = e instanceof ErrorModeloDiseno ? e.codigo : e instanceof ErrorClaude ? e.tipo : 'conexion';
    return Response.json({ disponible: false, proveedor: process.env.PCBQA_ASISTENTE_PROVEEDOR ?? 'diseno', modelo: (process.env.PCBQA_ASISTENTE_PROVEEDOR ?? 'diseno') === 'diseno' ? MODELO_DISENO : 'claude-cli:sonnet', esfuerzo: (process.env.PCBQA_ASISTENTE_PROVEEDOR ?? 'diseno') === 'diseno' ? ESFUERZO_DISENO : 'low', comprobacion: 'no_disponible', codigo, detalle: e instanceof Error ? e.message : 'No se pudo comprobar la conexión.', fecha: new Date().toISOString() }, { status: codigo === 'timeout' || codigo === 'tiempo_agotado' ? 504 : 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
/** Sin inferencia: distingue modelo anunciado de respuesta verificada. */
export async function GET(request: Request) { return diagnosticar(request, false); }
/** Una respuesta mínima real; nunca crea sesiones, corridas ni revisiones. */
export async function POST(request: Request) { return diagnosticar(request, true); }
