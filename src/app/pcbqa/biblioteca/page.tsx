import { BibliotecaPCB } from '@/components/pcbqa/BibliotecaPCB';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const metadata = { title: 'DRC · biblioteca de PCB', description: 'Proyectos, revisiones y ensayos conservados con su evidencia.' };

export default async function PaginaBiblioteca({ searchParams }: { searchParams: Promise<{ estado?: string | string[] }> }) {
  const { estado } = await searchParams;
  const estadoInicial = estado === 'archivados' || estado === 'todos' ? estado : 'activos';
  return <BibliotecaPCB key={estadoInicial} estadoInicial={estadoInicial} />;
}
