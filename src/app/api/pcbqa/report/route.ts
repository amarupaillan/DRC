import { getReport } from '@/server/pcbqa/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (req: Request) => getReport(req);
