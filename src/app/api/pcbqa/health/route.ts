import { PCBQA_CONTRACT_VERSION, type PcbQaHealth } from '@/contracts/pcbqa';
import { kicadCliStatus } from '@/server/kicad/locate';

export const dynamic = 'force-dynamic';

export async function GET() {
  const body: PcbQaHealth = { contractVersion: PCBQA_CONTRACT_VERSION, kicadCli: await kicadCliStatus() };
  return Response.json(body);
}
