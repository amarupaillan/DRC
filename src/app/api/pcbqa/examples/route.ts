import { loadExamples } from '@/server/examples';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(await loadExamples());
}
