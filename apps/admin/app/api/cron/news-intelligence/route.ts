import { createClient } from '@supabase/supabase-js';
import { refreshRawNewsFeedCache } from '@/lib/newsroom/raw-feed-cache';
import { processNewsLatestAutoApproval } from '@/lib/newsroom/auto-news-latest';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

function isCronAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return true;

  const authHeader = request.headers.get('Authorization');
  const cronHeader = request.headers.get('x-cron-secret');
  return cronHeader === cronSecret ||
    authHeader?.replace(/^Bearer\s+/i, '').trim() === cronSecret;
}

export async function GET(request: Request) {
  return handleFeedRefresh(request);
}

export async function POST(request: Request) {
  return handleFeedRefresh(request);
}

async function handleFeedRefresh(request: Request) {
  try {
    if (!isCronAuthorized(request)) {
      return Response.json({ error: 'Unauthorized: Invalid cron secret.' }, { status: 401 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      return Response.json({ error: 'Supabase credentials not configured in environment.' }, { status: 500 });
    }

    const service = createClient(url, key, { auth: { persistSession: false } });
    const { data: settingsRow, error: settingsError } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();
    if (settingsError) {
      throw new Error(`Could not read News Latest refresh settings: ${settingsError.message}`);
    }

    const settings = settingsRow?.value || {};
    const nowMs = Date.now();
    const lastStartedAt = settings.last_feed_refresh_started_at
      ? new Date(settings.last_feed_refresh_started_at).getTime()
      : 0;
    if (nowMs - lastStartedAt < 30_000) {
      return Response.json({
        success: true,
        skipped: true,
        message: 'A News Latest feed refresh is already running.',
      });
    }

    const { error: lockError } = await service.from('site_settings').upsert({
      key: 'newsroom_auto_pilot',
      value: {
        ...settings,
        last_feed_refresh_started_at: new Date(nowMs).toISOString(),
      },
    }, { onConflict: 'key' });
    if (lockError) {
      throw new Error(`Could not lock News Latest feed refresh: ${lockError.message}`);
    }

    const intervalMinutes = Math.max(1, Number(settings.interval_minutes) || 60);
    const radarEnabled = settings.auto_pilot_enabled !== false;
    const lastRefreshMs = settings.last_news_latest_refresh_at
      ? new Date(settings.last_news_latest_refresh_at).getTime()
      : 0;
    const shouldRefresh = radarEnabled && (!Number.isFinite(lastRefreshMs) ||
      !lastRefreshMs ||
      nowMs - lastRefreshMs >= intervalMinutes * 60 * 1000);
    const refreshResult = shouldRefresh
      ? await refreshRawNewsFeedCache(service)
      : null;
    const autoApproval = await processNewsLatestAutoApproval(service, 1);

    const finishedAt = new Date().toISOString();
    const { error: updateError } = await service.from('site_settings').upsert({
      key: 'newsroom_auto_pilot',
      value: {
        ...settings,
        last_feed_refresh_started_at: new Date(nowMs).toISOString(),
        last_scan_at: finishedAt,
        ...(shouldRefresh ? { last_news_latest_refresh_at: finishedAt } : {}),
        next_scan_at: new Date(Date.now() + intervalMinutes * 60 * 1000).toISOString(),
      },
    }, { onConflict: 'key' });
    if (updateError) {
      throw new Error(`Could not save News Latest refresh schedule: ${updateError.message}`);
    }

    return Response.json({
      success: true,
      worker: 'News Latest RSS Feed Radar',
      policy: 'Fetch News Latest RSS; when Auto-approve is enabled, rewrite distinct fresh stories and queue them for scheduled publication.',
      autoApproval,
      feedRefresh: shouldRefresh
        ? {
            fetchedAt: refreshResult?.fetchedAt,
            itemCount: refreshResult?.items.length || 0,
            errors: refreshResult?.errors || [],
          }
        : {
            skipped: true,
            reason: radarEnabled ? 'Configured refresh interval has not elapsed.' : 'News Latest Radar is turned off.',
          },
      timestamp: finishedAt,
    });
  } catch (error) {
    console.error('[NewsLatestFeedRadar] Cron execution failed:', error);
    return Response.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'News Latest RSS refresh failed.',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
