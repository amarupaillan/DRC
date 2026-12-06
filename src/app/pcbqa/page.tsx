import type { Metadata } from 'next';
import Link from 'next/link';
import { PCBQA_CONTRACT_VERSION } from '@/contracts/pcbqa';
import { PanelCorridas } from '@/components/pcbqa/PanelCorridas';

export const metadata: Metadata = {
  title: 'PCB QA · panel de corridas',
  description: 'Corridas del DRC, hallazgos con su evidencia y propuestas revisadas por una persona.',
};

export default function PaginaPanel() {
  return (
    <>
      <header className="bar">
        <span className="bar__name">PCB QA</span>
        <span className="bar__sep">/</span>
        <span>Panel de corridas</span>
        <nav className="bar__nav" aria-label="Secciones">
          <Link href="/">Marco</Link>
        </nav>
        <div className="bar__meta mono">
          <span>contrato <b>{PCBQA_CONTRACT_VERSION}</b></span>
        </div>
      </header>
      <PanelCorridas />
    </>
  );
}
