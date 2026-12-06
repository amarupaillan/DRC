import { EstudioDiseno } from '@/components/pcbqa/EstudioDiseno';
import { EspacioPCB } from '@/components/pcbqa/EspacioPCB';
import { ProductoHistoricoPCB } from '@/components/pcbqa/ProductoHistoricoPCB';
import Link from 'next/link';
import '@/components/pcbqa/crear-estudio.css';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const metadata = { title: 'DRC · crear una nueva PCB', description: 'Define tu producto, revisa el plan y aprueba la generación de una PCB con las capacidades disponibles.' };
export default async function PaginaCrear({ searchParams }: { searchParams: Promise<{ nueva?: string | string[]; sesion?: string | string[]; producto?: string | string[]; inicio?: string | string[] }> }) {
  const query = await searchParams;
  const sesionInicial = typeof query.sesion === 'string' ? query.sesion : undefined;
  const nuevaSesion = query.nueva === '1';
  const producto = typeof query.producto === 'string' ? query.producto : undefined;
  const inicio = typeof query.inicio === 'string' ? query.inicio : 'inicial';
  const ambigua = nuevaSesion && !!(producto || sesionInicial);
  return <EspacioPCB activa={producto ? 'revision' : 'crear'} descripcion={producto ? 'Revisión histórica' : 'Estudio de diseño'} destino="crear-pcb" className="dx-create">
    <div id="crear-pcb" className="create-content" tabIndex={-1}>
      {ambigua ? <main className="library-main"><section className="dx-card create-empty"><span className="eyebrow">Enlace ambiguo</span><h1>Elige qué quieres abrir</h1><p role="alert">Este enlace solicita un diseño nuevo y una revisión guardada al mismo tiempo.</p><Link className="dx-btn dx-btn--primary" href="/pcbqa/crear?nueva=1">Crear una PCB nueva</Link><p><Link href="/pcbqa/biblioteca">Volver a la biblioteca</Link></p></section></main> : producto ? <ProductoHistoricoPCB key={producto} id={producto} /> : <EstudioDiseno key={sesionInicial ?? (nuevaSesion ? `nueva-${inicio}` : 'reanudar')} nuevaSesion={nuevaSesion} sesionInicial={sesionInicial} />}
    </div>
  </EspacioPCB>;
}
