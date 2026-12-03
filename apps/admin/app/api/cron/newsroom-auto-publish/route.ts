import { createClient } from '@supabase/supabase-js';
import { processPendingAutoPublishes } from '@/lib/newsroom/autonomous-discovery';
import { processDueAiDrafts } from '@/lib/newsroom/news-intel';
import { recordAiHistoryEvent } from '@/lib/newsroom/ai-history-logger';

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

  const startedAt = Date.now();
  try {
    const service = createClient(url, key, { auth: { persistSession: false } });
    const [scheduled, dueDrafts] = await Promise.all([
      processPendingAutoPublishes(service),
      processDueAiDrafts(service),
    ]);

    const scheduledPublished = scheduled?.processed || 0;
    const dueDraftsPublished = dueDrafts?.published || 0;
    const totalPublished = scheduledPublished + dueDraftsPublished;
    const allErrors = dueDrafts?.errors || [];
    await recordAiHistoryEvent({
      service,
      eventType: 'cron_auto_publish_completed',
      triggerSource: 'cron_auto_publish',
      outcome: allErrors.length > 0 && totalPublished === 0 ? 'failed' : 'cron_run',
      summary: `Backend Auto-Publish Cron: published ${totalPublished} story/stories (scheduled: ${scheduledPublished}, timer due: ${dueDraftsPublished})${allErrors.length > 0 ? ` · ${allErrors.length} errors` : ''}`,
      highlights: [
        `Scheduled queue published: ${scheduledPublished}`,
        `Auto-approving countdown elapsed published: ${dueDraftsPublished}`,
      ],
      failures: allErrors,
      error: allErrors[0] || null,
      durationMs: Date.now() - startedAt,
      counts: {
        scheduledPublished,
        dueDraftsPublished,
        totalPublished,
        errorCount: allErrors.length,
      },
      rawDetails: { scheduled, dueDrafts },
    });

    return Response.json({
      success: true,
      scheduled,
      dueDrafts,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[NewsroomAutoPublishCron] Worker failed:', error);
    const message = error instanceof Error ? error.message : 'Auto-publish worker failed.';
    await recordAiHistoryEvent({
      eventType: 'cron_auto_publish_failed',
      triggerSource: 'cron_auto_publish',
      outcome: 'failed',
      summary: `Backend Auto-Publish Cron crashed: ${message}`,
      error: message,
      durationMs: Date.now() - startedAt,
    });
    return Response.json(
      { error: message },
      { status: 500 }
    );
  }
}
