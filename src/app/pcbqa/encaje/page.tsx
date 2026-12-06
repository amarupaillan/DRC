import Link from 'next/link';
import { EncajePCB } from '@/components/pcbqa/EncajePCB';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const metadata = { title: 'DRC · medidas y encaje', description: 'Mediciones CAD frente a límites mecánicos declarados, con fuentes y cobertura.' };

export default async function PaginaEncaje({ searchParams }: { searchParams: Promise<{ runId?: string | string[]; productoId?: string | string[] }> }) {
  const query = await searchParams;
  const runId = typeof query.runId === 'string' ? query.runId : undefined;
  const productoId = typeof query.productoId === 'string' ? query.productoId : undefined;
  if (Boolean(runId) === Boolean(productoId) || query.runId && !runId || query.productoId && !productoId) return <main className="pq-page"><h1>Selecciona una revisión para medir</h1><p>El enlace debe identificar una única corrida o un único producto. No se abre una revisión distinta automáticamente.</p><Link href="/pcbqa/biblioteca">Abrir la biblioteca de PCB</Link></main>;
  return <EncajePCB key={runId ?? productoId} runId={runId} productoId={productoId} />;
}
