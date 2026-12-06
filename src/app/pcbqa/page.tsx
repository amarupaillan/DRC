import type { Metadata } from 'next';
import Link from 'next/link';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PCBQA_CONTRACT_VERSION } from '@/contracts/pcbqa';
import { PanelCorridas } from '@/components/pcbqa/PanelCorridas';
import { parseBoard } from '../../../prototipo-vite/src/lib/kicad';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'PCB QA · panel de corridas',
  description: 'Corridas del DRC, hallazgos con su evidencia y propuestas revisadas por una persona.',
};

export default function PaginaPanel() {
  // Solo estas placas de fixture pueden dibujarse aquí. Las corridas reales no
  // exponen su archivo al visor y se muestran sin geometría, sin estimarla.
  const root = path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda');
  const boards: Record<string, Board> = {};
  for (const revision of ['A', 'B']) {
    try {
      const file = path.join(root, revision, 'placa.kicad_pcb');
      boards[revision] = parseBoard(readFileSync(file, 'utf8'), `fixture-${revision}`);
    } catch {
      // La indicación de visor no conectado es la salida correcta si falta la fixture.
    }
  }
  return (
    <>
      <header className="bar">
        <span className="bar__name">PCB QA</span>
        <span className="bar__sep">/</span>
        <span>Revisión de placa</span>
        <nav className="bar__nav" aria-label="Secciones">
          <Link href="/">Marco</Link>
          <Link href="/pcbqa/entrevista">Entrevista</Link>
          <Link href="#subir-revision">Nueva revisión</Link>
          <Link href="#comparacion">Comparar</Link>
          <Link href="#decisiones">Decisiones</Link>
        </nav>
        <div className="bar__meta mono">
          <span>contrato <b>{PCBQA_CONTRACT_VERSION}</b></span>
        </div>
      </header>
      <PanelCorridas boards={boards} />
    </>
  );
}
