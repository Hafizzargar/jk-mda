import { createClient } from '@supabase/supabase-js';
import { processPendingAutoPublishes } from '@/lib/newsroom/autonomous-discovery';
import { processDueAiDrafts } from '@/lib/newsroom/news-intel';

export const dynamic = 'force-dynamic';

function isAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;
  const authHeader = request.headers.get('Authorization');
  const cronHeader = request.headers.get('x-cron-secret');
  return cronHeader === cronSecret ||
    authHeader?.replace(/^Bearer\s+/i, '').trim() === cronSecret;
}

export async function GET(request: Request) {
  return runAutoPublishWorker(request);
}

export async function POST(request: Request) {
  return runAutoPublishWorker(request);
}

async function runAutoPublishWorker(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: 'Unauthorized: Invalid cron secret.' }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return Response.json({ error: 'Supabase credentials not configured in environment.' }, { status: 500 });
  }

  try {
    const service = createClient(url, key, { auth: { persistSession: false } });
    const [scheduled, dueDrafts] = await Promise.all([
      processPendingAutoPublishes(service),
      processDueAiDrafts(service),
    ]);

    return Response.json({
      success: true,
      scheduled,
      dueDrafts,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[NewsroomAutoPublishCron] Worker failed:', error);
    return Response.json(
      { error: error instanceof Error ? error.message : 'Auto-publish worker failed.' },
      { status: 500 }
    );
  }
}
