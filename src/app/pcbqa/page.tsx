import type { Metadata } from 'next';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PCBQA_CONTRACT_VERSION } from '@/contracts/pcbqa';
import { PanelCorridas } from '@/components/pcbqa/PanelCorridas';
import { REVISION_PI4 } from '@/server/pi4-demo';
import { parseBoard } from '../../../prototipo-vite/src/lib/kicad';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'DRC · revisión de placa',
  description: 'Corridas del DRC, hallazgos con su evidencia y propuestas revisadas por una persona.',
};

export default async function PaginaPanel({ searchParams }: { searchParams: Promise<{ placa?: string | string[]; pi4Revision?: string | string[] }> }) {
  const { placa, pi4Revision } = await searchParams;
  // Copia de demo de la Pi 4 creada por /pcbqa/demo-pi4. Solo en desarrollo.
  const revision = process.env.NODE_ENV === 'development' && typeof pi4Revision === 'string' && REVISION_PI4.test(pi4Revision) ? pi4Revision : undefined;
  // Las fixtures se dibujan desde el repositorio. Las corridas reales cargan
  // la geometría de su copia archivada a través de /api/pcbqa/board.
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
  return <PanelCorridas boards={boards} contrato={PCBQA_CONTRACT_VERSION} abrirPi4={placa === 'pi4' || !!revision} pi4Revision={revision} />;
}
