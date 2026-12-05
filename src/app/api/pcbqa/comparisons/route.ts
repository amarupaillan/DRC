import { postComparison } from '@/server/pcbqa/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = (req: Request) => postComparison(req);
