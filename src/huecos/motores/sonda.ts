import type { Sonda } from '@/contracts/huecos';
import { kicadCliStatus } from '@/server/kicad/locate';

/** Estado mínimo: el motor existe y responde. Todavía no ejecuta corridas. */
export const sonda: Sonda = async () => {
  const k = await kicadCliStatus();
  if (!k.available) return { tipo: 'error', detalle: k.error ?? 'kicad-cli no disponible.' };
  return { tipo: 'sin_conectar', detalle: `kicad-cli ${k.version} responde. El ejecutor de corridas no está conectado.` };
};
