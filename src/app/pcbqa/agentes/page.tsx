import { SectorAgentesPCB } from '@/components/pcbqa/SectorAgentesPCB';
import { MODOS_AGENTES, seleccionAgentes, type ModoAgentes } from '@/components/pcbqa/agentes-seleccion';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const metadata = { title: 'DRC · agentes de PCB', description: 'Testear, modificar y arreglar una revisión con evidencia y aprobación.' };

export default async function PaginaAgentes({ searchParams }: { searchParams: Promise<{ runId?: string | string[]; productoId?: string | string[]; modo?: string | string[] }> }) {
  const query = await searchParams;
  const seleccion = seleccionAgentes(query);
  const modo = typeof query.modo === 'string' && MODOS_AGENTES.includes(query.modo as ModoAgentes) ? query.modo as ModoAgentes : 'testear';
  const enlaceInvalido = query.runId !== undefined || query.productoId !== undefined ? !seleccion : false;
  return <SectorAgentesPCB key={seleccion?.runId ?? seleccion?.productoId ?? 'seleccionar'} seleccion={seleccion} modoInicial={modo} enlaceInvalido={enlaceInvalido} />;
}
