import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import type { InventarioPlaca } from '../../../plataforma/src/kicad/inventario';
import type { GraficaProducto } from '@/huecos/contexto/inspeccion-producto';

export interface EtiquetaComponentePCB { id: string; referencia: string; valor: string | null; huella: string | null; x: number; y: number; capa: string | null; fuente: 'inventario_cad' | 'serigrafia_cad' | 'centro_pads_cad' }
/** La referencia y el valor son campos CAD; nunca se deduce una función eléctrica. */
export function etiquetasComponentesPCB(board: Board, inventario?: InventarioPlaca['componentes'], grafica?: GraficaProducto | null): EtiquetaComponentePCB[] {
  if (inventario?.length) return inventario.filter(c => c.referencia).map(c => ({ id: c.id, referencia: c.referencia!, valor: c.valor || null, huella: c.huella || null, x: c.x, y: c.y, capa: c.capa, fuente: 'inventario_cad' }));
  if (grafica?.referencias.length) return grafica.referencias.map((c, i) => ({ id: `serigrafia:${i}`, referencia: c.ref, valor: c.valor || null, huella: null, x: c.x, y: c.y, capa: null, fuente: 'serigrafia_cad' }));
  const grupos = new Map<string, Board['pads']>();
  for (const pad of board.pads) if (pad.ref) grupos.set(pad.ref, [...(grupos.get(pad.ref) ?? []), pad]);
  return [...grupos].map(([referencia, pads]) => ({ id: `pads:${referencia}`, referencia, valor: null, huella: null, x: (Math.min(...pads.map(p => p.at.x - p.w / 2)) + Math.max(...pads.map(p => p.at.x + p.w / 2))) / 2, y: (Math.min(...pads.map(p => p.at.y - p.h / 2)) + Math.max(...pads.map(p => p.at.y + p.h / 2))) / 2, capa: null, fuente: 'centro_pads_cad' }));
}
