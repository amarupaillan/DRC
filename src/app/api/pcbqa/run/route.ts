import { getRunById } from '@/server/pcbqa/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (req: Request) => getRunById(req);
