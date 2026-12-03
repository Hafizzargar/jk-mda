import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { refreshRawNewsFeedCache } from '@/lib/newsroom/raw-feed-cache';
import { processNewsLatestAutoApproval } from '@/lib/newsroom/auto-news-latest';
import { recordAiHistoryEvent } from '@/lib/newsroom/ai-history-logger';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const POLICY_DESCRIPTION =
  'Fetch News Latest RSS; when Auto-approve is enabled, rewrite distinct fresh stories and queue them for scheduled publication.';
const RUNNING_LOCK_TIMEOUT_MS = 90_000;
const DEBOUNCE_WINDOW_MS = 30_000;

let activeFeedRefreshPromise: Promise<unknown> | null = null;

function isCronAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return process.env.NODE_ENV !== 'production';

  const authHeader = request.headers.get('Authorization');
  const cronHeader = request.headers.get('x-cron-secret');
  return cronHeader === cronSecret ||
    authHeader?.replace(/^Bearer\s+/i, '').trim() === cronSecret;
}

async function runFeedRadarJob(
  service: SupabaseClient,
  fallbackSettings: Record<string, unknown>,
  nowMs: number,
  shouldRefresh: boolean
) {
  const startedIso = new Date(nowMs).toISOString();
  try {
    const refreshResult = shouldRefresh
      ? await refreshRawNewsFeedCache(service)
      : null;
    const autoApproval = await processNewsLatestAutoApproval(service, 1);

    const { data: latestRow } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();
    const latestSettings = (latestRow?.value && typeof latestRow.value === 'object'
      ? latestRow.value
      : fallbackSettings) as Record<string, unknown>;

    const intervalMinutes = Math.max(1, Number(latestSettings.interval_minutes) || 60);
    const radarEnabled = latestSettings.auto_pilot_enabled !== false;
    const finishedAt = new Date().toISOString();
    const { error: updateError } = await service.from('site_settings').upsert({
      key: 'newsroom_auto_pilot',
      value: {
        ...latestSettings,
        last_feed_refresh_started_at: startedIso,
        feed_refresh_in_progress: false,
        last_scan_at: finishedAt,
        ...(shouldRefresh ? { last_news_latest_refresh_at: finishedAt } : {}),
        next_scan_at: new Date(Date.now() + intervalMinutes * 60 * 1000).toISOString(),
        last_feed_refresh_error: null,
      },
    }, { onConflict: 'key' });
    if (updateError) {
      throw new Error(`Could not save News Latest refresh schedule: ${updateError.message}`);
    }

    const fetchedItems = refreshResult?.items.length || 0;
    const feedErrors = refreshResult?.errors || [];
    const highlights = [
      shouldRefresh ? `Refreshed ${fetchedItems} RSS feed items` : 'Skipped RSS network refresh (interval not elapsed)',
      `Auto-approve attempted ${autoApproval.attempted}, queued ${autoApproval.queued}, skipped duplicate/similar ${autoApproval.skippedSimilar}, failed ${autoApproval.failed}`,
      ...(autoApproval.messages || []).slice(0, 4),
    ];
    await recordAiHistoryEvent({
      service,
      eventType: 'cron_radar_completed',
      triggerSource: 'cron_radar',
      outcome: autoApproval.failed > 0 && autoApproval.queued === 0 ? 'failed' : 'cron_run',
      summary: `Backend Radar Cron: ${shouldRefresh ? `${fetchedItems} feed items` : 'cache reused'} · ${autoApproval.queued} auto-approved, ${autoApproval.skippedSimilar} skipped, ${autoApproval.failed} failed`,
      highlights,
      failures: [...feedErrors, ...(autoApproval.failed > 0 ? autoApproval.messages : [])],
      durationMs: Date.now() - nowMs,
      counts: {
        fetchedItems,
        attempted: autoApproval.attempted,
        queued: autoApproval.queued,
        skippedSimilar: autoApproval.skippedSimilar,
        skippedStale: autoApproval.skippedStale,
        failed: autoApproval.failed,
        emailFailures: autoApproval.emailFailures,
      },
      rawDetails: {
        shouldRefresh,
        radarEnabled,
        autoApprovalMessages: autoApproval.messages,
        feedErrors,
      },
    });

    return {
      success: true,
      worker: 'News Latest RSS Feed Radar',
      policy: POLICY_DESCRIPTION,
      autoApproval,
      feedRefresh: shouldRefresh
        ? {
            fetchedAt: refreshResult?.fetchedAt,
            itemCount: fetchedItems,
            errors: feedErrors,
          }
        : {
            skipped: true,
            reason: radarEnabled ? 'Configured refresh interval has not elapsed.' : 'News Latest Radar is turned off.',
          },
      timestamp: finishedAt,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'News Latest RSS refresh failed.';
    await recordAiHistoryEvent({
      service,
      eventType: 'cron_radar_failed',
      triggerSource: 'cron_radar',
      outcome: 'failed',
      summary: `Backend Radar Cron failed: ${message}`,
      error: message,
      durationMs: Date.now() - nowMs,
      rawDetails: { shouldRefresh },
    });
    try {
      const { data: latestRow } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      const latestSettings = (latestRow?.value && typeof latestRow.value === 'object'
        ? latestRow.value
        : fallbackSettings) as Record<string, unknown>;
      await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...latestSettings,
          last_feed_refresh_started_at: startedIso,
          feed_refresh_in_progress: false,
          last_feed_refresh_error: message,
        },
      }, { onConflict: 'key' });
    } catch {
      // Ignore cleanup errors when recording the failure state.
    }
    throw error;
  }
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

    const settings = (settingsRow?.value || {}) as Record<string, unknown>;
    const nowMs = Date.now();
    const lastStartedAt = settings.last_feed_refresh_started_at
      ? new Date(String(settings.last_feed_refresh_started_at)).getTime()
      : 0;
    const isLockedInDb =
      (settings.feed_refresh_in_progress === true && nowMs - lastStartedAt < RUNNING_LOCK_TIMEOUT_MS) ||
      nowMs - lastStartedAt < DEBOUNCE_WINDOW_MS;
    if (activeFeedRefreshPromise || isLockedInDb) {
      return Response.json({
        success: true,
        skipped: true,
        worker: 'News Latest RSS Feed Radar',
        message: 'A News Latest feed refresh is already running.',
      });
    }

    const { error: lockError } = await service.from('site_settings').upsert({
      key: 'newsroom_auto_pilot',
      value: {
        ...settings,
        last_feed_refresh_started_at: new Date(nowMs).toISOString(),
        feed_refresh_in_progress: true,
      },
    }, { onConflict: 'key' });
    if (lockError) {
      throw new Error(`Could not lock News Latest feed refresh: ${lockError.message}`);
    }

    const intervalMinutes = Math.max(1, Number(settings.interval_minutes) || 60);
    const radarEnabled = settings.auto_pilot_enabled !== false;
    const lastRefreshMs = settings.last_news_latest_refresh_at
      ? new Date(String(settings.last_news_latest_refresh_at)).getTime()
      : 0;
    const shouldRefresh = radarEnabled && (!Number.isFinite(lastRefreshMs) ||
      !lastRefreshMs ||
      nowMs - lastRefreshMs >= intervalMinutes * 60 * 1000);

    const requestUrl = new URL(request.url);
    const runSync = requestUrl.searchParams.get('sync') === '1' || requestUrl.searchParams.get('wait') === '1';

    if (runSync) {
      const payload = await runFeedRadarJob(service, settings, nowMs, shouldRefresh);
      return Response.json(payload);
    }

    const jobPromise = runFeedRadarJob(service, settings, nowMs, shouldRefresh)
      .catch((error) => {
        console.error('[NewsLatestFeedRadar] Background cron execution failed:', error);
      })
      .finally(() => {
        if (activeFeedRefreshPromise === jobPromise) {
          activeFeedRefreshPromise = null;
        }
      });
    activeFeedRefreshPromise = jobPromise;

    return Response.json({
      success: true,
      accepted: true,
      mode: 'background',
      worker: 'News Latest RSS Feed Radar',
      policy: POLICY_DESCRIPTION,
      shouldRefresh,
      timestamp: new Date(nowMs).toISOString(),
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
