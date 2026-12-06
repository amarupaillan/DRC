import type { Metadata } from 'next';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PCBQA_CONTRACT_VERSION } from '@/contracts/pcbqa';
import { PanelCorridas } from '@/components/pcbqa/PanelCorridas';
import { parseBoard } from '../../../prototipo-vite/src/lib/kicad';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'DRC · revisión de placa',
  description: 'Corridas del DRC, hallazgos con su evidencia y propuestas revisadas por una persona.',
};

export default async function PaginaPanel({ searchParams }: { searchParams: Promise<{ pi4Revision?: string }> }) {
  const { pi4Revision } = await searchParams;
  const revision = process.env.NODE_ENV === 'development' && typeof pi4Revision === 'string' && /^[a-f0-9]{64}$/.test(pi4Revision) ? pi4Revision : undefined;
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
  return <PanelCorridas boards={boards} contrato={PCBQA_CONTRACT_VERSION} pi4Revision={revision} abrirPi4={pi4Revision === 'base'} />;
}
