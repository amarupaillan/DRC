import { getRuns, postRun } from '@/server/pcbqa/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = (req: Request) => postRun(req);
export const GET = (req: Request) => getRuns(req);
