import { EstudioDiseno } from '@/components/pcbqa/EstudioDiseno';
import { NavegacionPCB } from '@/components/pcbqa/NavegacionPCB';
import { ProductoHistoricoPCB } from '@/components/pcbqa/ProductoHistoricoPCB';
import Link from 'next/link';
import '@/components/pcbqa/biblioteca.css';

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
  return <><header className="bar lab-bar"><Link href="/" className="bar__name">DRC</Link><span className="bar__sep">/</span><span>{producto ? 'Revisión histórica' : 'Crear PCB'}</span><NavegacionPCB activa={producto ? 'revision' : 'crear'} /><div className="bar__meta mono">idea → requisitos → CAD → pruebas</div></header>{ambigua ? <main className="pq-page"><h1>Elige qué quieres abrir</h1><p role="alert">Este enlace solicita un diseño nuevo y una revisión guardada al mismo tiempo.</p><Link href="/pcbqa/crear?nueva=1">Crear una PCB nueva</Link><p><Link href="/pcbqa/biblioteca">Volver a la biblioteca</Link></p></main> : producto ? <ProductoHistoricoPCB key={producto} id={producto} /> : <EstudioDiseno key={sesionInicial ?? (nuevaSesion ? `nueva-${inicio}` : 'reanudar')} nuevaSesion={nuevaSesion} sesionInicial={sesionInicial} />}</>;
}
