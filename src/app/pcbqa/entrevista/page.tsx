import type { Metadata } from 'next';
import Link from 'next/link';
import { Entrevista } from '@/components/pcbqa/Entrevista';

export const metadata: Metadata = {
  title: 'PCB QA · entrevista',
  description: 'Preguntas cortas que llenan la ficha de producto antes de diseñar o mejorar una placa.',
};

export default function PaginaEntrevista() {
  return (
    <>
      <header className="bar">
        <span className="bar__name">PCB QA</span>
        <span className="bar__sep">/</span>
        <span>Entrevista</span>
        <nav className="bar__nav" aria-label="Secciones">
          <Link href="/">Marco</Link>
          <Link href="/pcbqa">Panel</Link>
        </nav>
      </header>
      <Entrevista />
    </>
  );
}
